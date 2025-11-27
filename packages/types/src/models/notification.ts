// Notification types
export type NotificationType =
  | 'task_completed'
  | 'task_failed'
  | 'review_warning'
  | 'approval_needed'
  | 'budget_warning'
  | 'invitation'
  | 'mention'
  | 'phase_completed';

export interface Notification {
  id: string;
  userId: string;
  projectId: string;
  taskId?: string;
  type: NotificationType;
  title: string;
  message?: string;
  read: boolean;
  createdAt: Date;
}

export interface NotificationPreferences {
  userId: string;
  emailEnabled: boolean;
  pushEnabled: boolean;
  types: Record<NotificationType, boolean>;
}
