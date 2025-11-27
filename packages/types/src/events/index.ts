import type {
  Task,
  ImplementationPlan,
  ProjectMemory,
  ChangeRecord,
  Notification,
  ReviewResult,
} from '../models';

// =====================================================
// EVENT TYPES
// =====================================================
export type EventType =
  // Task events
  | 'task.created'
  | 'task.started'
  | 'task.progress'
  | 'task.reviewing'
  | 'task.completed'
  | 'task.failed'
  | 'task.cancelled'
  // Plan events
  | 'plan.created'
  | 'plan.modified'
  | 'plan.approved'
  | 'plan.rejected'
  | 'plan.completed'
  // Phase events
  | 'phase.started'
  | 'phase.completed'
  | 'phase.failed'
  | 'phase.skipped'
  // Memory events
  | 'memory.added'
  | 'memory.updated'
  | 'memory.archived'
  | 'memory.summarized'
  // Change events
  | 'change.applied'
  | 'change.rolled_back'
  // Review events
  | 'review.started'
  | 'review.step_completed'
  | 'review.completed'
  | 'review.warning'
  // Notification events
  | 'notification.created'
  // Usage events
  | 'usage.recorded'
  | 'budget.warning'
  | 'budget.exceeded';

// =====================================================
// BASE EVENT
// =====================================================
export interface BaseEvent<T extends EventType, P = unknown> {
  id: string;
  type: T;
  timestamp: Date;
  userId?: string;
  projectId?: string;
  payload: P;
  metadata?: Record<string, unknown>;
}

// =====================================================
// TASK EVENTS
// =====================================================
export interface TaskCreatedEvent extends BaseEvent<'task.created', { task: Task }> {}

export interface TaskStartedEvent
  extends BaseEvent<'task.started', { taskId: string; estimatedDuration?: string }> {}

export interface TaskProgressEvent
  extends BaseEvent<
    'task.progress',
    {
      taskId: string;
      progress: number; // 0-100
      stage: string;
      message: string;
    }
  > {}

export interface TaskReviewingEvent
  extends BaseEvent<'task.reviewing', { taskId: string; step: string }> {}

export interface TaskCompletedEvent
  extends BaseEvent<
    'task.completed',
    {
      task: Task;
      output: Task['output'];
      reviewResult?: ReviewResult;
    }
  > {}

export interface TaskFailedEvent
  extends BaseEvent<
    'task.failed',
    {
      taskId: string;
      error: string;
      canRetry: boolean;
    }
  > {}

export interface TaskCancelledEvent
  extends BaseEvent<'task.cancelled', { taskId: string; reason?: string }> {}

// =====================================================
// PLAN EVENTS
// =====================================================
export interface PlanCreatedEvent
  extends BaseEvent<'plan.created', { plan: ImplementationPlan }> {}

export interface PlanModifiedEvent
  extends BaseEvent<
    'plan.modified',
    {
      planId: string;
      changes: {
        phasesAdded?: number[];
        phasesRemoved?: number[];
        phasesModified?: number[];
      };
    }
  > {}

export interface PlanApprovedEvent
  extends BaseEvent<
    'plan.approved',
    {
      planId: string;
      approvedBy: string;
    }
  > {}

export interface PlanRejectedEvent
  extends BaseEvent<
    'plan.rejected',
    {
      planId: string;
      rejectedBy: string;
      feedback?: string;
    }
  > {}

export interface PlanCompletedEvent
  extends BaseEvent<
    'plan.completed',
    {
      plan: ImplementationPlan;
      totalDuration: string;
      totalCost: number;
    }
  > {}

// =====================================================
// PHASE EVENTS
// =====================================================
export interface PhaseStartedEvent
  extends BaseEvent<
    'phase.started',
    {
      planId: string;
      phaseNumber: number;
      taskId: string;
    }
  > {}

export interface PhaseCompletedEvent
  extends BaseEvent<
    'phase.completed',
    {
      planId: string;
      phaseNumber: number;
      taskId: string;
      output: Task['output'];
    }
  > {}

export interface PhaseFailedEvent
  extends BaseEvent<
    'phase.failed',
    {
      planId: string;
      phaseNumber: number;
      taskId: string;
      error: string;
    }
  > {}

