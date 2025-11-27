import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  ProjectRepository,
  ConversationRepository,
  TaskRepository,
  MemoryRepository,
  UsageRepository,
  getClient,
} from '@ender/db';
import { Agent } from '@ender/core';
import { globalEventEmitter } from '@ender/events';
import { getUser } from '../middleware/auth.js';
import { notFound, forbidden, badRequest } from '../middleware/error-handler.js';
import { FileService } from '../services/file-service.js';

export const agentRoutes = new Hono();

/**
 * Schema for chat requests to the AI agent.
 * Supports both regular and streaming responses.
 */
const chatSchema = z.object({
  projectId: z.string().uuid(),
  conversationId: z.string().uuid().optional(),
  message: z.string().min(1),
  files: z.array(z.object({
    path: z.string(),
    content: z.string(),
  })).optional(),
  forceModel: z.enum(['claude-sonnet-4-5-20250929', 'claude-opus-4-5-20251101']).optional(),
});

const generatePlanSchema = z.object({
  projectId: z.string().uuid(),
  conversationId: z.string().uuid().optional(),
  request: z.string().min(1),
});

const executeTaskSchema = z.object({
  taskId: z.string().uuid(),
});

const applyFilesSchema = z.object({
  taskId: z.string().uuid(),
  files: z.array(z.object({
    path: z.string(),
    content: z.string(),
    operation: z.enum(['create', 'update', 'delete']).optional(),
  })).optional(),
});

/**
 * POST /chat - Send a message to the AI agent and receive a response.
 *
 * Creates or continues a conversation, processes the request through the agent,
 * and returns the response along with usage metrics.
 *
 * @param projectId - The project context for this conversation
 * @param conversationId - Optional existing conversation to continue
 * @param message - The user's message/prompt
 * @param files - Optional file context to include
 * @param forceModel - Optional model override
 * @returns Response with conversationId, message, model info, and cost metrics
 */
