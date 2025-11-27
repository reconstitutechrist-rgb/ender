import type { SupabaseClient } from '../client';
import type { Conversation, Message, MessageRole } from '@ender/types';

export class ConversationRepository {
  constructor(private client: SupabaseClient) {}

  async create(data: {
    projectId: string;
    userId: string;
    title?: string;
  }): Promise<Conversation> {
    const { data: conversation, error } = await this.client
      .from('conversations')
      .insert({
        project_id: data.projectId,
        user_id: data.userId,
        title: data.title,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create conversation: ${error.message}`);

    return this.mapConversation(conversation);
  }

  async getById(id: string): Promise<Conversation | null> {
    const { data, error } = await this.client
      .from('conversations')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get conversation: ${error.message}`);
    }

    return this.mapConversation(data);
  }

  async getByProject(projectId: string, limit: number = 50): Promise<Conversation[]> {
    const { data, error } = await this.client
      .from('conversations')
      .select('*')
      .eq('project_id', projectId)
      .order('updated_at', { ascending: false })
      .limit(limit);

    if (error) throw new Error(`Failed to get conversations: ${error.message}`);

    return data.map(this.mapConversation);
  }

  async addMessage(data: {
    conversationId: string;
    role: MessageRole;
    content: string;
    metadata?: Record<string, unknown>;
  }): Promise<Message> {
    const { data: message, error } = await this.client
      .from('messages')
      .insert({
        conversation_id: data.conversationId,
        role: data.role,
        content: data.content,
        metadata: data.metadata || {},
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to add message: ${error.message}`);

    // Update conversation timestamp
    await this.client
      .from('conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', data.conversationId);

    return this.mapMessage(message);
  }

  async getMessages(conversationId: string, limit: number = 100): Promise<Message[]> {
    const { data, error } = await this.client
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error) throw new Error(`Failed to get messages: ${error.message}`);

    return data.map(this.mapMessage);
  }

  async updateTitle(id: string, title: string): Promise<void> {
    const { error } = await this.client
      .from('conversations')
      .update({ title, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw new Error(`Failed to update conversation title: ${error.message}`);
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.client.from('conversations').delete().eq('id', id);

    if (error) throw new Error(`Failed to delete conversation: ${error.message}`);
  }

  private mapConversation(data: any): Conversation {
    return {
      id: data.id,
      projectId: data.project_id,
      userId: data.user_id,
      title: data.title,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  private mapMessage(data: any): Message {
    return {
      id: data.id,
      conversationId: data.conversation_id,
      role: data.role,
      content: data.content,
      metadata: data.metadata || {},
      createdAt: new Date(data.created_at),
    };
  }
}
