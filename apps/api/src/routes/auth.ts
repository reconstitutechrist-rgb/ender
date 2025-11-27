import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getClient } from '@ender/db';
import { badRequest } from '../middleware/error-handler.js';

export const authRoutes = new Hono();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1).optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string(),
});

// Login with email/password
authRoutes.post('/login', zValidator('json', loginSchema), async (c) => {
  const { email, password } = c.req.valid('json');
  const supabase = getClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    throw badRequest(error.message);
  }

  return c.json({
    success: true,
    data: {
      user: {
        id: data.user.id,
        email: data.user.email,
      },
      session: {
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt: data.session.expires_at,
      },
    },
  });
});

// Sign up with email/password
authRoutes.post('/signup', zValidator('json', signupSchema), async (c) => {
  const { email, password, name } = c.req.valid('json');
  const supabase = getClient();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { name },
    },
  });

  if (error) {
    throw badRequest(error.message);
  }

  return c.json({
    success: true,
    data: {
      user: data.user ? {
        id: data.user.id,
        email: data.user.email,
      } : null,
      message: 'Check your email for the confirmation link',
    },
  });
});

// Refresh token
authRoutes.post('/refresh', zValidator('json', refreshSchema), async (c) => {
  const { refreshToken } = c.req.valid('json');
  const supabase = getClient();

  const { data, error } = await supabase.auth.refreshSession({
    refresh_token: refreshToken,
  });

  if (error) {
    throw badRequest(error.message);
  }

  return c.json({
    success: true,
    data: {
      session: {
        accessToken: data.session!.access_token,
        refreshToken: data.session!.refresh_token,
        expiresAt: data.session!.expires_at,
      },
    },
  });
});

// Logout
authRoutes.post('/logout', async (c) => {
  const supabase = getClient();
  await supabase.auth.signOut();

  return c.json({ success: true });
});

// OAuth providers
authRoutes.get('/oauth/:provider', async (c) => {
  const provider = c.req.param('provider') as 'github' | 'google';
  const supabase = getClient();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${process.env.APP_URL}/auth/callback`,
    },
  });

  if (error) {
    throw badRequest(error.message);
  }

  return c.json({
    success: true,
    data: { url: data.url },
  });
});
