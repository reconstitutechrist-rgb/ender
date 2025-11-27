import type { SupabaseClient } from '../client';
import type {
  Task,
  TaskType,
  TaskStatus,
  TaskPriority,
  TaskEstimation,
  ReviewResult,
  ModelType,
} from '@ender/types';

export interface TaskFilter {
  projectId?: string;
  userId?: string;
  assignedTo?: string;
  type?: TaskType | TaskType[];
  status?: TaskStatus | TaskStatus[];
  priority?: TaskPriority | TaskPriority[];
  planId?: string;
  limit?: number;
  offset?: number;
}

export class TaskRepository {
  constructor(private client: SupabaseClient) {}

  /**
   * Create a new task
   */
  async create(data: {
    projectId: string;
    userId: string;
    type: TaskType;
    title: string;
    description?: string;
    priority?: TaskPriority;
    assignedTo?: string;
    parentTaskId?: string;
    planId?: string;
    phaseNumber?: number;
    templateId?: string;
    input?: Record<string, unknown>;
    filesAffected?: string[];
    dependencies?: string[];
  }): Promise<Task> {
    const { data: task, error } = await this.client
      .from('tasks')
      .insert({
        project_id: data.projectId,
        user_id: data.userId,
        type: data.type,
        title: data.title,
        description: data.description,
        priority: data.priority || 3,
        assigned_to: data.assignedTo,
        parent_task_id: data.parentTaskId,
        plan_id: data.planId,
        phase_number: data.phaseNumber,
        template_id: data.templateId,
        input: data.input || {},
        files_affected: data.filesAffected || [],
        dependencies: data.dependencies || [],
        status: 'queued',
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create task: ${error.message}`);

    return this.mapTask(task);
  }

  /**
   * Get task by ID
   */
  async getById(id: string): Promise<Task | null> {
    const { data, error } = await this.client
      .from('tasks')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get task: ${error.message}`);
    }

    return this.mapTask(data);
  }

  /**
   * Get tasks with filters
   */
  async getMany(filter: TaskFilter): Promise<Task[]> {
    let query = this.client.from('tasks').select('*');

    if (filter.projectId) {
      query = query.eq('project_id', filter.projectId);
    }
    if (filter.userId) {
      query = query.eq('user_id', filter.userId);
    }
    if (filter.assignedTo) {
      query = query.eq('assigned_to', filter.assignedTo);
    }
    if (filter.planId) {
      query = query.eq('plan_id', filter.planId);
    }
    if (filter.type) {
      if (Array.isArray(filter.type)) {
        query = query.in('type', filter.type);
      } else {
        query = query.eq('type', filter.type);
      }
    }
    if (filter.status) {
      if (Array.isArray(filter.status)) {
        query = query.in('status', filter.status);
      } else {
        query = query.eq('status', filter.status);
      }
    }
    if (filter.priority) {
      if (Array.isArray(filter.priority)) {
        query = query.in('priority', filter.priority);
      } else {
        query = query.eq('priority', filter.priority);
      }
    }

    query = query.order('priority', { ascending: true });
    query = query.order('created_at', { ascending: false });

    if (filter.limit) {
      query = query.limit(filter.limit);
    }
    if (filter.offset) {
      query = query.range(filter.offset, filter.offset + (filter.limit || 50) - 1);
    }

    const { data, error } = await query;

    if (error) throw new Error(`Failed to get tasks: ${error.message}`);

    return data.map(this.mapTask);
  }

  /**
   * Update task status
   */
  async updateStatus(id: string, status: TaskStatus): Promise<Task> {
    const updates: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };

    if (status === 'running') {
      updates.started_at = new Date().toISOString();
    } else if (status === 'completed' || status === 'failed') {
      updates.completed_at = new Date().toISOString();
    }

    const { data, error } = await this.client
      .from('tasks')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw new Error(`Failed to update task status: ${error.message}`);

