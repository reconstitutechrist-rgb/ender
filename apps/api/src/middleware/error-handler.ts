import type { Context } from 'hono';
import type { ApiError } from '@ender/types';

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code?: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string) {
    super(404, `${resource} not found`, 'NOT_FOUND');
    this.name = 'NotFoundError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(403, message, 'FORBIDDEN');
    this.name = 'ForbiddenError';
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, message, 'CONFLICT');
    this.name = 'ConflictError';
  }
}

export class BudgetExceededError extends AppError {
  constructor(limit: number, current: number) {
    super(402, `Budget limit exceeded: $${current.toFixed(2)} / $${limit.toFixed(2)}`, 'BUDGET_EXCEEDED', { limit, current });
    this.name = 'BudgetExceededError';
  }
}

export function errorHandler(err: Error, c: Context) {
  console.error('Error:', err);

  if (err instanceof AppError) {
    const response: ApiError = {
      message: err.message,
      code: err.code || 'ERROR',
      details: err.details as Record<string, unknown> | undefined,
    };
    return c.json({ error: response }, err.statusCode as 400 | 401 | 402 | 403 | 404 | 409 | 500);
  }

  // Supabase errors
  if ('code' in err && typeof (err as any).code === 'string') {
    const supabaseErr = err as any;
    const response: ApiError = {
      message: supabaseErr.message || 'Database error',
      code: supabaseErr.code,
    };
    return c.json({ error: response }, 400);
  }

  // Zod validation errors
  if (err.name === 'ZodError') {
    const response: ApiError = {
      message: 'Validation error',
      code: 'VALIDATION_ERROR',
      details: (err as any).errors,
    };
    return c.json({ error: response }, 400);
  }

  // Default error
  const response: ApiError = {
    message: process.env.NODE_ENV === 'production' 
      ? 'Internal server error' 
      : err.message,
    code: 'INTERNAL_ERROR',
  };
  return c.json({ error: response }, 500);
}

// Helper functions for common errors
export const notFound = (resource: string) => 
  new NotFoundError(resource);

export const unauthorized = (message = 'Unauthorized') =>
  new AppError(401, message, 'UNAUTHORIZED');

export const forbidden = (message = 'Forbidden') =>
  new ForbiddenError(message);

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, message, 'BAD_REQUEST', details);

export const conflict = (message: string) =>
  new ConflictError(message);

export const budgetExceeded = (limit: number, current: number) =>
  new BudgetExceededError(limit, current);
