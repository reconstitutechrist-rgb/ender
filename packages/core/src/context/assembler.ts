import type { Project, ProjectMemory, MemoryCategory } from '@ender/types';
import { EnderIgnore } from './ender-ignore.js';
import { DependencyGraphBuilder, type DependencyGraph } from './dependency-graph.js';
import { getFileCache, type CachedFile } from '../cache/file-cache.js';
import { getContextCache } from '../cache/context-cache.js';

export interface ContextConfig {
  maxFiles: number;
  maxTokens: number;
  maxMemoryItems: number;
  activeMemoryDays: number;
  enableCaching: boolean;
  parallelFileReads: number; // Max concurrent file reads
}

export interface AssembledContext {
  files: Array<{
    path: string;
    content: string;
    relevanceScore: number;
  }>;
  memory: ProjectMemory[];
  dependencyGraph: DependencyGraph;
  totalTokens: number;
  truncated: boolean;
  fromCache: boolean;
  cacheStats?: {
    fileHits: number;
    fileMisses: number;
    contextCached: boolean;
  };
}

export interface FileSystemAdapter {
  readFile(path: string): Promise<string>;
  listFiles(dir: string, pattern?: string): Promise<string[]>;
  exists(path: string): Promise<boolean>;
}

export interface MemoryStore {
  getActiveMemory(projectId: string, maxAgeDays: number): Promise<ProjectMemory[]>;
  search(projectId: string, query: string): Promise<ProjectMemory[]>;
}

const DEFAULT_CONFIG: ContextConfig = {
  maxFiles: 20,
  maxTokens: 50000,
  maxMemoryItems: 50,
  activeMemoryDays: 30,
  enableCaching: true,
  parallelFileReads: 10,
};

/**
 * Assembles relevant context for agent requests with caching and parallel I/O
 */
export class ContextAssembler {
  private config: ContextConfig;
  private enderIgnore: EnderIgnore;
  private dependencyBuilder: DependencyGraphBuilder;

  constructor(
    private fs: FileSystemAdapter,
    private memory: MemoryStore,
    config: Partial<ContextConfig> = {}
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.enderIgnore = new EnderIgnore();
    this.dependencyBuilder = new DependencyGraphBuilder();
  }

  /**
   * Assemble context for a task with caching support
   */
  async assemble(params: {
    project: Project;
    targetFiles?: string[];
    searchQuery?: string;
    memoryCategories?: MemoryCategory[];
  }): Promise<AssembledContext> {
    const { project, targetFiles, searchQuery, memoryCategories } = params;

    // Check context cache first
    if (this.config.enableCaching) {
      const contextCache = getContextCache();
      const cacheKey = contextCache.generateKey(project.id, targetFiles, searchQuery);
      const cachedContext = contextCache.get(cacheKey);

      if (cachedContext) {
        return {
          ...cachedContext,
          fromCache: true,
          cacheStats: {
            fileHits: cachedContext.files.length,
            fileMisses: 0,
            contextCached: true,
          },
        };
      }
    }

    // Load .enderignore if exists
    const rootPath = project.rootPath || '.';
    const ignorePath = `${rootPath}/.enderignore`;
    if (await this.fs.exists(ignorePath)) {
      const ignoreContent = await this.fs.readFile(ignorePath);
      this.enderIgnore.load(ignoreContent);
    }

    // Get relevant files with parallel loading
    const { files, cacheStats } = await this.getRelevantFilesParallel(rootPath, targetFiles);

    // Build dependency graph
    const dependencyGraph = await this.dependencyBuilder.build(files, this.fs);

    // Get memory in parallel with dependency graph
    const memoryItems = await this.getRelevantMemory(
      project.id,
      searchQuery,
      memoryCategories
    );

    // Score and sort files by relevance
    const scoredFiles = this.scoreFiles(files, targetFiles, dependencyGraph, searchQuery);

    // Apply token budget
    const { contextFiles, totalTokens, truncated } = this.applyTokenBudget(
      scoredFiles,
      memoryItems
    );

    const result: AssembledContext = {
      files: contextFiles,
      memory: memoryItems,
      dependencyGraph,
      totalTokens,
      truncated,
      fromCache: false,
      cacheStats,
    };

    // Cache the assembled context
    if (this.config.enableCaching) {
      const contextCache = getContextCache();
      const cacheKey = contextCache.generateKey(project.id, targetFiles, searchQuery);
      contextCache.set(cacheKey, result);
    }

    return result;
  }