    return this.mapTask(data);
  }

  /**
   * Set task estimation
   */
  async setEstimation(id: string, estimation: TaskEstimation): Promise<Task> {
    const { data, error } = await this.client
      .from('tasks')
      .update({
        estimation,
        status: 'pending_approval',
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw new Error(`Failed to set task estimation: ${error.message}`);

    return this.mapTask(data);
  }

  /**
   * Set task output and review result
   */
  async setOutput(
    id: string,
    output: Task['output'],
    reviewResult?: ReviewResult,
    modelUsed?: ModelType,
    tokensInput?: number,
    tokensOutput?: number,
    costUsd?: number
  ): Promise<Task> {
    const updates: Record<string, unknown> = {
      output,
      updated_at: new Date().toISOString(),
    };

    if (reviewResult) {
      updates.review_result = reviewResult;
      updates.confidence_score = reviewResult.confidenceScore;
    }
    if (modelUsed) updates.model_used = modelUsed;
    if (tokensInput !== undefined) updates.tokens_input = tokensInput;
    if (tokensOutput !== undefined) updates.tokens_output = tokensOutput;
    if (costUsd !== undefined) updates.cost_usd = costUsd;

    const { data, error } = await this.client
      .from('tasks')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw new Error(`Failed to set task output: ${error.message}`);

    return this.mapTask(data);
  }

  /**
   * Get queued tasks for execution
   */
  async getQueuedTasks(projectId?: string, limit: number = 10): Promise<Task[]> {
    let query = this.client
      .from('tasks')
      .select('*')
      .eq('status', 'queued')
      .order('priority', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(limit);

    if (projectId) {
      query = query.eq('project_id', projectId);
    }

    const { data, error } = await query;

    if (error) throw new Error(`Failed to get queued tasks: ${error.message}`);

    return data.map(this.mapTask);
  }

  /**
   * Get tasks by dependencies (to check conflicts)
   */
  async getTasksAffectingFiles(
    projectId: string,
    files: string[],
    excludeTaskId?: string
  ): Promise<Task[]> {
    let query = this.client
      .from('tasks')
      .select('*')
      .eq('project_id', projectId)
      .in('status', ['queued', 'running', 'reviewing'])
      .overlaps('files_affected', files);

    if (excludeTaskId) {
      query = query.neq('id', excludeTaskId);
    }

    const { data, error } = await query;

    if (error) throw new Error(`Failed to get conflicting tasks: ${error.message}`);

    return data.map(this.mapTask);
  }

  /**
   * Cancel a task
   */
  async cancel(id: string): Promise<void> {
    const { error } = await this.client
      .from('tasks')
      .update({
        status: 'cancelled',
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) throw new Error(`Failed to cancel task: ${error.message}`);
  }

  /**
   * Delete a task
   */
  async delete(id: string): Promise<void> {
    const { error } = await this.client.from('tasks').delete().eq('id', id);

    if (error) throw new Error(`Failed to delete task: ${error.message}`);
  }

  private mapTask(data: any): Task {
    return {
      id: data.id,
      projectId: data.project_id,
      userId: data.user_id,
      assignedTo: data.assigned_to,
      parentTaskId: data.parent_task_id,
      planId: data.plan_id,
      phaseNumber: data.phase_number,
      type: data.type,
      priority: data.priority,
      status: data.status,
      title: data.title,
      description: data.description,
      templateId: data.template_id,
      input: data.input || {},
      output: data.output || {},
      filesAffected: data.files_affected || [],
      dependencies: data.dependencies || [],
      estimation: data.estimation,
      reviewResult: data.review_result,
      confidenceScore: data.confidence_score,
      modelUsed: data.model_used,
      tokensInput: data.tokens_input || 0,
      tokensOutput: data.tokens_output || 0,
      costUsd: data.cost_usd || 0,
      startedAt: data.started_at ? new Date(data.started_at) : undefined,
      completedAt: data.completed_at ? new Date(data.completed_at) : undefined,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }
}
