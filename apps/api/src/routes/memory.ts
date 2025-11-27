import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { MemoryRepository, ProjectRepository, getClient } from '@ender/db';
import { Agent } from '@ender/core';
import { getUser } from '../middleware/auth.js';
import { notFound, forbidden, badRequest } from '../middleware/error-handler.js';

export const memoryRoutes = new Hono();

const createMemorySchema = z.object({
  projectId: z.string().uuid(),
  category: z.enum([
    'architecture',
    'conventions',
    'dependencies',
    'known_issues',
    'business_logic',
    'decisions',
    'updates',
  ]),
  content: z.string().min(1),
  metadata: z.record(z.unknown()).optional(),
});

const searchMemorySchema = z.object({
  projectId: z.string().uuid(),
  query: z.string().min(1),
  category: z.enum([
    'architecture',
    'conventions',
    'dependencies',
    'known_issues',
    'business_logic',
    'decisions',
    'updates',
  ]).optional(),
  limit: z.coerce.number().min(1).max(50).default(10),
});

// List memory for a project
memoryRoutes.get('/', async (c) => {
  const user = getUser(c);
  const projectId = c.req.query('projectId');
  const category = c.req.query('category');
  const includeArchived = c.req.query('includeArchived') === 'true';
  const limit = parseInt(c.req.query('limit') || '50', 10);

  if (!projectId) {
    throw badRequest('projectId is required');
  }

  const projectRepo = new ProjectRepository(getClient());
  const memoryRepo = new MemoryRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const memories = await memoryRepo.getByProject(projectId, {
    category: category as any,
    includeArchived,
    limit,
  });

  return c.json({
    success: true,
    data: memories,
  });
});

// Get active memory
memoryRoutes.get('/active', async (c) => {
  const user = getUser(c);
  const projectId = c.req.query('projectId');
  const maxAgeDays = parseInt(c.req.query('maxAgeDays') || '30', 10);

  if (!projectId) {
    throw badRequest('projectId is required');
  }

  const projectRepo = new ProjectRepository(getClient());
  const memoryRepo = new MemoryRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const memories = await memoryRepo.getActiveMemory(projectId, maxAgeDays);

  return c.json({
    success: true,
    data: memories,
  });
});

// Search memory
memoryRoutes.get('/search', zValidator('query', searchMemorySchema), async (c) => {
  const user = getUser(c);
  const { projectId, query, category, limit } = c.req.valid('query');

  const projectRepo = new ProjectRepository(getClient());
  const memoryRepo = new MemoryRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const memories = await memoryRepo.search(projectId, query, {
    category,
    limit,
  });

  return c.json({
    success: true,
    data: memories,
  });
});

// Get single memory entry
memoryRoutes.get('/:id', async (c) => {
  const user = getUser(c);
  const memoryId = c.req.param('id');

  const memoryRepo = new MemoryRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const memory = await memoryRepo.getById(memoryId);
  if (!memory) {
    throw notFound('Memory');
  }

  const role = await projectRepo.getUserRole(memory.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this memory');
  }

  return c.json({
    success: true,
    data: memory,
  });
});