  /**
   * Get relevant files with parallel I/O and caching
   */
  private async getRelevantFilesParallel(
    rootPath: string,
    targetFiles?: string[]
  ): Promise<{
    files: Array<{ path: string; content: string }>;
    cacheStats: { fileHits: number; fileMisses: number; contextCached: boolean };
  }> {
    const allFiles = await this.fs.listFiles(rootPath, '**/*.{ts,tsx,js,jsx,json,md}');

    // Filter out ignored files
    const filteredFiles = allFiles.filter(file => !this.enderIgnore.isIgnored(file));

    // If we have target files, prioritize them and their dependencies
    const filesToLoad = targetFiles
      ? this.prioritizeFiles(filteredFiles, targetFiles)
      : filteredFiles.slice(0, this.config.maxFiles * 2);

    // Check cache for already loaded files
    const fileCache = this.config.enableCaching ? getFileCache() : null;
    const { cached, missing } = fileCache
      ? fileCache.getMany(filesToLoad)
      : { cached: [] as CachedFile[], missing: filesToLoad };

    // Load missing files in parallel batches
    const loadedFiles = await this.loadFilesParallel(missing);

    // Cache newly loaded files
    if (fileCache && loadedFiles.length > 0) {
      fileCache.setMany(loadedFiles);
    }

    // Combine cached and newly loaded files
    const files = [
      ...cached.map(f => ({ path: f.path, content: f.content })),
      ...loadedFiles,
    ];

    return {
      files,
      cacheStats: {
        fileHits: cached.length,
        fileMisses: missing.length,
        contextCached: false,
      },
    };
  }

  /**
   * Load multiple files in parallel with concurrency limit
   */
  private async loadFilesParallel(
    filePaths: string[]
  ): Promise<Array<{ path: string; content: string }>> {
    const results: Array<{ path: string; content: string }> = [];
    const concurrency = this.config.parallelFileReads;

    // Process in batches to limit concurrency
    for (let i = 0; i < filePaths.length; i += concurrency) {
      const batch = filePaths.slice(i, i + concurrency);

      const batchResults = await Promise.allSettled(
        batch.map(async (filePath) => {
          const content = await this.fs.readFile(filePath);
          return { path: filePath, content };
        })
      );

      // Collect successful reads
      for (const result of batchResults) {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        }
        // Skip files that can't be read
      }
    }

