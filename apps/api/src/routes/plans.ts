import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { PlanRepository, ProjectRepository, TaskRepository, getClient } from '@ender/db';
import { globalEventEmitter } from '@ender/events';
import { getUser } from '../middleware/auth.js';
import { notFound, forbidden, badRequest } from '../middleware/error-handler.js';

export const planRoutes = new Hono();

const phaseSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  filesAffected: z.array(z.string()),
  dependencies: z.array(z.number()).optional(),
  estimatedTokens: z.number().optional(),
});

const createPlanSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  phases: z.array(phaseSchema).min(1),
  conversationId: z.string().uuid().optional(),
});

const updatePlanSchema = z.object({
  phases: z.array(phaseSchema).min(1),
});

// List plans for a project
planRoutes.get('/', async (c) => {
  const user = getUser(c);
  const projectId = c.req.query('projectId');

  if (!projectId) {
    throw badRequest('projectId is required');
  }

  const projectRepo = new ProjectRepository(getClient());
  const planRepo = new PlanRepository(getClient());

  const role = await projectRepo.getUserRole(projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const plans = await planRepo.getByProject(projectId);

  return c.json({
    success: true,
    data: plans,
  });
});

// Get single plan
planRoutes.get('/:id', async (c) => {
  const user = getUser(c);
  const planId = c.req.param('id');

  const planRepo = new PlanRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const plan = await planRepo.getById(planId);
  if (!plan) {
    throw notFound('Plan');
  }

  const role = await projectRepo.getUserRole(plan.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this plan');
  }

  return c.json({
    success: true,
    data: plan,
  });
});

// Create plan
planRoutes.post('/', zValidator('json', createPlanSchema), async (c) => {
  const user = getUser(c);
  const body = c.req.valid('json');

  const projectRepo = new ProjectRepository(getClient());
  const planRepo = new PlanRepository(getClient());

  const role = await projectRepo.getUserRole(body.projectId, user.id);
  if (!role) {
    throw forbidden('You do not have access to this project');
  }

  const plan = await planRepo.create({
    projectId: body.projectId,
    title: body.title,
    description: body.description,
    phases: body.phases.map((phase, index) => ({
      ...phase,
      number: index + 1,
      estimatedTime: `${phase.estimatedTokens || 1000} tokens`,
      estimatedTokens: phase.estimatedTokens || 1000,
    })),
    conversationId: body.conversationId,
    createdBy: user.id
  });

  await globalEventEmitter.emit('plan.created', {
    userId: user.id,
    projectId: body.projectId,
    payload: { plan },
  });

  return c.json({
    success: true,
    data: plan,
  }, 201);
});

// Update plan phases
planRoutes.put('/:id', zValidator('json', updatePlanSchema), async (c) => {
  const user = getUser(c);
  const planId = c.req.param('id');
  const { phases } = c.req.valid('json');

  const planRepo = new PlanRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const plan = await planRepo.getById(planId);
  if (!plan) {
    throw notFound('Plan');
  }

  const role = await projectRepo.getUserRole(plan.projectId, user.id);
  if (!role || !['owner', 'admin', 'editor'].includes(role)) {
    throw forbidden('You cannot modify this plan');
  }

  if (plan.status !== 'draft' && plan.status !== 'pending_approval') {
    throw badRequest('Can only modify draft or pending plans');
  }

  const updatedPlan = await planRepo.updatePhases(
    planId,
    phases.map((phase, index) => ({
      ...phase,
      number: index + 1,
      estimatedTime: `${phase.estimatedTokens || 1000} tokens`,
      estimatedTokens: phase.estimatedTokens || 1000,
      status: 'pending' as const,
    }))
  );

  return c.json({
    success: true,
    data: updatedPlan,
  });
});

/**
 * POST /:id/approve - Approve a plan for execution.
 *
 * Changes plan status from 'pending_approval' to 'approved'.
 * Only owners, admins, and editors can approve plans.
 *
 * @param id - The plan ID to approve
 * @throws 400 if plan is not in 'pending_approval' status
 */
planRoutes.post('/:id/approve', async (c) => {
  const user = getUser(c);
  const planId = c.req.param('id');

  const planRepo = new PlanRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const plan = await planRepo.getById(planId);
  if (!plan) {
    throw notFound('Plan');
  }

  const role = await projectRepo.getUserRole(plan.projectId, user.id);
  if (!role || !['owner', 'admin', 'editor'].includes(role)) {
    throw forbidden('You cannot approve this plan');
  }

  if (plan.status !== 'pending_approval') {
    throw badRequest('Plan is not pending approval');
  }

  await planRepo.updateStatus(planId, 'approved', user.id);

  await globalEventEmitter.emit('plan.approved', {
    userId: user.id,
    projectId: plan.projectId,
    payload: { planId, approvedBy: user.id },
  });

  return c.json({ success: true });
});

// Reject plan
planRoutes.post('/:id/reject', async (c) => {
  const user = getUser(c);
  const planId = c.req.param('id');

  const planRepo = new PlanRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const plan = await planRepo.getById(planId);
  if (!plan) {
    throw notFound('Plan');
  }

  const role = await projectRepo.getUserRole(plan.projectId, user.id);
  if (!role || !['owner', 'admin', 'editor'].includes(role)) {
    throw forbidden('You cannot reject this plan');
  }

  if (plan.status !== 'pending_approval') {
    throw badRequest('Plan is not pending approval');
  }

  await planRepo.updateStatus(planId, 'cancelled');

  await globalEventEmitter.emit('plan.rejected', {
    userId: user.id,
    projectId: plan.projectId,
    payload: { planId, rejectedBy: user.id },
  });

  return c.json({ success: true });
});

/**
 * POST /:id/execute - Start execution of an approved plan.
 *
 * Changes plan status to 'in_progress', sets current phase to 1,
 * and creates a task for the first phase. Only works on approved plans.
 *
 * @param id - The plan ID to execute
 * @returns The created task for the first phase
 * @throws 400 if plan is not in 'approved' status
 */
planRoutes.post('/:id/execute', async (c) => {
  const user = getUser(c);
  const planId = c.req.param('id');

  const planRepo = new PlanRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());
  const taskRepo = new TaskRepository(getClient());

  const plan = await planRepo.getById(planId);
  if (!plan) {
    throw notFound('Plan');
  }

  const role = await projectRepo.getUserRole(plan.projectId, user.id);
  if (!role || !['owner', 'admin', 'editor'].includes(role)) {
    throw forbidden('You cannot execute this plan');
  }

  if (plan.status !== 'approved') {
    throw badRequest('Plan must be approved before execution');
  }

  // Update status to in_progress
  await planRepo.updateStatus(planId, 'in_progress');
  await planRepo.updateCurrentPhase(planId, 1);

  // Create task for first phase
  const firstPhase = plan.phases[0];
  const task = await taskRepo.create({
    projectId: plan.projectId,
    userId: user.id,
    type: 'phase',
    title: `Phase 1: ${firstPhase.title}`,
    description: firstPhase.description,
    priority: 2, // High priority
    planId: planId,
    phaseNumber: 1,
    filesAffected: firstPhase.filesAffected
  });

  await globalEventEmitter.emit('phase.started', {
    userId: user.id,
    projectId: plan.projectId,
    payload: { planId, phaseNumber: 1, taskId: task.id },
  });

  return c.json({
    success: true,
    data: { task },
  });
});

// Delete plan
planRoutes.delete('/:id', async (c) => {
  const user = getUser(c);
  const planId = c.req.param('id');

  const planRepo = new PlanRepository(getClient());
  const projectRepo = new ProjectRepository(getClient());

  const plan = await planRepo.getById(planId);
  if (!plan) {
    throw notFound('Plan');
  }

  const role = await projectRepo.getUserRole(plan.projectId, user.id);
  if (!role || !['owner', 'admin'].includes(role)) {
    throw forbidden('Only owners and admins can delete plans');
  }

  if (plan.status === 'in_progress') {
    throw badRequest('Cannot delete a plan that is in progress');
  }

  await planRepo.delete(planId);

  return c.json({ success: true });
});
