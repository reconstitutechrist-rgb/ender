import { createHash } from 'crypto';

export interface CachedFile {
  path: string;
  content: string;
  hash: string;
  tokens: number;
  cachedAt: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
  size: number;
  memoryUsage: number;
}

export interface FileCacheConfig {
  maxSize: number;          // Max number of files to cache
  maxMemoryMB: number;      // Max memory usage in MB
  ttlMs: number;            // Time-to-live in milliseconds
  enableCompression: boolean;
}

const DEFAULT_CONFIG: FileCacheConfig = {
  maxSize: 500,
  maxMemoryMB: 100,
  ttlMs: 5 * 60 * 1000, // 5 minutes
  enableCompression: false,
};

/**
 * LRU cache for file contents with hash-based invalidation
 */
export class FileCache {
  private cache: Map<string, CachedFile> = new Map();
  private accessOrder: string[] = [];
  private config: FileCacheConfig;
  private stats: CacheStats = { hits: 0, misses: 0, size: 0, memoryUsage: 0 };

  constructor(config: Partial<FileCacheConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Get a file from cache if valid
   */
  get(path: string, currentHash?: string): CachedFile | null {
    const cached = this.cache.get(path);

    if (!cached) {
      this.stats.misses++;
      return null;
    }

    // Check TTL
    if (Date.now() - cached.cachedAt > this.config.ttlMs) {
      this.delete(path);
      this.stats.misses++;
      return null;
    }

    // Check hash if provided (content changed)
    if (currentHash && cached.hash !== currentHash) {
      this.delete(path);
      this.stats.misses++;
      return null;
    }

    // Update access order for LRU
    this.updateAccessOrder(path);
    this.stats.hits++;

    return cached;
  }

  /**
   * Store a file in cache
   */
  set(path: string, content: string, tokens?: number): CachedFile {
    // Evict if necessary
    this.evictIfNeeded(content.length);

    const hash = this.computeHash(content);
    const cached: CachedFile = {
      path,
      content,
      hash,
      tokens: tokens ?? this.estimateTokens(content),
      cachedAt: Date.now(),
    };

    this.cache.set(path, cached);
    this.updateAccessOrder(path);
    this.updateMemoryStats();

    return cached;
  }

  /**
   * Check if a file's content has changed
   */
  hasChanged(path: string, newContent: string): boolean {
    const cached = this.cache.get(path);
    if (!cached) return true;

    return cached.hash !== this.computeHash(newContent);
  }

  /**
   * Get multiple files, returning cached where available
   */
  getMany(paths: string[]): { cached: CachedFile[]; missing: string[] } {
    const cached: CachedFile[] = [];
    const missing: string[] = [];

    for (const path of paths) {
      const file = this.get(path);
      if (file) {
        cached.push(file);
      } else {
        missing.push(path);
      }
    }

    return { cached, missing };
  }

  /**
   * Bulk set files
   */
  setMany(files: Array<{ path: string; content: string }>): CachedFile[] {
    return files.map(f => this.set(f.path, f.content));
  }

  /**
   * Delete a file from cache
   */
  delete(path: string): boolean {
    const existed = this.cache.delete(path);
    if (existed) {
      this.accessOrder = this.accessOrder.filter(p => p !== path);
      this.updateMemoryStats();
    }
    return existed;
  }

  /**
   * Invalidate files matching a pattern
   */
  invalidatePattern(pattern: RegExp): number {
    let count = 0;
    for (const path of this.cache.keys()) {
      if (pattern.test(path)) {
        this.delete(path);
        count++;
      }
    }
    return count;
  }

  /**
   * Clear the entire cache
   */
  clear(): void {
    this.cache.clear();
    this.accessOrder = [];
    this.stats = { hits: 0, misses: 0, size: 0, memoryUsage: 0 };
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    return { ...this.stats };
  }

  /**
   * Get hit rate percentage
   */
  getHitRate(): number {
    const total = this.stats.hits + this.stats.misses;
    return total > 0 ? (this.stats.hits / total) * 100 : 0;
  }

  private computeHash(content: string): string {
    return createHash('md5').update(content).digest('hex');
  }

  private estimateTokens(content: string): number {
    // Rough approximation: ~4 characters per token
    return Math.ceil(content.length / 4);
  }

  private updateAccessOrder(path: string): void {
    this.accessOrder = this.accessOrder.filter(p => p !== path);
    this.accessOrder.push(path);
  }

  private evictIfNeeded(newContentLength: number): void {
    const newMemoryMB = (this.stats.memoryUsage + newContentLength) / (1024 * 1024);

    // Evict LRU entries until we have space
    while (
      (this.cache.size >= this.config.maxSize || newMemoryMB > this.config.maxMemoryMB) &&
      this.accessOrder.length > 0
    ) {
      const oldest = this.accessOrder.shift();
      if (oldest) {
        this.cache.delete(oldest);
      }
    }
  }

  private updateMemoryStats(): void {
    let memoryUsage = 0;
    for (const file of this.cache.values()) {
      memoryUsage += file.content.length * 2; // UTF-16 characters
    }
    this.stats.size = this.cache.size;
    this.stats.memoryUsage = memoryUsage;
  }
}

/**
 * Singleton instance for global file caching
 */
let globalFileCache: FileCache | null = null;

export function getFileCache(config?: Partial<FileCacheConfig>): FileCache {
  if (!globalFileCache) {
    globalFileCache = new FileCache(config);
  }
  return globalFileCache;
}

export function resetFileCache(): void {
  globalFileCache?.clear();
  globalFileCache = null;
}
