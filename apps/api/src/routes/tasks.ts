import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { TaskRepository, ProjectRepository, getClient } from '@ender/db';
import { globalEventEmitter } from '@ender/events';
import { getUser } from '../middleware/auth.js';
import { notFound, forbidden, badRequest } from '../middleware/error-handler.js';
import type { TaskStatus } from '@ender/types';

export const taskRoutes = new Hono();

const createTaskSchema = z.object({
  projectId: z.string().uuid(),
  type: z.enum(['chat_request', 'implementation', 'phase', 'review', 'suggestion', 'documentation']),
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  priority: z.number().min(1).max(4).default(3),
  assignedTo: z.string().uuid().optional(),
  parentTaskId: z.string().uuid().optional(),
  planId: z.string().uuid().optional(),
  phaseNumber: z.number().optional(),
  templateId: z.string().optional(),
  input: z.record(z.unknown()).optional(),
  filesAffected: z.array(z.string()).optional(),
  dependencies: z.array(z.string().uuid()).optional(),
});

const taskFilterSchema = z.object({
  projectId: z.string().uuid().optional(),
  type: z.enum(['chat_request', 'implementation', 'phase', 'review', 'suggestion', 'documentation']).optional(),
  status: z.enum(['queued', 'estimating', 'pending_approval', 'running', 'reviewing', 'completed', 'failed', 'cancelled']).optional(),
  priority: z.number().min(1).max(4).optional(),
  planId: z.string().uuid().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
  offset: z.coerce.number().min(0).default(0),
});

const approveTaskSchema = z.object({
  approved: z.boolean(),
  feedback: z.string().optional(),
});

// List tasks
taskRoutes.get('/', zValidator('query', taskFilterSchema), async (c) => {
  const user = getUser(c);
  const filters = c.req.valid('query');
  const projectRepo = new ProjectRepository(getClient());
  const taskRepo = new TaskRepository(getClient());

  // If project specified, verify access
  if (filters.projectId) {
    const role = await projectRepo.getUserRole(filters.projectId, user.id);
    if (!role) {
      throw forbidden('You do not have access to this project');
    }
  }

  const tasks = await taskRepo.getMany({
    ...filters,
    priority: filters.priority as 1 | 2 | 3 | 4 | undefined,
    userId: filters.projectId ? undefined : user.id,
    limit: filters.limit,
    offset: filters.offset,
  });

  return c.json({
    success: true,
    data: tasks,
  });
});

// Get single task
taskRoutes.get('/:id', async (c) => {
  const user = getUser(c);
  const taskId = c.req.param('id');
  const projectRepo = new ProjectRepository(getClient());
  const taskRepo = new TaskRepository(getClient());

  const task = await taskRepo.getById(taskId);
  if (!task) {
    throw notFound('Task');
  }

  const role = await projectRepo.getUserRole(task.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this task');
  }

  return c.json({
    success: true,
    data: task,
  });
});

/**
 * POST / - Create a new task.
 *
 * Creates a task and checks for file conflicts with existing tasks.
 * Emits a 'task.created' event upon successful creation.
 *
 * @param projectId - The project this task belongs to
 * @param type - The type of task (chat_request, implementation, etc.)
 * @param title - Task title (max 200 chars)
 * @param filesAffected - Files this task will modify (for conflict detection)
 * @returns The created task object
 * @throws 400 if file conflict is detected with another active task
 */