// Create memory entry
memoryRoutes.post('/', zValidator('json', createMemorySchema), async (c) => {
  const user = getUser(c);
  const body = c.req.valid('json');

  const projectRepo = new ProjectRepository(getClient());
  const memoryRepo = new MemoryRepository(getClient());

  const role = await projectRepo.getUserRole(body.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const memory = await memoryRepo.create({
    projectId: body.projectId,
    category: body.category,
    content: body.content,
    metadata: body.metadata,
    createdBy: user.id
  });

  return c.json({
    success: true,
    data: memory,
  }, 201);
});

// Archive memory entry
memoryRoutes.post('/:id/archive', async (c) => {
  const user = getUser(c);
  const memoryId = c.req.param('id');

  const memoryRepo = new MemoryRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const memory = await memoryRepo.getById(memoryId);
  if (!memory) {
    throw notFound('Memory');
  }

  const role = await projectRepo.getUserRole(memory.projectId, user.id);
  if (!role || !['owner', 'admin', 'editor'].includes(role)) {
    throw forbidden('You cannot archive this memory');
  }

  await memoryRepo.archive(memoryId);

  return c.json({ success: true });
});

// Delete memory entry
memoryRoutes.delete('/:id', async (c) => {
  const user = getUser(c);
  const memoryId = c.req.param('id');

  const memoryRepo = new MemoryRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const memory = await memoryRepo.getById(memoryId);
  if (!memory) {
    throw notFound('Memory');
  }

  const role = await projectRepo.getUserRole(memory.projectId, user.id);
  if (!role || !['owner', 'admin'].includes(role)) {
    throw forbidden('Only owners and admins can delete memory entries');
  }

  await memoryRepo.delete(memoryId);

  return c.json({ success: true });
});

// Trigger summarization
memoryRoutes.post('/summarize', async (c) => {
  const user = getUser(c);
  const projectId = c.req.query('projectId');
  const category = c.req.query('category');
  const olderThanDays = parseInt(c.req.query('olderThanDays') || '30', 10);

  if (!projectId) {
    throw badRequest('projectId is required');
  }

  const projectRepo = new ProjectRepository(getClient());
  const memoryRepo = new MemoryRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role || !['owner', 'admin'].includes(role)) {
    throw forbidden('Only owners and admins can trigger summarization');
  }

  const project = await projectRepo.getById(projectId);
  if (!project) {
    throw notFound('Project');
  }

  const entries = await memoryRepo.getEntriesForSummarization(projectId, olderThanDays);

  const toSummarize = category
    ? entries.filter(e => e.category === category)
    : entries;

  if (toSummarize.length === 0) {
    return c.json({
      success: true,
      data: { summarized: 0, message: 'No entries to summarize' },
    });
  }

  // Group entries by category for summarization
  const entriesByCategory = toSummarize.reduce((acc, entry) => {
    if (!acc[entry.category]) {
      acc[entry.category] = [];
    }
    acc[entry.category].push(entry);
    return acc;
  }, {} as Record<string, typeof toSummarize>);

  // Initialize AI agent
  const agent = new Agent({
    apiKey: process.env.ANTHROPIC_API_KEY!,
  });

  const summaries: Array<{ category: string; count: number; summaryId: string }> = [];

  // Process each category
  for (const [cat, categoryEntries] of Object.entries(entriesByCategory)) {
    if (categoryEntries.length === 0) continue;

    // Build summarization prompt
    const entriesText = categoryEntries
      .map((entry, idx) => {
        const date = entry.createdAt.toISOString().split('T')[0];
        return `[Entry ${idx + 1}] (${date})\n${entry.content}`;
      })
      .join('\n\n---\n\n');

    const summarizationPrompt = `You are helping to consolidate and summarize project memory entries.

The following are ${categoryEntries.length} memory entries from the "${cat}" category that need to be summarized into a single, coherent summary:

${entriesText}

Please create a comprehensive summary that:
1. Preserves all important information and key details
2. Removes redundancy and combines related information
3. Maintains chronological context where relevant
4. Is clear and well-organized
5. Can serve as a replacement for the original entries

Provide only the summary text, without any preamble or meta-commentary.`;

    try {
      // Generate summary
      const response = await agent.process({
        project,
        taskType: 'documentation',
        prompt: summarizationPrompt,
      });

      // Create summarized memory entry
      const summary = await memoryRepo.createSummary({
        projectId,
        category: cat as any,
        content: response.content,
        originalIds: categoryEntries.map(e => e.id),
        createdBy: user.id,
      });

      summaries.push({
        category: cat,
        count: categoryEntries.length,
        summaryId: summary.id,
      });
    } catch (error) {
      console.error(`Failed to summarize ${cat} entries:`, error);
      // Continue with other categories even if one fails
    }
  }

  return c.json({
    success: true,
    data: {
      summarized: summaries.reduce((sum, s) => sum + s.count, 0),
      summaries,
      message: `Successfully summarized ${summaries.length} categories`,
    },
  });
});
