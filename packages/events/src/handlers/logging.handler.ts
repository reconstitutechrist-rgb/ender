import type { EventHandler, EnderEvent } from '@ender/types';
import { formatEvent } from '../utils';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface Logger {
  debug(message: string, data?: unknown): void;
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
}

/**
 * Handler that logs all events
 */
export class LoggingHandler {
  private eventLogLevels: Map<string, LogLevel> = new Map([
    ['task.created', 'info'],
    ['task.started', 'info'],
    ['task.progress', 'debug'],
    ['task.reviewing', 'debug'],
    ['task.completed', 'info'],
    ['task.failed', 'error'],
    ['task.cancelled', 'warn'],
    ['plan.created', 'info'],
    ['plan.approved', 'info'],
    ['plan.rejected', 'warn'],
    ['review.warning', 'warn'],
    ['budget.warning', 'warn'],
    ['budget.exceeded', 'error'],
  ]);

  constructor(private logger: Logger) {}

  getHandler(): EventHandler {
    return (event: EnderEvent) => {
      const level = this.eventLogLevels.get(event.type) ?? 'debug';
      const message = formatEvent(event);

      this.logger[level](message, {
        eventId: event.id,
        type: event.type,
        userId: event.userId,
        projectId: event.projectId,
        payload: this.sanitizePayload(event.payload),
      });
    };
  }

  private sanitizePayload(payload: unknown): unknown {
    // Remove sensitive data from logs
    if (typeof payload !== 'object' || payload === null) {
      return payload;
    }

    const sanitized = { ...payload as Record<string, unknown> };

    // Remove potentially large content
    if ('code' in sanitized) {
      sanitized.code = '[REDACTED]';
    }
    if ('content' in sanitized) {
      const content = sanitized.content as string;
      if (typeof content === 'string' && content.length > 500) {
        sanitized.content = content.substring(0, 500) + '... [TRUNCATED]';
      }
    }

    return sanitized;
  }
}
