import type { SupabaseClient } from '../client';
import type { ChangeRecord } from '@ender/types';

export class ChangeHistoryRepository {
  constructor(private client: SupabaseClient) {}

  async create(data: {
    projectId: string;
    taskId?: string;
    filePath: string;
    diff: string;
    beforeContent?: string;
    afterContent?: string;
    appliedBy: string;
  }): Promise<ChangeRecord> {
    const { data: change, error } = await this.client
      .from('change_history')
      .insert({
        project_id: data.projectId,
        task_id: data.taskId,
        file_path: data.filePath,
        diff: data.diff,
        before_content: data.beforeContent,
        after_content: data.afterContent,
        applied_by: data.appliedBy,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create change record: ${error.message}`);

    return this.mapChange(change);
  }

  async getById(id: string): Promise<ChangeRecord | null> {
    const { data, error } = await this.client
      .from('change_history')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get change: ${error.message}`);
    }

    return this.mapChange(data);
  }

  async getByProject(
    projectId: string,
    options?: {
      filePath?: string;
      taskId?: string;
      includeRolledBack?: boolean;
      limit?: number;
    }
  ): Promise<ChangeRecord[]> {
    let query = this.client
      .from('change_history')
      .select('*')
      .eq('project_id', projectId)
      .order('applied_at', { ascending: false });

    if (options?.filePath) {
      query = query.eq('file_path', options.filePath);
    }
    if (options?.taskId) {
      query = query.eq('task_id', options.taskId);
    }
    if (!options?.includeRolledBack) {
      query = query.eq('rolled_back', false);
    }
    if (options?.limit) {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;

    if (error) throw new Error(`Failed to get changes: ${error.message}`);

    return data.map(this.mapChange);
  }

  async getByFile(projectId: string, filePath: string, limit: number = 100): Promise<ChangeRecord[]> {
    const { data, error } = await this.client
      .from('change_history')
      .select('*')
      .eq('project_id', projectId)
      .eq('file_path', filePath)
      .order('applied_at', { ascending: false })
      .limit(limit);

    if (error) throw new Error(`Failed to get file changes: ${error.message}`);

    return data.map(this.mapChange);
  }

  async rollback(id: string, rolledBackBy: string): Promise<void> {
    const { error } = await this.client
      .from('change_history')
      .update({
        rolled_back: true,
        rolled_back_at: new Date().toISOString(),
        rolled_back_by: rolledBackBy,
      })
      .eq('id', id);

    if (error) throw new Error(`Failed to rollback change: ${error.message}`);
  }

  async rollbackMany(ids: string[], rolledBackBy: string): Promise<void> {
    const { error } = await this.client
      .from('change_history')
      .update({
        rolled_back: true,
        rolled_back_at: new Date().toISOString(),
        rolled_back_by: rolledBackBy,
      })
      .in('id', ids);

    if (error) throw new Error(`Failed to rollback changes: ${error.message}`);
  }

  private mapChange(data: any): ChangeRecord {
    return {
      id: data.id,
      projectId: data.project_id,
      taskId: data.task_id,
      filePath: data.file_path,
      diff: data.diff,
      beforeContent: data.before_content,
      afterContent: data.after_content,
      appliedBy: data.applied_by,
      appliedAt: new Date(data.applied_at),
      rolledBack: data.rolled_back || false,
      rolledBackAt: data.rolled_back_at ? new Date(data.rolled_back_at) : undefined,
      rolledBackBy: data.rolled_back_by,
    };
  }
}
