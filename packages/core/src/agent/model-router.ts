import type { ModelType, TaskType } from '@ender/types';

export interface ModelSelection {
  model: ModelType;
  reason: string;
  estimatedTokens?: number;
  estimatedCost?: number;
}

interface RouterConfig {
  defaultModel: ModelType;
  sonnetThreshold: number;   // Token count threshold for Sonnet vs Haiku
  opusThreshold: number;     // Token count threshold for Opus
  forceOpusForReview: boolean;
  enableHaiku: boolean;      // Whether to use Haiku for simple tasks
}

const DEFAULT_CONFIG: RouterConfig = {
  defaultModel: 'claude-sonnet-4-5-20250929',
  sonnetThreshold: 500,      // Use Sonnet above 500 tokens
  opusThreshold: 2000,       // Use Opus above 2000 tokens
  forceOpusForReview: true,
  enableHaiku: true,
};

// Task types that should always use Opus (complex code generation)
const OPUS_TASK_TYPES: TaskType[] = ['implementation', 'phase'];

// Task types suitable for Haiku (simple, fast responses)
const HAIKU_TASK_TYPES: TaskType[] = ['chat_request', 'suggestion'];

// Keywords that suggest complex tasks requiring Opus
const COMPLEXITY_KEYWORDS = [
  'architect',
  'refactor',
  'redesign',
  'migrate',
  'security',
  'breaking change',
  'multi-file',
  'comprehensive',
  'complex',
  'critical',
  'entire codebase',
  'full implementation',
];

// Keywords that suggest simple tasks suitable for Haiku
const SIMPLE_KEYWORDS = [
  'explain',
  'what is',
  'how does',
  'describe',
  'summarize',
  'list',
  'clarify',
  'quick question',
  'simple',
  'brief',
];

// Model pricing per million tokens
const MODEL_PRICING: Record<ModelType, { input: number; output: number }> = {
  'claude-haiku-4-5-20250514': { input: 0.25, output: 1.25 },
  'claude-sonnet-4-5-20250929': { input: 3, output: 15 },
  'claude-opus-4-5-20251101': { input: 15, output: 75 },
};

/**
 * Routes requests to the appropriate Claude model based on task complexity
 * Optimizes for cost by using Haiku for simple tasks, Sonnet for moderate,
 * and Opus only for complex multi-file implementations
 */
export class ModelRouter {
  private config: RouterConfig;

