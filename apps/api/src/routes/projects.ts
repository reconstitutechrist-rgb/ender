import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { ProjectRepository, getClient } from '@ender/db';
import { getUser } from '../middleware/auth.js';
import { notFound, forbidden, badRequest } from '../middleware/error-handler.js';

export const projectRoutes = new Hono();

const createProjectSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().optional(),
  techStack: z.array(z.string()).min(1),
  rootPath: z.string().optional(),
  settings: z.object({
    contextBudget: z.object({
      maxFiles: z.number().optional(),
      maxTokens: z.number().optional(),
    }).optional(),
    customRules: z.array(z.string()).optional(),
    behavior: z.object({
      verbosity: z.enum(['minimal', 'balanced', 'detailed']).optional(),
      reviewStrictness: z.enum(['lenient', 'moderate', 'strict']).optional(),
      codingStyle: z.enum(['concise', 'readable', 'documented']).optional(),
      commentLevel: z.enum(['none', 'minimal', 'standard', 'extensive']).optional(),
      autoApproveMinor: z.boolean().optional(),
    }).optional(),
  }).optional(),
});

const updateProjectSchema = createProjectSchema.partial();

const inviteMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(['admin', 'editor', 'viewer']),
});

const updateMemberRoleSchema = z.object({
  role: z.enum(['admin', 'editor', 'viewer']),
});

// List user's projects
projectRoutes.get('/', async (c) => {
  const user = getUser(c);
  const projectRepo = new ProjectRepository(getClient());

  const projects = await projectRepo.getByUser(user.id);

  return c.json({
    success: true,
    data: projects,
  });
});

// Get single project
projectRoutes.get('/:id', async (c) => {
  const user = getUser(c);
  const projectId = c.req.param('id');
  const projectRepo = new ProjectRepository(getClient());

  const project = await projectRepo.getById(projectId);
  if (!project) {
    throw notFound('Project');
  }

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  return c.json({
    success: true,
    data: { ...project, userRole: role },
  });
});

// Create project
projectRoutes.post('/', zValidator('json', createProjectSchema), async (c) => {
  const user = getUser(c);
  const body = c.req.valid('json');
  const projectRepo = new ProjectRepository(getClient());

  const project = await projectRepo.create({
    name: body.name,
    description: body.description,
    techStack: body.techStack,
    rootPath: body.rootPath,
    settings: body.settings as any,
    createdBy: user.id
  });

  return c.json({
    success: true,
    data: project,
  }, 201);
});

// Update project
projectRoutes.put('/:id', zValidator('json', updateProjectSchema), async (c) => {
  const user = getUser(c);
  const projectId = c.req.param('id');
  const body = c.req.valid('json');
  const projectRepo = new ProjectRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role || !['owner', 'admin'].includes(role)) {
    throw forbidden('Only owners and admins can update project settings');
  }

  const project = await projectRepo.update(projectId, body as any);
  if (!project) {
    throw notFound('Project');
  }

  return c.json({
    success: true,
    data: project,
  });
});

// Delete project
projectRoutes.delete('/:id', async (c) => {
  const user = getUser(c);
  const projectId = c.req.param('id');
  const projectRepo = new ProjectRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (role !== 'owner') {
    throw forbidden('Only the owner can delete a project');
  }

  await projectRepo.delete(projectId);

  return c.json({ success: true });
});

// Get project members
projectRoutes.get('/:id/members', async (c) => {
  const user = getUser(c);
  const projectId = c.req.param('id');
  const projectRepo = new ProjectRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const members = await projectRepo.getMembers(projectId);

  return c.json({
    success: true,
    data: members,
  });
});

// Invite member
projectRoutes.post('/:id/invitations', zValidator('json', inviteMemberSchema), async (c) => {
  const user = getUser(c);
  const projectId = c.req.param('id');
  const { email, role: inviteRole } = c.req.valid('json');
  const projectRepo = new ProjectRepository(getClient());

  const userRole = await projectRepo.getUserRole(projectId, user.id);
  if (!userRole || !['owner', 'admin'].includes(userRole)) {
    throw forbidden('Only owners and admins can invite members');
  }

  // Set expiration to 7 days from now
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  const invitation = await projectRepo.createInvitation({
    projectId,
    email,
    role: inviteRole,
    invitedBy: user.id,
    expiresAt
  });

  // TODO: Send invitation email

  return c.json({
    success: true,
    data: invitation,
  }, 201);
});

// Accept invitation
projectRoutes.post('/invitations/:token/accept', async (c) => {
  const user = getUser(c);
  const token = c.req.param('token');
  const projectRepo = new ProjectRepository(getClient());

  const invitation = await projectRepo.getInvitationByToken(token);
  if (!invitation) {
    throw notFound('Invitation');
  }

  if (invitation.expiresAt < new Date()) {
    throw badRequest('Invitation has expired');
  }

  if (invitation.acceptedAt) {
    throw badRequest('Invitation has already been accepted');
  }

  const member = await projectRepo.acceptInvitation(token, user.id);

  return c.json({
    success: true,
    data: member,
  });
});

// Update member role
projectRoutes.put('/:id/members/:userId', zValidator('json', updateMemberRoleSchema), async (c) => {
  const user = getUser(c);
  const projectId = c.req.param('id');
  const targetUserId = c.req.param('userId');
  const { role: newRole } = c.req.valid('json');
  const projectRepo = new ProjectRepository(getClient());

  const userRole = await projectRepo.getUserRole(projectId, user.id);
  if (userRole !== 'owner') {
    throw forbidden('Only the owner can change member roles');
  }

  if (targetUserId === user.id) {
    throw badRequest('Cannot change your own role');
  }

  await projectRepo.updateMemberRole(projectId, targetUserId, newRole);

  return c.json({ success: true });
});

// Remove member
projectRoutes.delete('/:id/members/:userId', async (c) => {
  const user = getUser(c);
  const projectId = c.req.param('id');
  const targetUserId = c.req.param('userId');
  const projectRepo = new ProjectRepository(getClient());

  const userRole = await projectRepo.getUserRole(projectId, user.id);

  // Can remove yourself or if owner/admin
  if (targetUserId !== user.id && !['owner', 'admin'].includes(userRole || '')) {
    throw forbidden('You cannot remove this member');
  }

  if (userRole === 'owner' && targetUserId === user.id) {
    throw badRequest('Owner cannot leave the project. Transfer ownership first.');
  }

  await projectRepo.removeMember(projectId, targetUserId);

  return c.json({ success: true });
});
