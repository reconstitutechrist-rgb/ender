import type { SupabaseClient } from '../client';
import type {
  Project,
  ProjectMember,
  ProjectRole,
  ProjectInvitation,
  ProjectSettings,
} from '@ender/types';

export class ProjectRepository {
  constructor(private client: SupabaseClient) {}

  /**
   * Create a new project
   */
  async create(data: {
    name: string;
    description?: string;
    techStack?: string[];
    rootPath?: string;
    settings?: Partial<ProjectSettings>;
    createdBy: string;
  }): Promise<Project> {
    const { data: project, error } = await this.client
      .from('projects')
      .insert({
        name: data.name,
        description: data.description,
        tech_stack: data.techStack || [],
        root_path: data.rootPath,
        settings: data.settings || this.getDefaultSettings(),
        created_by: data.createdBy,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create project: ${error.message}`);

    // Add creator as owner
    await this.addMember(project.id, data.createdBy, 'owner');

    return this.mapProject(project);
  }

  /**
   * Get a project by ID
   */
  async getById(id: string): Promise<Project | null> {
    const { data, error } = await this.client
      .from('projects')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get project: ${error.message}`);
    }

    return this.mapProject(data);
  }

  /**
   * Get all projects for a user
   */
  async getByUser(userId: string): Promise<(Project & { role: ProjectRole })[]> {
    const { data, error } = await this.client
      .from('project_members')
      .select(`
        role,
        projects (*)
      `)
      .eq('user_id', userId);

    if (error) throw new Error(`Failed to get user projects: ${error.message}`);

    return data.map((row: any) => ({
      ...this.mapProject(row.projects),
      role: row.role as ProjectRole,
    }));
  }

  /**
   * Update a project
   */
  async update(
    id: string,
    data: Partial<{
      name: string;
      description: string;
      techStack: string[];
      rootPath: string;
      settings: ProjectSettings;
    }>
  ): Promise<Project> {
    const updateData: Record<string, unknown> = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.techStack !== undefined) updateData.tech_stack = data.techStack;
    if (data.rootPath !== undefined) updateData.root_path = data.rootPath;
    if (data.settings !== undefined) updateData.settings = data.settings;
    updateData.updated_at = new Date().toISOString();