  constructor(config: Partial<RouterConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Select the appropriate model for a task
   */
  selectModel(params: {
    taskType: TaskType;
    prompt: string;
    estimatedTokens?: number;
    isReview?: boolean;
    fileCount?: number;
    forceModel?: ModelType;
    conversationLength?: number;
  }): ModelSelection {
    const {
      taskType,
      prompt,
      estimatedTokens,
      isReview,
      fileCount,
      forceModel,
      conversationLength,
    } = params;

    // Allow explicit override
    if (forceModel) {
      return {
        model: forceModel,
        reason: 'Model explicitly specified',
        estimatedTokens,
        estimatedCost: this.estimateCost(forceModel, estimatedTokens || 1000, 500),
      };
    }

    // Self-review always uses Opus for thorough analysis
    if (isReview && this.config.forceOpusForReview) {
      return this.makeSelection(
        'claude-opus-4-5-20251101',
        'Self-review requires Opus for thorough analysis',
        estimatedTokens
      );
    }

    // Implementation tasks use Opus
    if (OPUS_TASK_TYPES.includes(taskType)) {
      return this.makeSelection(
        'claude-opus-4-5-20251101',
        `Task type "${taskType}" requires Opus for best results`,
        estimatedTokens
      );
    }

    // Multi-file changes use Opus
    if (fileCount && fileCount > 3) {
      return this.makeSelection(
        'claude-opus-4-5-20251101',
        `${fileCount} files affected requires comprehensive analysis`,
        estimatedTokens
      );
    }

    // Check prompt for complexity indicators -> Opus
    const promptLower = prompt.toLowerCase();
    const matchedComplexKeyword = COMPLEXITY_KEYWORDS.find(kw => promptLower.includes(kw));
    if (matchedComplexKeyword) {
      return this.makeSelection(
        'claude-opus-4-5-20251101',
        `Prompt contains complexity indicator: "${matchedComplexKeyword}"`,
        estimatedTokens
      );
    }

    // Large token count uses Opus
    if (estimatedTokens && estimatedTokens > this.config.opusThreshold) {
      return this.makeSelection(
        'claude-opus-4-5-20251101',
        `Estimated ${estimatedTokens} tokens exceeds Opus threshold`,
        estimatedTokens
      );
    }

    // Check if eligible for Haiku (simple, fast responses)
    if (this.config.enableHaiku) {
      const isSimpleTask = HAIKU_TASK_TYPES.includes(taskType);
      const matchedSimpleKeyword = SIMPLE_KEYWORDS.find(kw => promptLower.includes(kw));
      const isShortPrompt = prompt.length < 500;
      const isShortConversation = !conversationLength || conversationLength < 5;
      const hasNoFiles = !fileCount || fileCount === 0;
      const isLowTokens = !estimatedTokens || estimatedTokens < this.config.sonnetThreshold;

      // Use Haiku for simple queries
      if (isSimpleTask && (matchedSimpleKeyword || isShortPrompt) && hasNoFiles && isLowTokens) {
        return this.makeSelection(
          'claude-haiku-4-5-20250514',
          matchedSimpleKeyword
            ? `Simple query ("${matchedSimpleKeyword}") - using Haiku for efficiency`
            : 'Short, simple query - using Haiku for efficiency',
          estimatedTokens
        );
      }

      // Use Haiku for quick follow-up questions in conversation
      if (isSimpleTask && isShortPrompt && isShortConversation && hasNoFiles) {
        return this.makeSelection(
          'claude-haiku-4-5-20250514',
          'Quick follow-up question - using Haiku for speed',
          estimatedTokens
        );
      }
    }

    // Moderate token count uses Sonnet
    if (estimatedTokens && estimatedTokens > this.config.sonnetThreshold) {
      return this.makeSelection(
        'claude-sonnet-4-5-20250929',
        `Estimated ${estimatedTokens} tokens - using Sonnet`,
        estimatedTokens
      );
    }

    // Default to Sonnet for general tasks
    return this.makeSelection(
      this.config.defaultModel,
      'Standard task complexity - using Sonnet',
      estimatedTokens
    );
  }

  /**
   * Check if a task should be escalated to a more capable model
   */
  shouldEscalate(params: {
    previousModel: ModelType;
    wasSuccessful: boolean;
    confidenceScore?: number;
    retryCount: number;
  }): { escalate: boolean; newModel?: ModelType; reason?: string } {
    const { previousModel, wasSuccessful, confidenceScore, retryCount } = params;

    // Already using Opus - can't escalate further
    if (previousModel === 'claude-opus-4-5-20251101') {
      return { escalate: false };
    }

    // Failed task - escalate
    if (!wasSuccessful && retryCount < 2) {
      const newModel = previousModel === 'claude-haiku-4-5-20250514'
        ? 'claude-sonnet-4-5-20250929'
        : 'claude-opus-4-5-20251101';
      return {
        escalate: true,
        newModel,
        reason: `Task failed with ${this.getModelName(previousModel)}, escalating to ${this.getModelName(newModel)}`,
      };
    }

    // Low confidence - escalate
    if (confidenceScore !== undefined && confidenceScore < 70) {
      const newModel = previousModel === 'claude-haiku-4-5-20250514'
        ? 'claude-sonnet-4-5-20250929'
        : 'claude-opus-4-5-20251101';
      return {
        escalate: true,
        newModel,
        reason: `Low confidence score (${confidenceScore}%), escalating to ${this.getModelName(newModel)}`,
      };
    }

    return { escalate: false };
  }

  /**
   * Get cost estimate for a model
   */
  estimateCost(model: ModelType, tokensInput: number, tokensOutput: number): number {
    const rate = MODEL_PRICING[model];
    const inputCost = (tokensInput / 1_000_000) * rate.input;
    const outputCost = (tokensOutput / 1_000_000) * rate.output;
    return inputCost + outputCost;
  }

  /**
   * Get human-readable model name
   */
  getModelName(model: ModelType): string {
    switch (model) {
      case 'claude-haiku-4-5-20250514':
        return 'Haiku';
      case 'claude-sonnet-4-5-20250929':
        return 'Sonnet';
      case 'claude-opus-4-5-20251101':
        return 'Opus';
      default:
        return model;
    }
  }

  /**
   * Compare costs between models
   */
  compareCosts(tokensInput: number, tokensOutput: number): Record<ModelType, number> {
    return {
      'claude-haiku-4-5-20250514': this.estimateCost('claude-haiku-4-5-20250514', tokensInput, tokensOutput),
      'claude-sonnet-4-5-20250929': this.estimateCost('claude-sonnet-4-5-20250929', tokensInput, tokensOutput),
      'claude-opus-4-5-20251101': this.estimateCost('claude-opus-4-5-20251101', tokensInput, tokensOutput),
    };
  }

  private makeSelection(
    model: ModelType,
    reason: string,
    estimatedTokens?: number
  ): ModelSelection {
    return {
      model,
      reason,
      estimatedTokens,
      estimatedCost: this.estimateCost(model, estimatedTokens || 1000, 500),
    };
  }
}
