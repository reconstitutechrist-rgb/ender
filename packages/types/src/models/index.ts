// =====================================================
// USER & AUTH
// =====================================================
export interface User {
  id: string;
  email: string;
  name?: string;
  avatarUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

// =====================================================
// PROJECTS
// =====================================================
export interface Project {
  id: string;
  name: string;
  description?: string;
  techStack: TechStack[];
  rootPath?: string;
  settings: ProjectSettings;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export type TechStack = 'javascript' | 'typescript' | 'node' | 'react' | 'cpp' | 'python';

export interface ProjectSettings {
  contextBudget: {
    maxFiles: number;
    maxTokens: number;
  };
  behavior: AgentBehaviorSettings;
  customRules: string[];
}

export interface AgentBehaviorSettings {
  verbosity: 'concise' | 'balanced' | 'detailed';
  reviewStrictness: 'lenient' | 'moderate' | 'strict';
  suggestionMode: 'on-demand' | 'balanced' | 'proactive';
  codingStyle: 'functional' | 'mixed' | 'oop';
  commentLevel: 'minimal' | 'moderate' | 'verbose';
  testGeneration: boolean;
}

// =====================================================
// TEAM
// =====================================================
export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectRole;
  invitedBy?: string;
  joinedAt: Date;
}

export type ProjectRole = 'owner' | 'admin' | 'editor' | 'viewer';

export interface ProjectInvitation {
  id: string;
  projectId: string;
  email: string;
  role: Exclude<ProjectRole, 'owner'>;
  invitedBy: string;
  token: string;
  expiresAt: Date;
  acceptedAt?: Date;
  createdAt: Date;
}

// =====================================================
// MEMORY
// =====================================================
export interface ProjectMemory {
  id: string;
  projectId: string;
  category: MemoryCategory;
  content: string;
  metadata: Record<string, unknown>;
  isSummarized: boolean;
  summaryOf?: string[];
  createdBy?: string;
  createdAt: Date;
  archivedAt?: Date;
}

export type MemoryCategory =
  | 'architecture'
  | 'conventions'
  | 'dependencies'
  | 'known_issues'
  | 'business_logic'
  | 'decisions'
  | 'updates';

// =====================================================
// CONVERSATIONS
// =====================================================
export interface Conversation {
  id: string;
  projectId: string;
  userId: string;
  title?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  metadata: MessageMetadata;
  createdAt: Date;
}

export type MessageRole = 'user' | 'assistant' | 'system';

export interface MessageMetadata {
  taskId?: string;
  model?: string;
  tokensUsed?: number;
}

// =====================================================
// IMPLEMENTATION PLANS
// =====================================================
export interface ImplementationPlan {
  id: string;
  projectId: string;
  conversationId?: string;
  title: string;
  description?: string;
  phases: Phase[];
  status: PlanStatus;
  currentPhase: number;
  createdBy: string;
  approvedBy?: string;
  approvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface Phase {
  number: number;
  title: string;
  description: string;
  filesAffected: string[];
  estimatedTokens: number;
  estimatedTime: string;
  status: PhaseStatus;
  output?: PhaseOutput;
}

export type PlanStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type PhaseStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'skipped';

export interface PhaseOutput {
  code: string;
  reviewResult: ReviewResult;
  appliedAt?: Date;
}

// =====================================================
// TASKS
// =====================================================
export interface Task {
  id: string;
  projectId: string;
  userId: string;
  assignedTo?: string;
  parentTaskId?: string;
  planId?: string;
  phaseNumber?: number;

  type: TaskType;
  priority: TaskPriority;
  status: TaskStatus;

  title: string;
  description?: string;
  templateId?: string;
  input: Record<string, unknown>;
  output: TaskOutput;

  filesAffected: string[];
  dependencies: string[];

  estimation?: TaskEstimation;
  reviewResult?: ReviewResult;
  confidenceScore?: number;