agentRoutes.post('/chat', zValidator('json', chatSchema), async (c) => {
  const user = getUser(c);
  const body = c.req.valid('json');

  const projectRepo = new ProjectRepository(getClient());
  const conversationRepo = new ConversationRepository(getClient());
  const taskRepo = new TaskRepository(getClient());
  const memoryRepo = new MemoryRepository(getClient());

  const role = await projectRepo.getUserRole(body.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const project = await projectRepo.getById(body.projectId);
  if (!project) {
    throw notFound('Project');
  }

  // Check budget
  const usageRepo = new UsageRepository(getClient());
  const budgetSettings = await usageRepo.getBudgetSettings(user.id, body.projectId);
  let budgetWarning: string | undefined;

  if (budgetSettings && budgetSettings.monthlyLimitUsd) {
    const currentMonthUsage = await usageRepo.getCurrentMonthUsage(user.id);
    const usagePercent = (currentMonthUsage / budgetSettings.monthlyLimitUsd) * 100;

    // Check hard limit
    if (budgetSettings.hardLimit && currentMonthUsage >= budgetSettings.monthlyLimitUsd) {
      throw forbidden(
        `Monthly budget limit of $${budgetSettings.monthlyLimitUsd.toFixed(2)} has been exceeded. ` +
        `Current usage: $${currentMonthUsage.toFixed(2)}`
      );
    }

    // Check warning threshold
    if (usagePercent >= budgetSettings.warningThresholdPercent) {
      budgetWarning = `Budget warning: ${usagePercent.toFixed(1)}% of monthly limit used ` +
        `($${currentMonthUsage.toFixed(2)} / $${budgetSettings.monthlyLimitUsd.toFixed(2)})`;
    }
  }

  // Get or create conversation
  let conversationId = body.conversationId;
  if (!conversationId) {
    const conversation = await conversationRepo.create({
      projectId: body.projectId,
      userId: user.id,
      title: 'New conversation'
    });
    conversationId = conversation.id;
  }

  // Get conversation history
  const messages = await conversationRepo.getMessages(conversationId, 20);
  const conversationHistory = messages.map(m => ({
    role: m.role as 'user' | 'assistant',
    content: m.content,
  }));

  // Get relevant memory
  const activeMemory = await memoryRepo.getActiveMemory(body.projectId);

  // Initialize agent
  const agent = new Agent({
    apiKey: process.env.ANTHROPIC_API_KEY!,
  });

  // Add user message to conversation
  await conversationRepo.addMessage({
    conversationId,
    role: 'user',
    content: body.message
  });

  // Create task
  const task = await taskRepo.create({
    projectId: body.projectId,
    userId: user.id,
    type: 'chat_request',
    title: body.message.substring(0, 100),
    description: body.message,
    priority: 3
  });

  await globalEventEmitter.emit('task.started', {
    userId: user.id,
    projectId: body.projectId,
    payload: { taskId: task.id },
  });

  try {
    // Process request
    const response = await agent.process({
      project,
      taskType: 'chat_request',
      prompt: body.message,
      conversationHistory,
      fileContext: body.files,
      forceModel: body.forceModel,
    });

    // Save assistant message
    await conversationRepo.addMessage({
      conversationId,
      role: 'assistant',
      content: response.content,
      metadata: {
        model: response.model,
        tokensInput: response.tokensInput,
        tokensOutput: response.tokensOutput,
      }
    });

    // Update task
    await taskRepo.setOutput(
      task.id,
      { response: response.content, files: response.files },
      response.reviewResult,
      response.model,
      response.tokensInput,
      response.tokensOutput,
      response.costUsd
    );
    await taskRepo.updateStatus(task.id, 'completed');

    await globalEventEmitter.emit('task.completed', {
      userId: user.id,
      projectId: body.projectId,
      payload: {
        task: { ...task, status: 'completed' as const },
        output: { response: response.content, files: response.files },
        reviewResult: response.reviewResult,
      },
    });

    return c.json({
      success: true,
      data: {
        conversationId,
        message: response.content,
        model: response.model,
        modelReason: response.modelReason,
        tokensInput: response.tokensInput,
        tokensOutput: response.tokensOutput,
        costUsd: response.costUsd,
        files: response.files,
        reviewResult: response.reviewResult,
        budgetWarning,
      },
    });
  } catch (error) {
    await taskRepo.updateStatus(task.id, 'failed');

    await globalEventEmitter.emit('task.failed', {
      userId: user.id,
      projectId: body.projectId,
      payload: {
        taskId: task.id,
        error: error instanceof Error ? error.message : 'Unknown error',
        canRetry: true,
      },
    });

    throw error;
  }
});

/**
 * POST /chat/stream - Send a message and receive a streaming SSE response.
 *
 * Similar to /chat but uses Server-Sent Events for real-time streaming.
 * Emits 'text', 'progress', and 'done' events during processing.
 *
 * @param projectId - The project context for this conversation
 * @param conversationId - Optional existing conversation to continue
 * @param message - The user's message/prompt
 * @param files - Optional file context to include
 * @param forceModel - Optional model override
 * @returns SSE stream with text chunks and final response metadata
 */
agentRoutes.post('/chat/stream', zValidator('json', chatSchema), async (c) => {
  const user = getUser(c);
  const body = c.req.valid('json');

  const projectRepo = new ProjectRepository(getClient());
  const conversationRepo = new ConversationRepository(getClient());
  const taskRepo = new TaskRepository(getClient());

  const role = await projectRepo.getUserRole(body.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const project = await projectRepo.getById(body.projectId);
  if (!project) {
    throw notFound('Project');
  }

  // Get or create conversation
  let conversationId = body.conversationId;
  if (!conversationId) {
    const conversation = await conversationRepo.create({
      projectId: body.projectId,
      userId: user.id,
      title: 'New conversation'
    });
    conversationId = conversation.id;
  }

  // Get conversation history
  const messages = await conversationRepo.getMessages(conversationId, 20);
  const conversationHistory = messages.map(m => ({
    role: m.role as 'user' | 'assistant',
    content: m.content,
  }));

  // Add user message
  await conversationRepo.addMessage({
    conversationId,
    role: 'user',
    content: body.message
  });

  // Create task
  const task = await taskRepo.create({
    projectId: body.projectId,
    userId: user.id,
    type: 'chat_request',
    title: body.message.substring(0, 100),
    description: body.message,
    priority: 3
  });

  // Initialize agent
  const agent = new Agent({
    apiKey: process.env.ANTHROPIC_API_KEY!,
  });

  return streamSSE(c, async (stream) => {
    try {
      for await (const chunk of agent.processStream({
        project,
        taskType: 'chat_request',
        prompt: body.message,
        conversationHistory,
        fileContext: body.files,
        forceModel: body.forceModel,
      })) {
        if (chunk.type === 'text') {
          await stream.writeSSE({
            data: JSON.stringify({ type: 'text', content: chunk.content }),
          });
        } else if (chunk.type === 'progress') {
          await stream.writeSSE({
            data: JSON.stringify({ type: 'progress', ...chunk.progress }),
          });
        } else if (chunk.type === 'done' && chunk.response) {
          // Save assistant message
          await conversationRepo.addMessage({
            conversationId: conversationId!,
            role: 'assistant',
            content: chunk.response.content
          });

          // Update task
          await taskRepo.setOutput(
            task.id,
            { response: chunk.response.content, files: chunk.response.files },
            chunk.response.reviewResult,
            chunk.response.model,
            chunk.response.tokensInput,
            chunk.response.tokensOutput,
            chunk.response.costUsd
          );
          await taskRepo.updateStatus(task.id, 'completed');

          await stream.writeSSE({
            data: JSON.stringify({
              type: 'done',
              conversationId,
              model: chunk.response.model,
              tokensInput: chunk.response.tokensInput,
              tokensOutput: chunk.response.tokensOutput,
              costUsd: chunk.response.costUsd,
              files: chunk.response.files,
              reviewResult: chunk.response.reviewResult,
            }),
          });
        }
      }
    } catch (error) {
      await taskRepo.updateStatus(task.id, 'failed');
      await stream.writeSSE({
        data: JSON.stringify({
          type: 'error',
          message: error instanceof Error ? error.message : 'Unknown error',
        }),
      });
    }
  });
});

/**
 * POST /plan - Generate an implementation plan for a feature request.
 *
 * Uses the AI agent to analyze the request and create a phased
 * implementation plan with affected files and complexity estimates.
 *
 * @param projectId - The project to create the plan for
 * @param conversationId - Optional conversation context
 * @param request - Description of what needs to be implemented
 * @returns Plan object with phases, affected files, and cost metrics
 */
agentRoutes.post('/plan', zValidator('json', generatePlanSchema), async (c) => {
  const user = getUser(c);
  const body = c.req.valid('json');

  const projectRepo = new ProjectRepository(getClient());

  const role = await projectRepo.getUserRole(body.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const project = await projectRepo.getById(body.projectId);
  if (!project) {
    throw notFound('Project');
  }

  // Initialize agent
  const agent = new Agent({
    apiKey: process.env.ANTHROPIC_API_KEY!,
  });

  const planPrompt = `You are helping plan an implementation for the following request:

${body.request}

Please create a detailed implementation plan broken into phases. For each phase, specify:
1. Title
2. Description of what will be done
3. List of files that will be affected
4. Estimated complexity

Respond in this JSON format:
{
  "title": "Overall plan title",
  "description": "Brief description of the implementation",
  "phases": [
    {
      "title": "Phase 1 title",
      "description": "What this phase accomplishes",
      "filesAffected": ["path/to/file1.ts", "path/to/file2.ts"],
      "complexity": "low|medium|high"
    }
  ]
}`;

  const response = await agent.process({
    project,
    taskType: 'suggestion',
    prompt: planPrompt,
    forceModel: 'claude-opus-4-5-20251101',
  });

  // Parse the plan from response
  let plan;
  try {
    const jsonMatch = response.content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      plan = JSON.parse(jsonMatch[0]);
    } else {
      throw new Error('No JSON found in response');
    }
  } catch {
    throw badRequest('Failed to parse plan from AI response');
  }

  return c.json({
    success: true,
    data: {
      plan,
      model: response.model,
      tokensInput: response.tokensInput,
      tokensOutput: response.tokensOutput,
      costUsd: response.costUsd,
    },
  });
});

/**
 * POST /execute - Execute a queued task through the AI agent.
 *
 * Takes a task that is in 'queued' status, runs it through the agent,
 * and updates the task with results and review status.
 *
 * @param taskId - The ID of the queued task to execute
 * @returns Task execution results including output, files, and review status
 * @throws 400 if task is not in 'queued' status
 */
agentRoutes.post('/execute', zValidator('json', executeTaskSchema), async (c) => {
  const user = getUser(c);
  const { taskId } = c.req.valid('json');

  const taskRepo = new TaskRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const task = await taskRepo.getById(taskId);
  if (!task) {
    throw notFound('Task');
  }

  const role = await projectRepo.getUserRole(task.projectId, user.id);
  if (!role || !['owner', 'admin', 'editor'].includes(role)) {
    throw forbidden('You cannot execute tasks in this project');
  }

  if (task.status !== 'queued') {
    throw badRequest('Task is not ready for execution');
  }

  const project = await projectRepo.getById(task.projectId);
  if (!project) {
    throw notFound('Project');
  }

  // Update task status
  await taskRepo.updateStatus(taskId, 'running');

  await globalEventEmitter.emit('task.started', {
    userId: user.id,
    projectId: task.projectId,
    payload: { taskId },
  });

  // Initialize agent
  const agent = new Agent({
    apiKey: process.env.ANTHROPIC_API_KEY!,
  });

  // Load actual file contents if project has a root path
  let fileContext: Array<{ path: string; content: string }> | undefined;
  if (task.filesAffected && task.filesAffected.length > 0 && project.rootPath) {
    try {
      const fileService = new FileService(project.rootPath);
      fileContext = await fileService.readFiles(task.filesAffected);
    } catch (error) {
      console.warn('Failed to load file contents:', error);
      // Continue without file context if loading fails
    }
  }

  try {
    const response = await agent.process({
      project,
      taskType: task.type,
      prompt: task.description || task.title,
      fileContext,
      forceModel: task.type === 'phase' ? 'claude-opus-4-5-20251101' : undefined,
    });

    // Update task with results
    await taskRepo.setOutput(
      taskId,
      { response: response.content, files: response.files },
      response.reviewResult,
      response.model,
      response.tokensInput,
      response.tokensOutput,
      response.costUsd
    );

    // Determine final status based on review
    const finalStatus = response.reviewResult?.passed ? 'completed' : 'reviewing';
    await taskRepo.updateStatus(taskId, finalStatus);

    await globalEventEmitter.emit('task.completed', {
      userId: user.id,
      projectId: task.projectId,
      payload: {
        task: { ...task, status: finalStatus as any },
        output: { response: response.content, files: response.files },
        reviewResult: response.reviewResult,
      },
    });

    return c.json({
      success: true,
      data: {
        taskId,
        status: finalStatus,
        output: response.content,
        files: response.files,
        reviewResult: response.reviewResult,
        model: response.model,
        costUsd: response.costUsd,
      },
    });
  } catch (error) {
    await taskRepo.updateStatus(taskId, 'failed');

    await globalEventEmitter.emit('task.failed', {
      userId: user.id,
      projectId: task.projectId,
      payload: {
        taskId,
        error: error instanceof Error ? error.message : 'Unknown error',
        canRetry: true,
      },
    });

    throw error;
  }
});

/**
 * POST /apply - Apply generated file changes to the project filesystem.
 *
 * Takes files generated by a task and writes them to the project directory.
 * Requires the project to have a rootPath configured.
 *
 * @param taskId - The task that generated the files
 * @param files - Optional override files to apply (defaults to task output files)
 * @returns Results with success/failed file lists
 */
agentRoutes.post('/apply', zValidator('json', applyFilesSchema), async (c) => {
  const user = getUser(c);
  const { taskId, files: overrideFiles } = c.req.valid('json');

  const taskRepo = new TaskRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const task = await taskRepo.getById(taskId);
  if (!task) {
    throw notFound('Task');
  }

  const role = await projectRepo.getUserRole(task.projectId, user.id);
  if (!role || !['owner', 'admin', 'editor'].includes(role)) {
    throw forbidden('You cannot apply changes in this project');
  }

  const project = await projectRepo.getById(task.projectId);
  if (!project) {
    throw notFound('Project');
  }

  if (!project.rootPath) {
    throw badRequest('Project does not have a root path configured');
  }

  // Get files to apply - either from override or from task output
  const filesToApply = overrideFiles || (task.output as any)?.files;
  if (!filesToApply || filesToApply.length === 0) {
    throw badRequest('No files to apply');
  }

  // Initialize file service with project root
  const fileService = new FileService(project.rootPath);

  // Apply the files
  const result = await fileService.applyGeneratedFiles(filesToApply);

  // Emit event for applied changes
  await globalEventEmitter.emit('task.completed', {
    userId: user.id,
    projectId: task.projectId,
    payload: {
      task,
      output: { response: `Applied ${result.success.length} files successfully` },
    },
  });

  return c.json({
    success: true,
    data: {
      taskId,
      applied: result.success,
      failed: result.failed,
      totalApplied: result.success.length,
      totalFailed: result.failed.length,
    },
  });
});

/**
 * POST /read-files - Read files from the project filesystem.
 *
 * Utility endpoint to read file contents for providing context to the agent.
 *
 * @param projectId - The project to read from
 * @param files - Array of file paths to read
 * @returns File contents for each successfully read file
 */
agentRoutes.post('/read-files', zValidator('json', z.object({
  projectId: z.string().uuid(),
  files: z.array(z.string()).min(1).max(50),
})), async (c) => {
  const user = getUser(c);
  const { projectId, files } = c.req.valid('json');

  const projectRepo = new ProjectRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const project = await projectRepo.getById(projectId);
  if (!project) {
    throw notFound('Project');
  }

  if (!project.rootPath) {
    throw badRequest('Project does not have a root path configured');
  }

  const fileService = new FileService(project.rootPath);
  const fileContents = await fileService.readFiles(files);

  return c.json({
    success: true,
    data: {
      files: fileContents,
      totalRead: fileContents.length,
      totalRequested: files.length,
    },
  });
});

/**
 * GET /list-files - List files in the project directory.
 *
 * @param projectId - The project to list files from
 * @param pattern - Optional glob pattern (defaults to source files)
 * @returns List of file paths in the project
 */
agentRoutes.get('/list-files', async (c) => {
  const user = getUser(c);
  const projectId = c.req.query('projectId');
  const pattern = c.req.query('pattern');

  if (!projectId) {
    throw badRequest('projectId is required');
  }

  const projectRepo = new ProjectRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const project = await projectRepo.getById(projectId);
  if (!project) {
    throw notFound('Project');
  }

  if (!project.rootPath) {
    throw badRequest('Project does not have a root path configured');
  }

  const fileService = new FileService(project.rootPath);
  const files = await fileService.listFiles('.', pattern || undefined);

  return c.json({
    success: true,
    data: {
      files,
      totalFiles: files.length,
    },
  });
});
