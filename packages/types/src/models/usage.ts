// Usage tracking types
export interface UsageRecord {
  id: string;
  userId: string;
  projectId: string;
  taskId?: string;
  model: string;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
  createdAt: Date;
}

export interface UsageSummary {
  totalTokensInput: number;
  totalTokensOutput: number;
  totalCostUsd: number;
  byModel: Record<string, ModelUsage>;
  byProject: Record<string, ProjectUsage>;
  byDay: DailyUsage[];
}

export interface ModelUsage {
  model: string;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
  requestCount: number;
}

export interface ProjectUsage {
  projectId: string;
  projectName: string;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
  requestCount: number;
}

export interface DailyUsage {
  date: string;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
  requestCount: number;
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

export interface BudgetStatus {
  currentSpendUsd: number;
  limitUsd?: number;
  percentUsed: number;
  isWarning: boolean;
  isExceeded: boolean;
  remainingUsd?: number;
}