  modelUsed?: ModelType;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;

  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type TaskType =
  | 'chat_request'
  | 'implementation'
  | 'phase'
  | 'review'
  | 'suggestion'
  | 'documentation';

export type TaskPriority = 1 | 2 | 3 | 4; // 1=urgent, 4=background

export type TaskStatus =
  | 'queued'
  | 'estimating'
  | 'pending_approval'
  | 'running'
  | 'reviewing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface TaskOutput {
  response?: string;
  code?: string;
  files?: GeneratedFile[];
  error?: string;
}

export interface GeneratedFile {
  path: string;
  content: string;
  operation: 'create' | 'update' | 'delete';
}

export interface TaskEstimation {
  estimatedTime: string;
  estimatedTokens: number;
  estimatedCost: number;
  recommendedModel: ModelType;
  rationale: string;
  canOptimize: boolean;
  optimizationSuggestion?: string;
}

export type ModelType =
  | 'claude-haiku-4-5-20250514'
  | 'claude-sonnet-4-5-20250929'
  | 'claude-opus-4-5-20251101';

// =====================================================
// TASK TEMPLATES
// =====================================================
export interface TaskTemplate {
  id: string;
  projectId?: string;
  name: string;
  description?: string;
  prompts: TemplatePrompt[];
  defaultValues: Record<string, unknown>;
  isBuiltin: boolean;
  createdBy?: string;
  createdAt: Date;
}

export interface TemplatePrompt {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'multiselect' | 'file';
  required: boolean;
  options?: string[];
  placeholder?: string;
}

// =====================================================
// REVIEW
// =====================================================
export interface ReviewResult {
  passed: boolean;
  confidenceScore: number;
  steps: ReviewStepResult[];
  summary: string;
  warnings: ReviewWarning[];
  revisionCount: number;
}

export interface ReviewStepResult {
  step: ReviewStep;
  passed: boolean;
  issues: ReviewIssue[];
  duration: number;
}

export type ReviewStep =
  | 'syntax_validation'
  | 'best_practices'
  | 'security_scan'
  | 'test_awareness'
  | 'plan_compliance'
  | 'breaking_changes';

export interface ReviewIssue {
  severity: 'error' | 'warning' | 'info';
  message: string;
  file?: string;
  line?: number;
  code?: string;
  suggestion?: string;
}

export interface ReviewWarning {
  type: string;
  message: string;
  acknowledged: boolean;
}

// =====================================================
// CHANGE HISTORY
// =====================================================
export interface ChangeRecord {
  id: string;
  projectId: string;
  taskId?: string;
  filePath: string;
  diff: string;
  beforeContent?: string;
  afterContent?: string;
  appliedBy: string;
  appliedAt: Date;
  rolledBack: boolean;
  rolledBackAt?: Date;
  rolledBackBy?: string;
}

// =====================================================
// NOTIFICATIONS
// =====================================================
export interface Notification {
  id: string;
  userId: string;
  projectId: string;
  taskId?: string;
  type: NotificationType;
  title: string;
  message?: string;
  read: boolean;
  createdAt: Date;
}

export type NotificationType =
  | 'task_completed'
  | 'task_failed'
  | 'review_warning'
  | 'approval_needed'
  | 'budget_warning'
  | 'invitation'
  | 'mention'
  | 'phase_completed';

// =====================================================
// USAGE & BILLING
// =====================================================
export interface UsageRecord {
  id: string;
  userId: string;
  projectId: string;
  taskId?: string;
  model: ModelType;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
  createdAt: Date;
}

export interface BudgetSettings {
  id: string;
  userId?: string;
  projectId?: string;
  monthlyLimitUsd?: number;
  warningThresholdPercent: number;
  hardLimit: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UsageSummary {
  period: 'day' | 'week' | 'month';
  totalTokens: number;
  totalCost: number;
  byModel: Record<ModelType, { tokens: number; cost: number }>;
  byProject: Record<string, { tokens: number; cost: number }>;
}

// =====================================================
// API KEYS
// =====================================================
export interface UserApiKey {
  id: string;
  userId: string;
  provider: 'anthropic';
  keyHint: string;
  createdAt: Date;
  updatedAt: Date;
}

// =====================================================
// INDEXED DOCS
// =====================================================
export interface IndexedDoc {
  id: string;
  source: string;
  title: string;
  content: string;
  url?: string;
  chunkIndex: number;
  updatedAt: Date;
}
