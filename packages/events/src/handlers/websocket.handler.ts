import type { EventHandler, EnderEvent, WebSocketMessage, WebSocketMessageType } from '@ender/types';

interface WebSocketBroadcaster {
  broadcast(projectId: string, message: WebSocketMessage): void;
  sendToUser(userId: string, message: WebSocketMessage): void;
}

/**
 * Handler that broadcasts events via WebSocket
 */
export class WebSocketHandler {
  private eventToMessageType: Map<string, WebSocketMessageType> = new Map([
    ['task.created', 'task.created'],
    ['task.started', 'task.started'],
    ['task.progress', 'task.progress'],
    ['task.reviewing', 'task.reviewing'],
    ['task.completed', 'task.completed'],
    ['task.failed', 'task.failed'],
    ['phase.started', 'phase.started'],
    ['phase.completed', 'phase.completed'],
    ['plan.approved', 'plan.approved'],
  ]);

  constructor(private broadcaster: WebSocketBroadcaster) {}

  getHandler(): EventHandler {
    return async (event: EnderEvent) => {
      const messageType = this.eventToMessageType.get(event.type);
      if (!messageType || !event.projectId) return;

      const message: WebSocketMessage = {
        type: messageType,
        payload: this.buildPayload(event),
        timestamp: event.timestamp.toISOString(),
      };

      this.broadcaster.broadcast(event.projectId, message);
    };
  }

  private buildPayload(event: EnderEvent): unknown {
    switch (event.type) {
      case 'task.created':
        return { task: event.payload.task };

      case 'task.started':
        return {
          taskId: event.payload.taskId,
          estimatedDuration: event.payload.estimatedDuration,
        };

      case 'task.progress':
        return {
          taskId: event.payload.taskId,
          progress: event.payload.progress,
          message: event.payload.message,
          stage: event.payload.stage,
        };

      case 'task.reviewing':
        return {
          taskId: event.payload.taskId,
          step: event.payload.step,
        };

      case 'task.completed':
        return {
          task: event.payload.task,
          output: event.payload.output,
        };

      case 'task.failed':
        return {
          taskId: event.payload.taskId,
          error: event.payload.error,
          canRetry: event.payload.canRetry,
        };

      case 'phase.started':
      case 'phase.completed':
        return {
          planId: event.payload.planId,
          phaseNumber: event.payload.phaseNumber,
          taskId: event.payload.taskId,
        };

      case 'plan.approved':
        return {
          planId: event.payload.planId,
          approvedBy: event.payload.approvedBy,
        };

      default:
        return event.payload;
    }
  }
}
