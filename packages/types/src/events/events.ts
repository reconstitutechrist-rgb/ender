// Event types for the event-driven architecture
export type EventType =
  // Task events
  | 'task.created'
  | 'task.started'
  | 'task.completed'
  | 'task.failed'
  | 'task.cancelled'
  // Review events
  | 'review.started'
  | 'review.completed'
  | 'review.warning'
  // Phase events
  | 'phase.started'
  | 'phase.completed'
  | 'phase.failed'
  | 'plan.approved'
  | 'plan.completed'
  // Memory events
  | 'memory.added'
  | 'memory.summarized'
  | 'memory.archived'
  // Change events
  | 'change.applied'
  | 'change.rolled_back'
  // Notification events
  | 'notification.created'
  // Usage events
  | 'usage.recorded'
  | 'budget.warning'
  | 'budget.exceeded';

export interface BaseEvent {
  id: string;
  type: EventType;
  timestamp: Date;
  userId?: string;
  projectId?: string;
}

// Task events
export interface TaskCreatedEvent extends BaseEvent {
  type: 'task.created';
  payload: {
    taskId: string;
    taskType: string;
    title: string;
  };
}

export interface TaskStartedEvent extends BaseEvent {
  type: 'task.started';
  payload: {
    taskId: string;
    model: string;
  };
}

export interface TaskCompletedEvent extends BaseEvent {
  type: 'task.completed';
  payload: {
    taskId: string;
    confidenceScore?: number;
    tokensUsed: number;
    costUsd: number;
  };
}

export interface TaskFailedEvent extends BaseEvent {
  type: 'task.failed';
  payload: {
    taskId: string;
    error: string;
  };
}

// Review events
export interface ReviewCompletedEvent extends BaseEvent {
  type: 'review.completed';
  payload: {
    taskId: string;
    passed: boolean;
    score: number;
    warnings: string[];
  };
}

// Phase events
export interface PhaseCompletedEvent extends BaseEvent {
  type: 'phase.completed';
  payload: {
    planId: string;
    phaseNumber: number;
    nextPhaseNumber?: number;
  };
}

// Memory events
export interface MemoryAddedEvent extends BaseEvent {
  type: 'memory.added';
  payload: {
    memoryId: string;
    category: string;
  };
}

// Change events
export interface ChangeAppliedEvent extends BaseEvent {
  type: 'change.applied';
  payload: {
    changeId: string;
    taskId?: string;
    filePath: string;
  };
}

export interface ChangeRolledBackEvent extends BaseEvent {
  type: 'change.rolled_back';
  payload: {
    changeId: string;
    filePath: string;
  };
}

// Usage events
export interface UsageRecordedEvent extends BaseEvent {
  type: 'usage.recorded';
  payload: {
    model: string;
    tokensInput: number;
    tokensOutput: number;
    costUsd: number;
  };
}

export interface BudgetWarningEvent extends BaseEvent {
  type: 'budget.warning';
  payload: {
    currentSpendUsd: number;
    limitUsd: number;
    percentUsed: number;
  };
}

// Union type for all events
export type EnderEvent =
  | TaskCreatedEvent
  | TaskStartedEvent
  | TaskCompletedEvent
  | TaskFailedEvent
  | ReviewCompletedEvent
  | PhaseCompletedEvent
  | MemoryAddedEvent
  | ChangeAppliedEvent
  | ChangeRolledBackEvent
  | UsageRecordedEvent
  | BudgetWarningEvent;

// Event handler type
export type EventHandler<T extends EnderEvent = EnderEvent> = (event: T) => void | Promise<void>;