taskRoutes.post('/', zValidator('json', createTaskSchema), async (c) => {
  const user = getUser(c);
  const body = c.req.valid('json');
  const projectRepo = new ProjectRepository(getClient());
  const taskRepo = new TaskRepository(getClient());

  const role = await projectRepo.getUserRole(body.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  // Check for file conflicts
  if (body.filesAffected && body.filesAffected.length > 0) {
    const conflicts = await taskRepo.getTasksAffectingFiles(
      body.projectId,
      body.filesAffected
    );

    if (conflicts.length > 0) {
      throw badRequest('File conflict detected', {
        conflictingTasks: conflicts.map(t => ({
          id: t.id,
          title: t.title,
          filesAffected: t.filesAffected,
        })),
      });
    }
  }

  const task = await taskRepo.create({
    projectId: body.projectId,
    userId: user.id,
    type: body.type,
    title: body.title,
    description: body.description,
    priority: body.priority as 1 | 2 | 3 | 4,
    assignedTo: body.assignedTo,
    parentTaskId: body.parentTaskId,
    planId: body.planId,
    phaseNumber: body.phaseNumber,
    templateId: body.templateId,
    input: body.input as Record<string, unknown>,
    filesAffected: body.filesAffected,
    dependencies: body.dependencies,
  });

  // Emit event
  await globalEventEmitter.emit('task.created', {
    userId: user.id,
    projectId: body.projectId,
    payload: { task },
  });

  return c.json({
    success: true,
    data: task,
  }, 201);
});

/**
 * POST /:id/approval - Approve or reject a task's estimation.
 *
 * For tasks in 'pending_approval' status, approving moves them to 'queued'
 * for execution. Rejecting moves them to 'cancelled'.
 *
 * @param id - The task ID
 * @param approved - Whether to approve (true) or reject (false)
 * @param feedback - Optional feedback for the decision
 * @throws 400 if task is not in 'pending_approval' status
 */
taskRoutes.post('/:id/approval', zValidator('json', approveTaskSchema), async (c) => {
  const user = getUser(c);
  const taskId = c.req.param('id');
  const { approved } = c.req.valid('json');
  const projectRepo = new ProjectRepository(getClient());
  const taskRepo = new TaskRepository(getClient());

  const task = await taskRepo.getById(taskId);
  if (!task) {
    throw notFound('Task');
  }

  const role = await projectRepo.getUserRole(task.projectId, user.id);
  if (!role || !['owner', 'admin', 'editor'].includes(role)) {
    throw forbidden('You cannot approve tasks in this project');
  }

  if (task.status !== 'pending_approval') {
    throw badRequest('Task is not pending approval');
  }

  const newStatus: TaskStatus = approved ? 'queued' : 'cancelled';
  await taskRepo.updateStatus(taskId, newStatus);

  if (approved) {
    await globalEventEmitter.emit('task.started', {
      userId: user.id,
      projectId: task.projectId,
      payload: { taskId },
    });
  } else {
    await globalEventEmitter.emit('task.cancelled', {
      userId: user.id,
      projectId: task.projectId,
      payload: { taskId },
    });
  }

  return c.json({ success: true });
});

// Cancel task
taskRoutes.post('/:id/cancel', async (c) => {
  const user = getUser(c);
  const taskId = c.req.param('id');
  const projectRepo = new ProjectRepository(getClient());
  const taskRepo = new TaskRepository(getClient());

  const task = await taskRepo.getById(taskId);
  if (!task) {
    throw notFound('Task');
  }

  const role = await projectRepo.getUserRole(task.projectId, user.id);
  if (!role || !['owner', 'admin', 'editor'].includes(role)) {
    throw forbidden('You cannot cancel tasks in this project');
  }

  if (['completed', 'cancelled'].includes(task.status)) {
    throw badRequest('Task cannot be cancelled');
  }

  await taskRepo.cancel(taskId);

  await globalEventEmitter.emit('task.cancelled', {
    userId: user.id,
    projectId: task.projectId,
    payload: { taskId },
  });

  return c.json({ success: true });
});

// Delete task
taskRoutes.delete('/:id', async (c) => {
  const user = getUser(c);
  const taskId = c.req.param('id');
  const projectRepo = new ProjectRepository(getClient());
  const taskRepo = new TaskRepository(getClient());

  const task = await taskRepo.getById(taskId);
  if (!task) {
    throw notFound('Task');
  }

  const role = await projectRepo.getUserRole(task.projectId, user.id);
  if (!role || !['owner', 'admin'].includes(role)) {
    throw forbidden('Only owners and admins can delete tasks');
  }

  await taskRepo.delete(taskId);

  return c.json({ success: true });
});