    const { data: project, error } = await this.client
      .from('projects')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) throw new Error(`Failed to update project: ${error.message}`);

    return this.mapProject(project);
  }

  /**
   * Delete a project
   */
  async delete(id: string): Promise<void> {
    const { error } = await this.client.from('projects').delete().eq('id', id);

    if (error) throw new Error(`Failed to delete project: ${error.message}`);
  }

  /**
   * Add a member to a project
   */
  async addMember(
    projectId: string,
    userId: string,
    role: ProjectRole,
    invitedBy?: string
  ): Promise<ProjectMember> {
    const { data, error } = await this.client
      .from('project_members')
      .insert({
        project_id: projectId,
        user_id: userId,
        role,
        invited_by: invitedBy,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to add member: ${error.message}`);

    return {
      id: data.id,
      projectId: data.project_id,
      userId: data.user_id,
      role: data.role,
      invitedBy: data.invited_by,
      joinedAt: new Date(data.joined_at),
    };
  }

  /**
   * Get members of a project
   */
  async getMembers(projectId: string): Promise<ProjectMember[]> {
    const { data, error } = await this.client
      .from('project_members')
      .select('*')
      .eq('project_id', projectId);

    if (error) throw new Error(`Failed to get members: ${error.message}`);

    return data.map((row: any) => ({
      id: row.id,
      projectId: row.project_id,
      userId: row.user_id,
      role: row.role,
      invitedBy: row.invited_by,
      joinedAt: new Date(row.joined_at),
    }));
  }

  /**
   * Update a member's role
   */
  async updateMemberRole(
    projectId: string,
    userId: string,
    role: ProjectRole
  ): Promise<void> {
    const { error } = await this.client
      .from('project_members')
      .update({ role })
      .eq('project_id', projectId)
      .eq('user_id', userId);

    if (error) throw new Error(`Failed to update member role: ${error.message}`);
  }

  /**
   * Remove a member from a project
   */
  async removeMember(projectId: string, userId: string): Promise<void> {
    const { error } = await this.client
      .from('project_members')
      .delete()
      .eq('project_id', projectId)
      .eq('user_id', userId);

    if (error) throw new Error(`Failed to remove member: ${error.message}`);
  }

  /**
   * Get user's role in a project
   */
  async getUserRole(projectId: string, userId: string): Promise<ProjectRole | null> {
    const { data, error } = await this.client
      .from('project_members')
      .select('role')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get user role: ${error.message}`);
    }

    return data.role as ProjectRole;
  }

  /**
   * Create a project invitation
   */
  async createInvitation(data: {
    projectId: string;
    email: string;
    role: Exclude<ProjectRole, 'owner'>;
    invitedBy: string;
    expiresAt: Date;
  }): Promise<ProjectInvitation> {
    const token = this.generateInviteToken();

    const { data: invitation, error } = await this.client
      .from('project_invitations')
      .insert({
        project_id: data.projectId,
        email: data.email,
        role: data.role,
        invited_by: data.invitedBy,
        token,
        expires_at: data.expiresAt.toISOString(),
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create invitation: ${error.message}`);

    return {
      id: invitation.id,
      projectId: invitation.project_id,
      email: invitation.email,
      role: invitation.role,
      invitedBy: invitation.invited_by,
      token: invitation.token,
      expiresAt: new Date(invitation.expires_at),
      acceptedAt: invitation.accepted_at ? new Date(invitation.accepted_at) : undefined,
      createdAt: new Date(invitation.created_at),
    };
  }

  /**
   * Get invitation by token
   */
  async getInvitationByToken(token: string): Promise<ProjectInvitation | null> {
    const { data, error } = await this.client
      .from('project_invitations')
      .select('*')
      .eq('token', token)
      .is('accepted_at', null)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get invitation: ${error.message}`);
    }

    return {
      id: data.id,
      projectId: data.project_id,
      email: data.email,
      role: data.role,
      invitedBy: data.invited_by,
      token: data.token,
      expiresAt: new Date(data.expires_at),
      acceptedAt: data.accepted_at ? new Date(data.accepted_at) : undefined,
      createdAt: new Date(data.created_at),
    };
  }

  /**
   * Accept an invitation
   */
  async acceptInvitation(token: string, userId: string): Promise<void> {
    const invitation = await this.getInvitationByToken(token);
    if (!invitation) throw new Error('Invalid or expired invitation');

    if (new Date() > invitation.expiresAt) {
      throw new Error('Invitation has expired');
    }

    // Add user as member
    await this.addMember(
      invitation.projectId,
      userId,
      invitation.role,
      invitation.invitedBy
    );

    // Mark invitation as accepted
    await this.client
      .from('project_invitations')
      .update({ accepted_at: new Date().toISOString() })
      .eq('token', token);
  }

  private mapProject(data: any): Project {
    return {
      id: data.id,
      name: data.name,
      description: data.description,
      techStack: data.tech_stack || [],
      rootPath: data.root_path,
      settings: data.settings || this.getDefaultSettings(),
      createdBy: data.created_by,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  private getDefaultSettings(): ProjectSettings {
    return {
      contextBudget: {
        maxFiles: 20,
        maxTokens: 50000,
      },
      behavior: {
        verbosity: 'balanced',
        reviewStrictness: 'moderate',
        suggestionMode: 'balanced',
        codingStyle: 'mixed',
        commentLevel: 'moderate',
        testGeneration: false,
      },
      customRules: [],
    };
  }

  private generateInviteToken(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let token = '';
    for (let i = 0; i < 32; i++) {
      token += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return token;
  }
}
