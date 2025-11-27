import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { prettyJSON } from 'hono/pretty-json';
import { createClient } from '@ender/db';
import { globalEventEmitter } from '@ender/events';
import { authRoutes } from './routes/auth.js';
import { projectRoutes } from './routes/projects.js';
import { taskRoutes } from './routes/tasks.js';
import { planRoutes } from './routes/plans.js';
import { memoryRoutes } from './routes/memory.js';
import { conversationRoutes } from './routes/conversations.js';
import { usageRoutes } from './routes/usage.js';
import { agentRoutes } from './routes/agent.js';
import { errorHandler } from './middleware/error-handler.js';
import { authMiddleware } from './middleware/auth.js';
import { WebSocketServer } from './websocket/server.js';
import 'dotenv/config';

// Validate required environment variables
const requiredEnvVars = ['SUPABASE_URL', 'SUPABASE_ANON_KEY'];
for (const varName of requiredEnvVars) {
  if (!process.env[varName]) {
    throw new Error(`Missing required environment variable: ${varName}`);
  }
}

// Initialize Supabase client
createClient({
  supabaseUrl: process.env.SUPABASE_URL!,
  supabaseKey: process.env.SUPABASE_ANON_KEY!,
});

const app = new Hono();

// Global middleware
app.use('*', logger());
app.use('*', prettyJSON());
app.use('*', cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  credentials: true,
}));

// Error handling
app.onError(errorHandler);

// Health check
app.get('/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Public routes
app.route('/api/auth', authRoutes);

// Protected routes
const protectedApi = new Hono();
protectedApi.use('*', authMiddleware);
protectedApi.route('/projects', projectRoutes);
protectedApi.route('/tasks', taskRoutes);
protectedApi.route('/plans', planRoutes);
protectedApi.route('/memory', memoryRoutes);
protectedApi.route('/conversations', conversationRoutes);
protectedApi.route('/usage', usageRoutes);
protectedApi.route('/agent', agentRoutes);

app.route('/api', protectedApi);

// Start server
const port = parseInt(process.env.PORT || '3000', 10);

const server = serve({
  fetch: app.fetch,
  port,
}, (info) => {
  console.log(`🚀 Ender API server running on http://localhost:${info.port}`);
});

// Initialize WebSocket server
const wsServer = new WebSocketServer(server as any, globalEventEmitter);
console.log('🔌 WebSocket server initialized');

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('Shutting down...');
  wsServer.close();
  process.exit(0);
});
