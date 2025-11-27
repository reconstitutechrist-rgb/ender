import type { SupabaseClient } from '../client';
import type { UsageRecord, BudgetSettings, UsageSummary, ModelType } from '@ender/types';

export class UsageRepository {
  constructor(private client: SupabaseClient) {}

  async recordUsage(data: {
    userId: string;
    projectId: string;
    taskId?: string;
    model: ModelType;
    tokensInput: number;
    tokensOutput: number;
    costUsd: number;
  }): Promise<UsageRecord> {
    const { data: record, error } = await this.client
      .from('usage_records')
      .insert({
        user_id: data.userId,
        project_id: data.projectId,
        task_id: data.taskId,
        model: data.model,
        tokens_input: data.tokensInput,
        tokens_output: data.tokensOutput,
        cost_usd: data.costUsd,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to record usage: ${error.message}`);

    return this.mapUsageRecord(record);
  }

  async getSummary(
    userId: string,
    period: 'day' | 'week' | 'month',
    projectId?: string
  ): Promise<UsageSummary> {
    const startDate = this.getPeriodStartDate(period);

    let query = this.client
      .from('usage_records')
      .select('*')
      .eq('user_id', userId)
      .gte('created_at', startDate.toISOString());

    if (projectId) {
      query = query.eq('project_id', projectId);
    }

    const { data, error } = await query;

    if (error) throw new Error(`Failed to get usage summary: ${error.message}`);

    const byModel: Record<ModelType, { tokens: number; cost: number }> = {
      'claude-haiku-4-5-20250514': { tokens: 0, cost: 0 },
      'claude-sonnet-4-5-20250929': { tokens: 0, cost: 0 },
      'claude-opus-4-5-20251101': { tokens: 0, cost: 0 },
    };

    const byProject: Record<string, { tokens: number; cost: number }> = {};

    let totalTokens = 0;
    let totalCost = 0;

    for (const record of data) {
      const tokens = record.tokens_input + record.tokens_output;
      const cost = parseFloat(record.cost_usd);

      totalTokens += tokens;
      totalCost += cost;

      if (byModel[record.model as ModelType]) {
        byModel[record.model as ModelType].tokens += tokens;
        byModel[record.model as ModelType].cost += cost;
      }

      if (!byProject[record.project_id]) {
        byProject[record.project_id] = { tokens: 0, cost: 0 };
      }
      byProject[record.project_id].tokens += tokens;
      byProject[record.project_id].cost += cost;
    }

    return {
      period,
      totalTokens,
      totalCost,
      byModel,
      byProject,
    };
  }

  async getBudgetSettings(userId?: string, projectId?: string): Promise<BudgetSettings | null> {
    let query = this.client.from('budget_settings').select('*');

    if (userId) {
      query = query.eq('user_id', userId);
    }
    if (projectId) {
      query = query.eq('project_id', projectId);
    }

    const { data, error } = await query.single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get budget settings: ${error.message}`);
    }

    return {
      id: data.id,
      userId: data.user_id,
      projectId: data.project_id,
      monthlyLimitUsd: data.monthly_limit_usd ? parseFloat(data.monthly_limit_usd) : undefined,
      warningThresholdPercent: data.warning_threshold_percent,
      hardLimit: data.hard_limit,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  async setBudgetSettings(data: {
    userId?: string;
    projectId?: string;
    monthlyLimitUsd?: number;
    warningThresholdPercent?: number;
    hardLimit?: boolean;
  }): Promise<BudgetSettings> {
    const { data: settings, error } = await this.client
      .from('budget_settings')
      .upsert({
        user_id: data.userId,
        project_id: data.projectId,
        monthly_limit_usd: data.monthlyLimitUsd,
        warning_threshold_percent: data.warningThresholdPercent ?? 80,
        hard_limit: data.hardLimit ?? false,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to set budget settings: ${error.message}`);

    return {
      id: settings.id,
      userId: settings.user_id,
      projectId: settings.project_id,
      monthlyLimitUsd: settings.monthly_limit_usd ? parseFloat(settings.monthly_limit_usd) : undefined,
      warningThresholdPercent: settings.warning_threshold_percent,
      hardLimit: settings.hard_limit,
      createdAt: new Date(settings.created_at),
      updatedAt: new Date(settings.updated_at),
    };
  }

  async getCurrentMonthUsage(userId: string): Promise<number> {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const { data, error } = await this.client
      .from('usage_records')
      .select('cost_usd')
      .eq('user_id', userId)
      .gte('created_at', startOfMonth.toISOString());

    if (error) throw new Error(`Failed to get current month usage: ${error.message}`);

    return data.reduce((sum, r) => sum + parseFloat(r.cost_usd), 0);
  }

  private getPeriodStartDate(period: 'day' | 'week' | 'month'): Date {
    const date = new Date();
    switch (period) {
      case 'day':
        date.setHours(0, 0, 0, 0);
        break;
      case 'week':
        date.setDate(date.getDate() - date.getDay());
        date.setHours(0, 0, 0, 0);
        break;
      case 'month':
        date.setDate(1);
        date.setHours(0, 0, 0, 0);
        break;
    }
    return date;
  }

  private mapUsageRecord(data: any): UsageRecord {
    return {
      id: data.id,
      userId: data.user_id,
      projectId: data.project_id,
      taskId: data.task_id,
      model: data.model,
      tokensInput: data.tokens_input,
      tokensOutput: data.tokens_output,
      costUsd: parseFloat(data.cost_usd),
      createdAt: new Date(data.created_at),
    };
  }
}
