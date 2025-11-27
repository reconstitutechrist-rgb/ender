// Conversation types
export type MessageRole = 'user' | 'assistant' | 'system';

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  metadata: MessageMetadata;
  createdAt: Date;
}

export interface MessageMetadata {
  taskId?: string;
  planId?: string;
  modelUsed?: string;
  tokensUsed?: number;
  attachments?: Attachment[];
}

export interface Attachment {
  type: 'file' | 'code' | 'diff' | 'image';
  name: string;
  content: string;
  language?: string;
  mimeType?: string;
}

export interface Conversation {
  id: string;
  projectId: string;
  userId: string;
  title?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationWithMessages extends Conversation {
  messages: Message[];
}
