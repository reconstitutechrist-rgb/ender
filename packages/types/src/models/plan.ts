// Implementation plan types
export type PlanStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface ImplementationPhase {
  number: number;
  title: string;
  description: string;
  filesAffected: string[];
  estimatedTokens: number;
  estimatedTimeMs: number;
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'skipped';
  taskId?: string;
  completedAt?: Date;
}

export interface ImplementationPlan {
  id: string;
  projectId: string;
  conversationId?: string;
  title: string;
  description?: string;
  phases: ImplementationPhase[];
  status: PlanStatus;
  currentPhase: number;
  createdBy: string;
  approvedBy?: string;
  approvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlanModification {
  type: 'add_phase' | 'remove_phase' | 'modify_phase' | 'reorder_phases';
  phaseNumber?: number;
  phase?: Partial<ImplementationPhase>;
  newOrder?: number[];
}
