import type { SupabaseClient } from '../client';
import type { ImplementationPlan, Phase, PlanStatus } from '@ender/types';

export class PlanRepository {
  constructor(private client: SupabaseClient) {}

  async create(data: {
    projectId: string;
    title: string;
    description?: string;
    phases: Omit<Phase, 'status'>[];
    conversationId?: string;
    createdBy: string;
  }): Promise<ImplementationPlan> {
    const phasesWithStatus = data.phases.map((p, i) => ({
      ...p,
      number: i + 1,
      status: 'pending' as const,
    }));

    const { data: plan, error } = await this.client
      .from('implementation_plans')
      .insert({
        project_id: data.projectId,
        title: data.title,
        description: data.description,
        phases: phasesWithStatus,
        conversation_id: data.conversationId,
        created_by: data.createdBy,
        status: 'draft',
        current_phase: 0,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create plan: ${error.message}`);

    return this.mapPlan(plan);
  }

  async getById(id: string): Promise<ImplementationPlan | null> {
    const { data, error } = await this.client
      .from('implementation_plans')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get plan: ${error.message}`);
    }

    return this.mapPlan(data);
  }

  async getByProject(projectId: string): Promise<ImplementationPlan[]> {
    const { data, error } = await this.client
      .from('implementation_plans')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(`Failed to get plans: ${error.message}`);

    return data.map(this.mapPlan);
  }

  async updateStatus(id: string, status: PlanStatus, approvedBy?: string): Promise<ImplementationPlan> {
    const updates: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };

    if (status === 'approved' && approvedBy) {
      updates.approved_by = approvedBy;
      updates.approved_at = new Date().toISOString();
    }

    const { data, error } = await this.client
      .from('implementation_plans')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw new Error(`Failed to update plan status: ${error.message}`);

    return this.mapPlan(data);
  }

  async updatePhases(id: string, phases: Phase[]): Promise<ImplementationPlan> {
    const { data, error } = await this.client
      .from('implementation_plans')
      .update({
        phases,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw new Error(`Failed to update phases: ${error.message}`);

    return this.mapPlan(data);
  }

  async updateCurrentPhase(id: string, phaseNumber: number): Promise<void> {
    const { error } = await this.client
      .from('implementation_plans')
      .update({
        current_phase: phaseNumber,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) throw new Error(`Failed to update current phase: ${error.message}`);
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.client.from('implementation_plans').delete().eq('id', id);

    if (error) throw new Error(`Failed to delete plan: ${error.message}`);
  }

  private mapPlan(data: any): ImplementationPlan {
    return {
      id: data.id,
      projectId: data.project_id,
      conversationId: data.conversation_id,
      title: data.title,
      description: data.description,
      phases: data.phases || [],
      status: data.status,
      currentPhase: data.current_phase,
      createdBy: data.created_by,
      approvedBy: data.approved_by,
      approvedAt: data.approved_at ? new Date(data.approved_at) : undefined,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }
}