    return results;
  }

  private prioritizeFiles(allFiles: string[], targetFiles: string[]): string[] {
    const prioritized = new Set<string>();

    // Add target files first
    for (const target of targetFiles) {
      if (allFiles.includes(target)) {
        prioritized.add(target);
      }
    }

    // Add files in same directories
    for (const target of targetFiles) {
      const dir = target.substring(0, target.lastIndexOf('/'));
      for (const file of allFiles) {
        if (file.startsWith(dir) && !prioritized.has(file)) {
          prioritized.add(file);
        }
      }
    }

    // Add remaining files up to limit
    for (const file of allFiles) {
      if (prioritized.size >= this.config.maxFiles * 2) break;
      prioritized.add(file);
    }

    return Array.from(prioritized);
  }

  private async getRelevantMemory(
    projectId: string,
    searchQuery?: string,
    categories?: MemoryCategory[]
  ): Promise<ProjectMemory[]> {
    let memoryItems: ProjectMemory[];

    if (searchQuery) {
      // Use semantic search if we have a query
      memoryItems = await this.memory.search(projectId, searchQuery);
    } else {
      // Get active memory
      memoryItems = await this.memory.getActiveMemory(
        projectId,
        this.config.activeMemoryDays
      );
    }

    // Filter by categories if specified
    if (categories && categories.length > 0) {
      memoryItems = memoryItems.filter(m => categories.includes(m.category));
    }

    return memoryItems.slice(0, this.config.maxMemoryItems);
  }

  private scoreFiles(
    files: Array<{ path: string; content: string }>,
    targetFiles?: string[],
    dependencyGraph?: DependencyGraph,
    searchQuery?: string
  ): Array<{ path: string; content: string; relevanceScore: number }> {
    return files.map(file => {
      let score = 0;

      // Boost for target files
      if (targetFiles?.includes(file.path)) {
        score += 100;
      }

      // Boost for files that import/export to target files
      if (dependencyGraph && targetFiles) {
        const deps = dependencyGraph.getDependencies(file.path);
        const dependents = dependencyGraph.getDependents(file.path);

        for (const target of targetFiles) {
          if (deps.includes(target)) score += 50;
          if (dependents.includes(target)) score += 50;
        }
      }

      // Boost for query matches
      if (searchQuery) {
        const queryLower = searchQuery.toLowerCase();
        const contentLower = file.content.toLowerCase();
        const pathLower = file.path.toLowerCase();

        if (pathLower.includes(queryLower)) score += 30;

        const matches = (contentLower.match(new RegExp(queryLower, 'g')) || []).length;
        score += Math.min(matches * 5, 25);
      }

      // Boost for important files
      if (file.path.endsWith('index.ts') || file.path.endsWith('index.tsx')) score += 10;
      if (file.path.includes('types')) score += 5;
      if (file.path.includes('utils')) score += 5;

      return { ...file, relevanceScore: score };
    }).sort((a, b) => b.relevanceScore - a.relevanceScore);
  }

  private applyTokenBudget(
    files: Array<{ path: string; content: string; relevanceScore: number }>,
    memory: ProjectMemory[]
  ): {
    contextFiles: Array<{ path: string; content: string; relevanceScore: number }>;
    totalTokens: number;
    truncated: boolean;
  } {
    // Reserve some tokens for memory
    const memoryTokens = memory.reduce(
      (sum, m) => sum + this.estimateTokens(m.content),
      0
    );
    const fileTokenBudget = this.config.maxTokens - memoryTokens;

    const contextFiles: Array<{ path: string; content: string; relevanceScore: number }> = [];
    let currentTokens = 0;
    let truncated = false;

    for (const file of files) {
      const fileTokens = this.estimateTokens(file.content);

      if (currentTokens + fileTokens <= fileTokenBudget) {
        contextFiles.push(file);
        currentTokens += fileTokens;
      } else if (contextFiles.length < this.config.maxFiles) {
        // Try to fit truncated version
        const availableTokens = fileTokenBudget - currentTokens;
        if (availableTokens > 500) {
          const truncatedContent = this.truncateContent(file.content, availableTokens);
          contextFiles.push({ ...file, content: truncatedContent });
          currentTokens += availableTokens;
          truncated = true;
        }
        break;
      } else {
        truncated = true;
        break;
      }
    }

    return {
      contextFiles,
      totalTokens: currentTokens + memoryTokens,
      truncated,
    };
  }

  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  private truncateContent(content: string, maxTokens: number): string {
    const maxChars = maxTokens * 4;
    if (content.length <= maxChars) return content;

    // Try to truncate at a reasonable point
    const truncated = content.substring(0, maxChars);
    const lastNewline = truncated.lastIndexOf('\n');

    if (lastNewline > maxChars * 0.8) {
      return truncated.substring(0, lastNewline) + '\n// ... [TRUNCATED]';
    }

    return truncated + '\n// ... [TRUNCATED]';
  }

  /**
   * Clear all caches
   */
  clearCaches(): void {
    if (this.config.enableCaching) {
      getFileCache().clear();
      getContextCache().clear();
    }
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { fileCache: any; contextCache: { size: number } } | null {
    if (!this.config.enableCaching) return null;

    return {
      fileCache: getFileCache().getStats(),
      contextCache: { size: getContextCache().size() },
    };
  }
}
