import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { UsageRepository, ProjectRepository, getClient } from '@ender/db';
import { getUser } from '../middleware/auth.js';
import { forbidden, badRequest } from '../middleware/error-handler.js';

export const usageRoutes = new Hono();

const periodSchema = z.enum(['day', 'week', 'month']);

const setBudgetSchema = z.object({
  monthlyLimitUsd: z.number().min(0).optional(),
  warningThresholdPercent: z.number().min(0).max(100).default(80),
  hardLimit: z.boolean().default(false),
});

// Get usage summary
usageRoutes.get('/summary', async (c) => {
  const user = getUser(c);
  const period = (c.req.query('period') || 'month') as 'day' | 'week' | 'month';
  const projectId = c.req.query('projectId');

  const projectRepo = new ProjectRepository(getClient());
  const usageRepo = new UsageRepository(getClient());

  // If project specified, verify access
  if (projectId) {
    const role = await projectRepo.getUserRole(projectId, user.id);
    if (!role) {
      throw forbidden('You do not have access to this project');
    }
  }

  const summary = await usageRepo.getSummary(user.id, period, projectId);

  return c.json({
    success: true,
    data: summary,
  });
});

// Get current month usage
usageRoutes.get('/current', async (c) => {
  const user = getUser(c);

  const usageRepo = new UsageRepository(getClient());

  const usage = await usageRepo.getCurrentMonthUsage(user.id);

  return c.json({
    success: true,
    data: {
      currentMonthUsd: usage,
    },
  });
});

// Get budget settings
usageRoutes.get('/budget', async (c) => {
  const user = getUser(c);
  const projectId = c.req.query('projectId');

  const projectRepo = new ProjectRepository(getClient());
  const usageRepo = new UsageRepository(getClient());

  // If project specified, verify access
  if (projectId) {
    const role = await projectRepo.getUserRole(projectId, user.id);
    if (!role) {
      throw forbidden('You do not have access to this project');
    }
  }

  const settings = await usageRepo.getBudgetSettings(user.id, projectId);

  return c.json({
    success: true,
    data: settings || {
      monthlyLimitUsd: null,
      warningThresholdPercent: 80,
      hardLimit: false,
    },
  });
});

// Set budget settings
usageRoutes.put('/budget', zValidator('json', setBudgetSchema), async (c) => {
  const user = getUser(c);
  const projectId = c.req.query('projectId');
  const body = c.req.valid('json');

  const projectRepo = new ProjectRepository(getClient());
  const usageRepo = new UsageRepository(getClient());

  // If project specified, verify access
  if (projectId) {
    const role = await projectRepo.getUserRole(projectId, user.id);
    if (!role || !['owner', 'admin'].includes(role)) {
      throw forbidden('Only owners and admins can set budget settings');
    }
  }

  const settings = await usageRepo.setBudgetSettings({
    userId: user.id,
    projectId: projectId,
    monthlyLimitUsd: body.monthlyLimitUsd,
    warningThresholdPercent: body.warningThresholdPercent,
    hardLimit: body.hardLimit
  });

  return c.json({
    success: true,
    data: settings,
  });
});

// Get usage breakdown by project
usageRoutes.get('/by-project', async (c) => {
  const user = getUser(c);
  const period = (c.req.query('period') || 'month') as 'day' | 'week' | 'month';

  const usageRepo = new UsageRepository(getClient());

  const summary = await usageRepo.getSummary(user.id, period);

  return c.json({
    success: true,
    data: {
      byProject: summary.byProject,
      totalTokens: summary.totalTokens,
      totalCost: summary.totalCost,
    },
  });
});

// Get usage breakdown by model
usageRoutes.get('/by-model', async (c) => {
  const user = getUser(c);
  const period = (c.req.query('period') || 'month') as 'day' | 'week' | 'month';

  const usageRepo = new UsageRepository(getClient());

  const summary = await usageRepo.getSummary(user.id, period);

  return c.json({
    success: true,
    data: {
      byModel: summary.byModel,
      totalTokens: summary.totalTokens,
      totalCost: summary.totalCost,
    },
  });
});
