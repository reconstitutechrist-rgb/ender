import type {
  Project,
  ProjectSettings,
  ProjectRole,
  ProjectMemory,
  MemoryCategory,
  Task,
  TaskType,
  TaskPriority,
  ImplementationPlan,
  Phase,
  Message,
  UsageSummary,
  BudgetSettings,
  Notification
} from '../models/index.js';

// Generic API response
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ApiError;
}

export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

// Auth
export interface LoginRequest {
  email: string;
  password: string;
}

export interface SignupRequest {
  email: string;
  password: string;
  fullName?: string;
}

export interface OAuthCallbackRequest {
  provider: 'github' | 'google';
  code: string;
}

// Projects
export interface CreateProjectRequest {
  name: string;
  description?: string;
  techStack?: string[];
  rootPath?: string;
  settings?: Partial<ProjectSettings>;
}

export interface UpdateProjectRequest {
  name?: string;
  description?: string;
  techStack?: string[];
  rootPath?: string;
  settings?: Partial<ProjectSettings>;
}

export interface InviteMemberRequest {
  email: string;
  role: Exclude<ProjectRole, 'owner'>;
}

// Memory
export interface AddMemoryRequest {
  category: MemoryCategory;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface SearchMemoryRequest {
  query?: string;
  categories?: MemoryCategory[];
  startDate?: string;
  endDate?: string;
  limit?: number;
  includeArchived?: boolean;
}

// Tasks
export interface CreateTaskRequest {
  type: TaskType;
  title: string;
  description?: string;
  priority?: TaskPriority;
  templateId?: string;
  input?: Record<string, unknown>;
  planId?: string;
  phaseNumber?: number;
}

export interface ApproveTaskRequest {
  taskId: string;
  modifications?: Record<string, unknown>;
}

// Plans
export interface CreatePlanRequest {
  title: string;
  description?: string;
  phases: Omit<Phase, 'status' | 'output'>[];
}

export interface ModifyPlanRequest {
  planId: string;
  modifications: PlanModification[];
}

export interface PlanModification {
  type: 'add_phase' | 'remove_phase' | 'modify_phase' | 'reorder_phases';
  phaseNumber?: number;
  phase?: Partial<Phase>;
  newOrder?: number[];
}

export interface ApprovePlanRequest {
  planId: string;
}

// Chat
export interface SendMessageRequest {
  content: string;
  conversationId?: string;
  attachments?: AttachmentInput[];
}

export interface AttachmentInput {
  type: 'file' | 'code';
  name: string;
  content: string;
  language?: string;
}

// Usage
export interface GetUsageRequest {
  startDate?: string;
  endDate?: string;
  projectId?: string;
  groupBy?: 'day' | 'week' | 'month';
}

export interface SetBudgetRequest {
  monthlyLimitUsd?: number;
  warningThresholdPercent?: number;
  hardLimit?: boolean;
  projectId?: string;
}

// API Keys
export interface SetApiKeyRequest {
  provider: 'anthropic';
  apiKey: string;
}

// Change History
export interface RollbackRequest {
  changeId: string;
}

export interface CompareChangesRequest {
  changeIdA: string;
  changeIdB: string;
}
