// Task types
export type TaskType =
  | 'chat_request'
  | 'implementation'
  | 'phase'
  | 'review'
  | 'suggestion'
  | 'documentation';

export type TaskPriority = 1 | 2 | 3 | 4;

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  1: 'Urgent',
  2: 'High',
  3: 'Normal',
  4: 'Background',
};

export type TaskStatus =
  | 'queued'
  | 'estimating'
  | 'pending_approval'
  | 'running'
  | 'reviewing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface TaskEstimation {
  estimatedTimeMs: number;
  estimatedTokensInput: number;
  estimatedTokensOutput: number;
  estimatedCostUsd: number;
  suggestedModel: 'claude-sonnet-4-5-20250514' | 'claude-opus-4-5-20250514';
  modelRationale: string;
  optimizationSuggestions?: string[];
}

export interface ReviewResult {
  steps: ReviewStep[];
  overallScore: number;
  passed: boolean;
  revisionCount: number;
  warnings: string[];
  securityIssues: SecurityIssue[];
  breakingChanges: BreakingChange[];
}

export interface ReviewStep {
  name: string;
  status: 'passed' | 'warning' | 'failed' | 'skipped';
  details: string;
  issues: string[];
}

export interface SecurityIssue {
  severity: 'low' | 'medium' | 'high' | 'critical';
  type: string;
  description: string;
  file?: string;
  line?: number;
}

export interface BreakingChange {
  severity: 'low' | 'medium' | 'high' | 'critical';
  type: string;
  description: string;
  affectedFiles: string[];
}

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
  output: Record<string, unknown>;

  filesAffected: string[];
  dependencies: string[];

  estimation?: TaskEstimation;
  reviewResult?: ReviewResult;
  confidenceScore?: number;

  modelUsed?: string;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;

  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface TaskConflict {
  id: string;
  taskAId: string;
  taskBId: string;
  conflictType: 'file' | 'function' | 'dependency';
  conflictDetail: string;
  resolution: 'queued' | 'user_override';
  createdAt: Date;
}

// Task templates
export interface TaskTemplate {
  id: string;
  projectId?: string;
  name: string;
  description?: string;
  prompts: TaskTemplatePrompt[];
  defaultValues: Record<string, unknown>;
  isBuiltin: boolean;
  createdBy?: string;
  createdAt: Date;
}

export interface TaskTemplatePrompt {
  name: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'file';
  required: boolean;
  options?: string[];
  placeholder?: string;
}
