import type {
  EventType,
  EnderEvent,
  EventHandler,
  EventSubscription,
} from '@ender/types/events';
import { createEventId } from './utils';

/**
 * Type-safe event emitter for Ender events
 */
export class EventEmitter {
  private listeners: Map<EventType, Set<EventHandler<any>>> = new Map();
  private globalListeners: Set<EventHandler> = new Set();

  /**
   * Subscribe to a specific event type
   */
  on<T extends EventType>(
    type: T,
    handler: EventHandler<Extract<EnderEvent, { type: T }>>
  ): EventSubscription {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(handler as EventHandler<any>);

    return {
      unsubscribe: () => {
        this.listeners.get(type)?.delete(handler as EventHandler<any>);
      },
    };
  }

  /**
   * Subscribe to all events
   */
  onAll(handler: EventHandler): EventSubscription {
    this.globalListeners.add(handler);

    return {
      unsubscribe: () => {
        this.globalListeners.delete(handler);
      },
    };
  }

  /**
   * Subscribe to an event type, auto-unsubscribe after first emission
   */
  once<T extends EventType>(
    type: T,
    handler: EventHandler<Extract<EnderEvent, { type: T }>>
  ): EventSubscription {
    const wrappedHandler: EventHandler<any> = (event) => {
      this.listeners.get(type)?.delete(wrappedHandler);
      return handler(event);
    };

    return this.on(type, wrappedHandler as any);
  }

  /**
   * Emit an event
   */
  async emit<T extends EventType>(
    type: T,
    payload: Omit<Extract<EnderEvent, { type: T }>, 'id' | 'type' | 'timestamp'>
  ): Promise<void> {
    const event = {
      id: createEventId(),
      type,
      timestamp: new Date(),
      ...payload,
    } as Extract<EnderEvent, { type: T }>;

    const typeListeners = this.listeners.get(type);
    const promises: Promise<void>[] = [];

    // Notify type-specific listeners
    if (typeListeners) {
      for (const handler of typeListeners) {
        try {
          const result = handler(event);
          if (result instanceof Promise) {
            promises.push(result);
          }
        } catch (error) {
          console.error(`Error in event handler for ${type}:`, error);
        }
      }
    }

    // Notify global listeners
    for (const handler of this.globalListeners) {
      try {
        const result = handler(event);
        if (result instanceof Promise) {
          promises.push(result);
        }
      } catch (error) {
        console.error(`Error in global event handler:`, error);
      }
    }

    // Wait for all async handlers
    if (promises.length > 0) {
      await Promise.allSettled(promises);
    }
  }

  /**
   * Remove all listeners for a specific event type
   */
  removeAllListeners(type?: EventType): void {
    if (type) {
      this.listeners.delete(type);
    } else {
      this.listeners.clear();
      this.globalListeners.clear();
    }
  }

  /**
   * Get the count of listeners for an event type
   */
  listenerCount(type: EventType): number {
    return (this.listeners.get(type)?.size ?? 0) + this.globalListeners.size;
  }
}

// Global event emitter instance
export const globalEventEmitter = new EventEmitter();
