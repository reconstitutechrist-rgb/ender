// Memory types
export type MemoryCategory =
  | 'architecture'
  | 'conventions'
  | 'dependencies'
  | 'known_issues'
  | 'business_logic'
  | 'decisions'
  | 'updates';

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

export interface MemoryEmbedding {
  id: string;
  memoryId: string;
  embedding: number[];
  createdAt: Date;
}

export interface MemorySearchResult {
  memory: ProjectMemory;
  similarity: number;
}

export interface MemoryFilter {
  categories?: MemoryCategory[];
  query?: string;
  startDate?: Date;
  endDate?: Date;
  includeSummarized?: boolean;
  includeArchived?: boolean;
  limit?: number;
}

export const MEMORY_CATEGORY_DESCRIPTIONS: Record<MemoryCategory, string> = {
  architecture: 'Structural decisions, patterns chosen, system design',
  conventions: 'Coding standards, naming conventions, style guidelines',
  dependencies: 'Why packages were chosen, version decisions, alternatives considered',
  known_issues: 'Documented bugs, limitations, workarounds',
  business_logic: 'Domain rules, requirements, business constraints',
  decisions: 'General decisions with rationale',
  updates: 'Changes, modifications, pivots',
};
