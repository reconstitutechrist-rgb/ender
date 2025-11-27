import { WebSocketServer as WsServer, WebSocket } from 'ws';
import type { Server } from 'http';
import type { EventEmitter } from '@ender/events';
import type { WebSocketMessage } from '@ender/types';
import { getClient } from '@ender/db';

interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  projectId?: string;
  isAlive: boolean;
}

export class WebSocketServer {
  private wss: WsServer;
  private clients: Map<string, Set<AuthenticatedSocket>> = new Map();
  private userClients: Map<string, Set<AuthenticatedSocket>> = new Map();
  private pingInterval: NodeJS.Timeout;

  constructor(server: Server, eventEmitter: EventEmitter) {
    this.wss = new WsServer({ server, path: '/ws' });

    this.wss.on('connection', (ws: AuthenticatedSocket, req) => {
      ws.isAlive = true;

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', async (data) => {
        try {
          const message = JSON.parse(data.toString());
          await this.handleMessage(ws, message);
        } catch (error) {
          this.sendError(ws, 'Invalid message format');
        }
      });

      ws.on('close', () => {
        this.removeClient(ws);
      });

      ws.on('error', (error) => {
        console.error('WebSocket error:', error);
        this.removeClient(ws);
      });
    });

    // Heartbeat to detect dead connections
    this.pingInterval = setInterval(() => {
      this.wss.clients.forEach((ws) => {
        const authWs = ws as AuthenticatedSocket;
        if (!authWs.isAlive) {
          this.removeClient(authWs);
          return authWs.terminate();
        }
        authWs.isAlive = false;
        authWs.ping();
      });
    }, 30000);

    // Subscribe to all events for broadcasting
    eventEmitter.onAll(async (event) => {
      if (event.projectId) {
        this.broadcast(event.projectId, {
          type: event.type as any,
          payload: event.payload,
          timestamp: event.timestamp.toISOString(),
        });
      }

      if (event.userId) {
        this.sendToUser(event.userId, {
          type: event.type as any,
          payload: event.payload,
          timestamp: event.timestamp.toISOString(),
        });
      }
    });
  }

  private async handleMessage(ws: AuthenticatedSocket, message: any) {
    const { type, payload } = message;

    switch (type) {
      case 'authenticate':
        await this.handleAuthenticate(ws, payload);
        break;

      case 'subscribe':
        await this.handleSubscribe(ws, payload);
        break;

      case 'unsubscribe':
        this.handleUnsubscribe(ws, payload);
        break;

      case 'ping':
        ws.send(JSON.stringify({ type: 'pong' }));
        break;

      default:
        this.sendError(ws, `Unknown message type: ${type}`);
    }
  }

  private async handleAuthenticate(ws: AuthenticatedSocket, payload: { token: string }) {
    try {
      const supabase = getClient();
      const { data: { user }, error } = await supabase.auth.getUser(payload.token);

      if (error || !user) {
        this.sendError(ws, 'Authentication failed');
        ws.close(1008, 'Authentication failed');
        return;
      }

      ws.userId = user.id;

      // Add to user clients map
      if (!this.userClients.has(user.id)) {
        this.userClients.set(user.id, new Set());
      }
      this.userClients.get(user.id)!.add(ws);

      ws.send(JSON.stringify({
        type: 'authenticated',
        payload: { userId: user.id },
      }));
    } catch (error) {
      this.sendError(ws, 'Authentication error');
      ws.close(1008, 'Authentication error');
    }
  }

  private async handleSubscribe(ws: AuthenticatedSocket, payload: { projectId: string }) {
    if (!ws.userId) {
      this.sendError(ws, 'Not authenticated');
      return;
    }

    // Verify project access
    const supabase = getClient();
    const { data: member } = await supabase
      .from('project_members')
      .select('role')
      .eq('project_id', payload.projectId)
      .eq('user_id', ws.userId)
      .single();

    if (!member) {
      this.sendError(ws, 'Access denied to project');
      return;
    }

    // Add to project subscribers
    if (!this.clients.has(payload.projectId)) {
      this.clients.set(payload.projectId, new Set());
    }
    this.clients.get(payload.projectId)!.add(ws);
    ws.projectId = payload.projectId;

    ws.send(JSON.stringify({
      type: 'subscribed',
      payload: { projectId: payload.projectId },
    }));
  }

  private handleUnsubscribe(ws: AuthenticatedSocket, payload: { projectId: string }) {
    const projectClients = this.clients.get(payload.projectId);
    if (projectClients) {
      projectClients.delete(ws);
      if (projectClients.size === 0) {
        this.clients.delete(payload.projectId);
      }
    }
    ws.projectId = undefined;

    ws.send(JSON.stringify({
      type: 'unsubscribed',
      payload: { projectId: payload.projectId },
    }));
  }

  private removeClient(ws: AuthenticatedSocket) {
    // Remove from project subscribers
    if (ws.projectId) {
      const projectClients = this.clients.get(ws.projectId);
      if (projectClients) {
        projectClients.delete(ws);
        if (projectClients.size === 0) {
          this.clients.delete(ws.projectId);
        }
      }
    }

    // Remove from user clients
    if (ws.userId) {
      const userSockets = this.userClients.get(ws.userId);
      if (userSockets) {
        userSockets.delete(ws);
        if (userSockets.size === 0) {
          this.userClients.delete(ws.userId);
        }
      }
    }
  }

  broadcast(projectId: string, message: WebSocketMessage) {
    const projectClients = this.clients.get(projectId);
    if (!projectClients) return;

    const messageStr = JSON.stringify(message);
    projectClients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(messageStr);
      }
    });
  }

  sendToUser(userId: string, message: WebSocketMessage) {
    const userSockets = this.userClients.get(userId);
    if (!userSockets) return;

    const messageStr = JSON.stringify(message);
    userSockets.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(messageStr);
      }
    });
  }

  private sendError(ws: WebSocket, message: string) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'error', payload: { message } }));
    }
  }

  close() {
    clearInterval(this.pingInterval);
    this.wss.close();
  }
}
