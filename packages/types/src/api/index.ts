import type {
  Project,
  ProjectSettings,
  ProjectRole,
  Task,
  TaskType,
  TaskPriority,
  ImplementationPlan,
  Phase,
  ProjectMemory,
  MemoryCategory,
  Conversation,
  Message,
  TaskTemplate,
  UsageSummary,
  Notification,
  ChangeRecord,
  ModelType,
} from '../models';

// =====================================================
// COMMON
// =====================================================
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

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

// =====================================================
// AUTH
// =====================================================
export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    name?: string;
  };
}

export interface RegisterRequest {
  email: string;
  password: string;
  name?: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

// =====================================================
// PROJECTS
// =====================================================
export interface CreateProjectRequest {
  name: string;
  description?: string;
  techStack: string[];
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

export interface ProjectWithRole extends Project {
  role: ProjectRole;
  memberCount: number;
}

// =====================================================
// TEAM
// =====================================================
export interface InviteMemberRequest {
  email: string;
  role: Exclude<ProjectRole, 'owner'>;
}

export interface UpdateMemberRoleRequest {
  role: Exclude<ProjectRole, 'owner'>;
}

// =====================================================
// MEMORY
// =====================================================
export interface CreateMemoryRequest {
  category: MemoryCategory;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface SearchMemoryRequest {
  query?: string;
  category?: MemoryCategory;
  dateFrom?: string;
  dateTo?: string;
  includeArchived?: boolean;
}

// =====================================================
// CONVERSATIONS
// =====================================================
export interface CreateConversationRequest {
  projectId: string;
  title?: string;
}

export interface SendMessageRequest {
  content: string;
  attachments?: FileAttachment[];
}

export interface FileAttachment {
  name: string;
  path: string;
  content?: string;
}

export interface ChatResponse {
  message: Message;
  task?: Task;
}

// =====================================================
// TASKS
// =====================================================
export interface CreateTaskRequest {
  projectId: string;
  type: TaskType;
  title: string;
  description?: string;
  templateId?: string;
  input?: Record<string, unknown>;
  priority?: TaskPriority;
  assignedTo?: string;
}

export interface TaskFilterParams extends PaginationParams {
  projectId?: string;
  type?: TaskType | TaskType[];
  status?: string | string[];
  priority?: TaskPriority | TaskPriority[];
  assignedTo?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface ApproveTaskRequest {
  approved: boolean;
  feedback?: string;
  modifications?: string;
}

export interface TaskWithEstimation extends Task {
  canStart: boolean;
  blockedBy?: string[];
}

// =====================================================
// IMPLEMENTATION PLANS
// =====================================================
export interface CreatePlanRequest {
  projectId: string;
  conversationId?: string;
  title: string;
  description?: string;
  request: string; // The original user request
}

export interface PlanResponse {
  plan: ImplementationPlan;
  estimatedTotalCost: number;
  estimatedTotalTime: string;
}

export interface ModifyPlanRequest {
  phases?: Partial<Phase>[];
  addPhases?: Omit<Phase, 'number' | 'status'>[];
  removePhaseNumbers?: number[];
  reorderPhases?: number[];
}

export interface ApprovePlanRequest {
  approved: boolean;
  feedback?: string;
}

export interface ApprovePhaseRequest {
  approved: boolean;
  feedback?: string;
  modifications?: string;
}

// =====================================================
// CHANGE HISTORY
// =====================================================
export interface ChangeHistoryFilterParams extends PaginationParams {
  projectId: string;
  filePath?: string;
  taskId?: string;
  dateFrom?: string;
  dateTo?: string;
  includeRolledBack?: boolean;
}

export interface RollbackRequest {
  changeIds: string[];
}

export interface CompareVersionsRequest {
  changeIdA: string;
  changeIdB: string;
}

export interface DiffResponse {
  filePath: string;
  diff: string;
  beforeContent: string;
  afterContent: string;
}

// =====================================================
// USAGE
// =====================================================
export interface UsageFilterParams {
  period: 'day' | 'week' | 'month';
  projectId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface SetBudgetRequest {
  monthlyLimitUsd?: number;
  warningThresholdPercent?: number;
  hardLimit?: boolean;
}

// =====================================================
// API KEYS
// =====================================================
export interface SaveApiKeyRequest {
  provider: 'anthropic';
  apiKey: string;
}

// =====================================================
// AGENT
// =====================================================
export interface AgentChatRequest {
  projectId: string;
  conversationId?: string;
  message: string;
  fileContext?: FileContext[];
  preferredModel?: ModelType;
}

export interface FileContext {
  path: string;
  content: string;
  language?: string;
}

export interface AgentResponse {
  message: string;
  taskCreated?: Task;
  planProposed?: ImplementationPlan;
  codeGenerated?: GeneratedCodeResponse;
  memoryAdded?: ProjectMemory[];
  suggestedActions?: SuggestedAction[];
}

export interface GeneratedCodeResponse {
  files: {
    path: string;
    content: string;
    diff?: string;
    operation: 'create' | 'update' | 'delete';
  }[];
  reviewResult: {
    passed: boolean;
    confidenceScore: number;
    summary: string;
    warnings: string[];
  };
  explanation: string;
}

export interface SuggestedAction {
  type: 'create_task' | 'add_memory' | 'create_plan' | 'search_docs';
  title: string;
  description: string;
  payload: Record<string, unknown>;
}

// =====================================================
// WEBSOCKET
// =====================================================
export interface WebSocketMessage<T = unknown> {
  type: WebSocketMessageType;
  payload: T;
  timestamp: string;
}

export type WebSocketMessageType =
  | 'task.created'
  | 'task.started'
  | 'task.progress'
  | 'task.reviewing'
  | 'task.completed'
  | 'task.failed'
  | 'phase.started'
  | 'phase.completed'
  | 'plan.approved'
  | 'notification'
  | 'error';

export interface TaskProgressPayload {
  taskId: string;
  progress: number;
  message: string;
  stage?: string;
}

export interface TaskCompletedPayload {
  task: Task;
  output: {
    message?: string;
    files?: GeneratedCodeResponse['files'];
  };
}

export interface NotificationPayload {
  notification: Notification;
}
