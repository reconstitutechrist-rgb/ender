import { createHash } from 'crypto';
import type { AssembledContext } from '../context/assembler.js';

export interface CachedContext {
  key: string;
  context: AssembledContext;
  fileHashes: Map<string, string>;
  cachedAt: number;
}

export interface ContextCacheConfig {
  maxSize: number;
  ttlMs: number;
}

const DEFAULT_CONFIG: ContextCacheConfig = {
  maxSize: 50,
  ttlMs: 2 * 60 * 1000, // 2 minutes
};

/**
 * Cache for assembled contexts to avoid redundant context assembly
 */
export class ContextCache {
  private cache: Map<string, CachedContext> = new Map();
  private config: ContextCacheConfig;

  constructor(config: Partial<ContextCacheConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Generate cache key from project and target files
   */
  generateKey(projectId: string, targetFiles?: string[], query?: string): string {
    const parts = [
      projectId,
      targetFiles?.sort().join(',') || '',
      query || '',
    ];
    return createHash('md5').update(parts.join('|')).digest('hex');
  }

  /**
   * Get cached context if valid
   */
  get(key: string, currentFileHashes?: Map<string, string>): AssembledContext | null {
    const cached = this.cache.get(key);

    if (!cached) {
      return null;
    }

    // Check TTL
    if (Date.now() - cached.cachedAt > this.config.ttlMs) {
      this.cache.delete(key);
      return null;
    }

    // Check if any files have changed
    if (currentFileHashes) {
      for (const [path, hash] of cached.fileHashes) {
        const currentHash = currentFileHashes.get(path);
        if (currentHash && currentHash !== hash) {
          this.cache.delete(key);
          return null;
        }
      }
    }

    return cached.context;
  }

  /**
   * Store assembled context
   */
  set(key: string, context: AssembledContext): void {
    // Evict oldest if at capacity
    if (this.cache.size >= this.config.maxSize) {
      const oldest = this.cache.keys().next().value;
      if (oldest) {
        this.cache.delete(oldest);
      }
    }

    // Build file hash map
    const fileHashes = new Map<string, string>();
    for (const file of context.files) {
      const hash = createHash('md5').update(file.content).digest('hex');
      fileHashes.set(file.path, hash);
    }

    this.cache.set(key, {
      key,
      context,
      fileHashes,
      cachedAt: Date.now(),
    });
  }

  /**
   * Invalidate all contexts for a project
   */
  invalidateProject(projectId: string): number {
    let count = 0;
    for (const [key, cached] of this.cache) {
      if (key.startsWith(projectId.substring(0, 8))) {
        this.cache.delete(key);
        count++;
      }
    }
    return count;
  }

  /**
   * Clear the cache
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get cache size
   */
  size(): number {
    return this.cache.size;
  }
}

/**
 * Singleton instance
 */
let globalContextCache: ContextCache | null = null;

export function getContextCache(config?: Partial<ContextCacheConfig>): ContextCache {
  if (!globalContextCache) {
    globalContextCache = new ContextCache(config);
  }
  return globalContextCache;
}

export function resetContextCache(): void {
  globalContextCache?.clear();
  globalContextCache = null;
}
