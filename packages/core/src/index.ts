// Agent exports
export { Agent } from './agent/agent.js';
export { ClaudeClient } from './agent/claude-client.js';
export { ModelRouter } from './agent/model-router.js';

// Context exports
export { ContextAssembler } from './context/assembler.js';
export { DependencyGraphBuilder } from './context/dependency-graph.js';
export { EnderIgnore } from './context/ender-ignore.js';
export {
  type FileSystemAdapter,
  NodeFileSystemAdapter,
  createFileSystemAdapter,
} from './context/fs-adapter.js';

// Cache exports
export {
  FileCache,
  getFileCache,
  resetFileCache,
  ContextCache,
  getContextCache,
  resetContextCache,
  type CachedFile,
  type CacheStats,
  type FileCacheConfig,
  type CachedContext,
  type ContextCacheConfig,
} from './cache/index.js';

// Review exports
export { ReviewPipeline } from './review/pipeline.js';
export * from './review/validators/syntax.js';
export * from './review/validators/best-practices.js';
export * from './review/validators/security.js';
export * from './review/validators/plan-compliance.js';
export * from './review/validators/breaking-changes.js';

// Template exports
export { TaskTemplateEngine, BUILTIN_TEMPLATES } from './templates/index.js';

// Types re-exports for convenience
export type {
  AgentChatRequest,
  AgentResponse,
  ReviewResult,
  ReviewIssue,
  GeneratedFile,
  Project,
  TaskType,
} from '@ender/types';
