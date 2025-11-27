import { Context, Next } from 'hono';
import { createMiddleware } from 'hono/factory';

interface RateLimitConfig {
  windowMs: number;
  max: number;
  keyGenerator?: (c: Context) => string;
  message?: string;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

// In-memory store (consider Redis for production)
const store = new Map<string, RateLimitEntry>();

/**
 * Rate limiting middleware
 */
export function rateLimiter(config: RateLimitConfig) {
  const { 
    windowMs, 
    max, 
    keyGenerator = defaultKeyGenerator,
    message = 'Too many requests, please try again later',
  } = config;

  // Cleanup expired entries periodically
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store) {
      if (entry.resetAt < now) {
        store.delete(key);
      }
    }
  }, windowMs);

  return createMiddleware(async (c: Context, next: Next) => {
    const key = keyGenerator(c);
    const now = Date.now();

    let entry = store.get(key);

    if (!entry || entry.resetAt < now) {
      entry = {
        count: 0,
        resetAt: now + windowMs,
      };
    }

    entry.count++;
    store.set(key, entry);

    // Set rate limit headers
    c.header('X-RateLimit-Limit', String(max));
    c.header('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    c.header('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      c.header('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return c.json({ error: message }, 429);
    }

    await next();
  });
}

function defaultKeyGenerator(c: Context): string {
  // Use user ID if authenticated, otherwise IP
  const user = c.get('user');
  if (user?.id) {
    return `user:${user.id}`;
  }

  const ip = c.req.header('x-forwarded-for')?.split(',')[0] || 
             c.req.header('x-real-ip') || 
             'unknown';
  return `ip:${ip}`;
}

/**
 * More restrictive rate limiter for sensitive operations
 */
export function strictRateLimiter() {
  return rateLimiter({
    windowMs: 60 * 1000, // 1 minute
    max: 10, // 10 requests per minute
    message: 'Rate limit exceeded for this operation',
  });
}

/**
 * Rate limiter for agent requests (expensive operations)
 */
export function agentRateLimiter() {
  return rateLimiter({
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 agent requests per minute
    message: 'Agent request rate limit exceeded',
  });
}
