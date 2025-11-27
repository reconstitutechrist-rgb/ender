// Project types
export interface Project {
  id: string;
  name: string;
  description?: string;
  techStack: string[];
  rootPath?: string;
  settings: ProjectSettings;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectSettings {
  contextBudget: {
    maxFiles: number;
    maxTokens: number;
  };
  behavior: ProjectBehavior;
  customRules: string[];
}

export interface ProjectBehavior {
  verbosity: 'concise' | 'balanced' | 'detailed';
  reviewStrictness: 'lenient' | 'moderate' | 'strict';
  suggestionMode: 'on-demand' | 'balanced' | 'proactive';
  codingStyle: 'functional' | 'mixed' | 'oop';
  commentLevel: 'minimal' | 'moderate' | 'verbose';
  testGeneration: boolean;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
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

// Project member types
export type ProjectRole = 'owner' | 'admin' | 'editor' | 'viewer';

export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectRole;
  invitedBy?: string;
  joinedAt: Date;
}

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

// Permission helpers
export const ROLE_PERMISSIONS: Record<ProjectRole, string[]> = {
  owner: [
    'view', 'chat', 'create_tasks', 'approve_changes', 'add_memory',
    'rollback', 'manage_settings', 'invite_members', 'remove_members',
    'delete_project', 'transfer_ownership'
  ],
  admin: [
    'view', 'chat', 'create_tasks', 'approve_changes', 'add_memory',
    'rollback', 'manage_settings', 'invite_members', 'remove_members'
  ],
  editor: [
    'view', 'chat', 'create_tasks', 'approve_changes', 'add_memory', 'rollback'
  ],
  viewer: ['view'],
};

export function hasPermission(role: ProjectRole, permission: string): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
