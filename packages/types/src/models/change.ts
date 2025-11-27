// Change history types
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

export interface ChangeComparison {
  filePath: string;
  beforeContent: string;
  afterContent: string;
  diff: string;
  changeId: string;
}

export interface RollbackResult {
  success: boolean;
  changeId: string;
  filePath: string;
  error?: string;
}