export interface PhaseSkippedEvent
  extends BaseEvent<
    'phase.skipped',
    {
      planId: string;
      phaseNumber: number;
      reason: string;
    }
  > {}

// =====================================================
// MEMORY EVENTS
// =====================================================
export interface MemoryAddedEvent
  extends BaseEvent<'memory.added', { memory: ProjectMemory }> {}

export interface MemoryUpdatedEvent
  extends BaseEvent<
    'memory.updated',
    {
      memoryId: string;
      changes: Partial<ProjectMemory>;
    }
  > {}

export interface MemoryArchivedEvent
  extends BaseEvent<'memory.archived', { memoryId: string }> {}

export interface MemorySummarizedEvent
  extends BaseEvent<
    'memory.summarized',
    {
      originalIds: string[];
      summaryId: string;
    }
  > {}

// =====================================================
// CHANGE EVENTS
// =====================================================
export interface ChangeAppliedEvent
  extends BaseEvent<'change.applied', { change: ChangeRecord }> {}

export interface ChangeRolledBackEvent
  extends BaseEvent<
    'change.rolled_back',
    {
      changeId: string;
      rolledBackBy: string;
    }
  > {}

// =====================================================
// REVIEW EVENTS
// =====================================================
export interface ReviewStartedEvent
  extends BaseEvent<'review.started', { taskId: string }> {}

export interface ReviewStepCompletedEvent
  extends BaseEvent<
    'review.step_completed',
    {
      taskId: string;
      step: string;
      passed: boolean;
      issues: number;
    }
  > {}

export interface ReviewCompletedEvent
  extends BaseEvent<
    'review.completed',
    {
      taskId: string;
      result: ReviewResult;
    }
  > {}

export interface ReviewWarningEvent
  extends BaseEvent<
    'review.warning',
    {
      taskId: string;
      warning: string;
      severity: 'low' | 'medium' | 'high';
    }
  > {}

// =====================================================
// NOTIFICATION EVENTS
// =====================================================
export interface NotificationCreatedEvent
  extends BaseEvent<'notification.created', { notification: Notification }> {}

// =====================================================
// USAGE EVENTS
// =====================================================
export interface UsageRecordedEvent
  extends BaseEvent<
    'usage.recorded',
    {
      taskId: string;
      model: string;
      tokensInput: number;
      tokensOutput: number;
      costUsd: number;
    }
  > {}

export interface BudgetWarningEvent
  extends BaseEvent<
    'budget.warning',
    {
      currentUsage: number;
      limit: number;
      percentUsed: number;
    }
  > {}

export interface BudgetExceededEvent
  extends BaseEvent<
    'budget.exceeded',
    {
      currentUsage: number;
      limit: number;
      hardLimit: boolean;
    }
  > {}

// =====================================================
// UNION TYPE
// =====================================================
export type EnderEvent =
  | TaskCreatedEvent
  | TaskStartedEvent
  | TaskProgressEvent
  | TaskReviewingEvent
  | TaskCompletedEvent
  | TaskFailedEvent
  | TaskCancelledEvent
  | PlanCreatedEvent
  | PlanModifiedEvent
  | PlanApprovedEvent
  | PlanRejectedEvent
  | PlanCompletedEvent
  | PhaseStartedEvent
  | PhaseCompletedEvent
  | PhaseFailedEvent
  | PhaseSkippedEvent
  | MemoryAddedEvent
  | MemoryUpdatedEvent
  | MemoryArchivedEvent
  | MemorySummarizedEvent
  | ChangeAppliedEvent
  | ChangeRolledBackEvent
  | ReviewStartedEvent
  | ReviewStepCompletedEvent
  | ReviewCompletedEvent
  | ReviewWarningEvent
  | NotificationCreatedEvent
  | UsageRecordedEvent
  | BudgetWarningEvent
  | BudgetExceededEvent;

// =====================================================
// EVENT HANDLER TYPE
// =====================================================
export type EventHandler<T extends EnderEvent = EnderEvent> = (event: T) => void | Promise<void>;

export interface EventSubscription {
  unsubscribe: () => void;
}
