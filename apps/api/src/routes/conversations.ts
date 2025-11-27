import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { ConversationRepository, ProjectRepository, getClient } from '@ender/db';
import { getUser } from '../middleware/auth.js';
import { notFound, forbidden, badRequest } from '../middleware/error-handler.js';

export const conversationRoutes = new Hono();

const createConversationSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1).max(200).optional(),
});

const addMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1),
  metadata: z.record(z.unknown()).optional(),
});

const updateTitleSchema = z.object({
  title: z.string().min(1).max(200),
});

// List conversations for a project
conversationRoutes.get('/', async (c) => {
  const user = getUser(c);
  const projectId = c.req.query('projectId');
  const limit = parseInt(c.req.query('limit') || '50', 10);

  if (!projectId) {
    throw badRequest('projectId is required');
  }

  const projectRepo = new ProjectRepository(getClient());
  const conversationRepo = new ConversationRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const conversations = await conversationRepo.getByProject(projectId, limit);

  return c.json({
    success: true,
    data: conversations,
  });
});

// Get single conversation with messages
conversationRoutes.get('/:id', async (c) => {
  const user = getUser(c);
  const conversationId = c.req.param('id');

  const conversationRepo = new ConversationRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const conversation = await conversationRepo.getById(conversationId);
  if (!conversation) {
    throw notFound('Conversation');
  }

  const role = await projectRepo.getUserRole(conversation.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this conversation');
  }

  const messages = await conversationRepo.getMessages(conversationId);

  return c.json({
    success: true,
    data: {
      ...conversation,
      messages,
    },
  });
});

// Create conversation
conversationRoutes.post('/', zValidator('json', createConversationSchema), async (c) => {
  const user = getUser(c);
  const body = c.req.valid('json');

  const projectRepo = new ProjectRepository(getClient());
  const conversationRepo = new ConversationRepository(getClient());

  const role = await projectRepo.getUserRole(body.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const conversation = await conversationRepo.create({
    projectId: body.projectId,
    userId: user.id,
    title: body.title
  });

  return c.json({
    success: true,
    data: conversation,
  }, 201);
});

// Add message to conversation
conversationRoutes.post('/:id/messages', zValidator('json', addMessageSchema), async (c) => {
  const user = getUser(c);
  const conversationId = c.req.param('id');
  const body = c.req.valid('json');

  const conversationRepo = new ConversationRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const conversation = await conversationRepo.getById(conversationId);
  if (!conversation) {
    throw notFound('Conversation');
  }

  const role = await projectRepo.getUserRole(conversation.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this conversation');
  }

  const message = await conversationRepo.addMessage({
    conversationId,
    role: body.role,
    content: body.content,
    metadata: body.metadata
  });

  return c.json({
    success: true,
    data: message,
  }, 201);
});

// Get messages for a conversation
conversationRoutes.get('/:id/messages', async (c) => {
  const user = getUser(c);
  const conversationId = c.req.param('id');
  const limit = parseInt(c.req.query('limit') || '100', 10);

  const conversationRepo = new ConversationRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const conversation = await conversationRepo.getById(conversationId);
  if (!conversation) {
    throw notFound('Conversation');
  }

  const role = await projectRepo.getUserRole(conversation.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this conversation');
  }

  const messages = await conversationRepo.getMessages(conversationId, limit);

  return c.json({
    success: true,
    data: messages,
  });
});

// Update conversation title
conversationRoutes.put('/:id', zValidator('json', updateTitleSchema), async (c) => {
  const user = getUser(c);
  const conversationId = c.req.param('id');
  const { title } = c.req.valid('json');

  const conversationRepo = new ConversationRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const conversation = await conversationRepo.getById(conversationId);
  if (!conversation) {
    throw notFound('Conversation');
  }

  const role = await projectRepo.getUserRole(conversation.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this conversation');
  }

  await conversationRepo.updateTitle(conversationId, title);

  return c.json({ success: true });
});

// Delete conversation
conversationRoutes.delete('/:id', async (c) => {
  const user = getUser(c);
  const conversationId = c.req.param('id');

  const conversationRepo = new ConversationRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const conversation = await conversationRepo.getById(conversationId);
  if (!conversation) {
    throw notFound('Conversation');
  }

  const role = await projectRepo.getUserRole(conversation.projectId, user.id);
  if (!role || !['owner', 'admin'].includes(role)) {
    throw forbidden('Only owners and admins can delete conversations');
  }

  await conversationRepo.delete(conversationId);

  return c.json({ success: true });
});
