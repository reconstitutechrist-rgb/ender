import type { SupabaseClient } from '../client';
import type { Notification, NotificationType } from '@ender/types';

export class NotificationRepository {
  constructor(private client: SupabaseClient) {}

  async create(data: {
    userId: string;
    projectId: string;
    taskId?: string;
    type: NotificationType;
    title: string;
    message?: string;
  }): Promise<Notification> {
    const { data: notification, error } = await this.client
      .from('notifications')
      .insert({
        user_id: data.userId,
        project_id: data.projectId,
        task_id: data.taskId,
        type: data.type,
        title: data.title,
        message: data.message,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create notification: ${error.message}`);

    return this.mapNotification(notification);
  }

  async getByUser(
    userId: string,
    options?: {
      unreadOnly?: boolean;
      projectId?: string;
      limit?: number;
    }
  ): Promise<Notification[]> {
    let query = this.client
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (options?.unreadOnly) {
      query = query.eq('read', false);
    }
    if (options?.projectId) {
      query = query.eq('project_id', options.projectId);
    }
    if (options?.limit) {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;

    if (error) throw new Error(`Failed to get notifications: ${error.message}`);

    return data.map(this.mapNotification);
  }

  async markAsRead(id: string): Promise<void> {
    const { error } = await this.client
      .from('notifications')
      .update({ read: true })
      .eq('id', id);

    if (error) throw new Error(`Failed to mark notification as read: ${error.message}`);
  }

  async markAllAsRead(userId: string, projectId?: string): Promise<void> {
    let query = this.client
      .from('notifications')
      .update({ read: true })
      .eq('user_id', userId)
      .eq('read', false);

    if (projectId) {
      query = query.eq('project_id', projectId);
    }

    const { error } = await query;

    if (error) throw new Error(`Failed to mark all notifications as read: ${error.message}`);
  }

  async getUnreadCount(userId: string, projectId?: string): Promise<number> {
    let query = this.client
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('read', false);

    if (projectId) {
      query = query.eq('project_id', projectId);
    }

    const { count, error } = await query;

    if (error) throw new Error(`Failed to get unread count: ${error.message}`);

    return count || 0;
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.client.from('notifications').delete().eq('id', id);

    if (error) throw new Error(`Failed to delete notification: ${error.message}`);
  }

  async deleteOld(userId: string, olderThanDays: number = 30): Promise<void> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);

    const { error } = await this.client
      .from('notifications')
      .delete()
      .eq('user_id', userId)
      .eq('read', true)
      .lt('created_at', cutoffDate.toISOString());

    if (error) throw new Error(`Failed to delete old notifications: ${error.message}`);
  }

  private mapNotification(data: any): Notification {
    return {
      id: data.id,
      userId: data.user_id,
      projectId: data.project_id,
      taskId: data.task_id,
      type: data.type,
      title: data.title,
      message: data.message,
      read: data.read,
      createdAt: new Date(data.created_at),
    };
  }
}
