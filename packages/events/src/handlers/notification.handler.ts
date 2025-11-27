import type { EventHandler, EnderEvent, NotificationType } from '@ender/types';

interface NotificationService {
  create(data: {
    userId: string;
    projectId: string;
    taskId?: string;
    type: NotificationType;
    title: string;
    message?: string;
  }): Promise<void>;
}

/**
 * Handler that creates notifications based on events
 */
export class NotificationHandler {
  constructor(private notificationService: NotificationService) {}

  /**
   * Get event handler function
   */
  getHandler(): EventHandler {
    return async (event: EnderEvent) => {
      const notification = this.eventToNotification(event);
      if (notification) {
        await this.notificationService.create(notification);
      }
    };
  }

  private eventToNotification(event: EnderEvent): {
    userId: string;
    projectId: string;
    taskId?: string;
    type: NotificationType;
    title: string;
    message?: string;
  } | null {
    switch (event.type) {
      case 'task.completed':
        return {
          userId: event.userId!,
          projectId: event.projectId!,
          taskId: event.payload.task.id,
          type: 'task_completed',
          title: `Task completed: ${event.payload.task.title}`,
          message: event.payload.reviewResult?.summary,
        };

      case 'task.failed':
        return {
          userId: event.userId!,
          projectId: event.projectId!,
          taskId: event.payload.taskId,
          type: 'task_failed',
          title: 'Task failed',
          message: event.payload.error,
        };

      case 'review.warning':
        return {
          userId: event.userId!,
          projectId: event.projectId!,
          taskId: event.payload.taskId,
          type: 'review_warning',
          title: 'Review warning',
          message: event.payload.warning,
        };

      case 'phase.completed':
        return {
          userId: event.userId!,
          projectId: event.projectId!,
          taskId: event.payload.taskId,
          type: 'phase_completed',
          title: `Phase ${event.payload.phaseNumber} completed`,
        };

      case 'budget.warning':
        return {
          userId: event.userId!,
          projectId: event.projectId!,
          type: 'budget_warning',
          title: 'Budget warning',
          message: `You have used ${event.payload.percentUsed}% of your monthly budget`,
        };

      default:
        return null;
    }
  }
}
