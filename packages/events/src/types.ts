import type { EnderEvent } from '@ender/types/events';

export type EventHandler<T extends EnderEvent = EnderEvent> = (
  event: T
) => void | Promise<void>;

export interface EventSubscription {
  unsubscribe: () => void;
}

export interface EventFilter {
  projectId?: string;
  userId?: string;
  types?: string[];
}
