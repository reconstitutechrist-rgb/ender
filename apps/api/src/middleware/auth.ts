import type { Context, Next } from 'hono';
import { createMiddleware } from 'hono/factory';
import { getClient } from '@ender/db';
import { unauthorized, forbidden } from './error-handler.js';
import type { ProjectRole } from '@ender/types';

export interface AuthUser {
  id: string;
  email: string;
}

declare module 'hono' {
  interface ContextVariableMap {
    user: AuthUser;
  }
}

/**
 * Require authentication
 */
export const authMiddleware = createMiddleware(async (c: Context, next: Next) => {
  const authHeader = c.req.header('Authorization');
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw unauthorized('Missing or invalid authorization header');
  }

  const token = authHeader.substring(7);
  const supabase = getClient();

  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    throw unauthorized('Invalid or expired token');
  }

  c.set('user', {
    id: user.id,
    email: user.email!,
  });

  await next();
});

/**
 * Optional authentication - doesn't throw if not authenticated
 */
export const optionalAuth = createMiddleware(async (c: Context, next: Next) => {
  const authHeader = c.req.header('Authorization');
  
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    const supabase = getClient();
    const { data: { user } } = await supabase.auth.getUser(token);
    
    if (user) {
      c.set('user', {
        id: user.id,
        email: user.email!,
      });
    }
  }

  await next();
});

/**
 * Require specific project role
 */
export function requireRole(...allowedRoles: ProjectRole[]) {
  return createMiddleware(async (c: Context, next: Next) => {
    const user = c.get('user');
    if (!user) {
      throw unauthorized('Authentication required');
    }

    const projectId = c.req.param('projectId') || c.req.query('projectId');
    if (!projectId) {
      throw forbidden('Project ID required');
    }

    const supabase = getClient();
    const { data: member } = await supabase
      .from('project_members')
      .select('role')
      .eq('project_id', projectId)
      .eq('user_id', user.id)
      .single();

    if (!member || !allowedRoles.includes(member.role)) {
      throw forbidden(`This action requires one of these roles: ${allowedRoles.join(', ')}`);
    }

    await next();
  });
}

export function getUser(c: Context): AuthUser {
  return c.get('user');
}
