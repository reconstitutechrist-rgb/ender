import Anthropic from '@anthropic-ai/sdk';
import type { ModelType } from '@ender/types';

export interface ClaudeClientConfig {
  apiKey: string;
  maxRetries?: number;
  timeout?: number;
  enablePromptCaching?: boolean;
}

export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export interface CacheableContent {
  type: 'text';
  text: string;
  cache_control?: { type: 'ephemeral' };
}

export interface CompletionParams {
  model: ModelType;
  messages: Message[];
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
  stopSequences?: string[];
  // Prompt caching options
  cacheSystemPrompt?: boolean;
  cacheFileContext?: boolean;
  fileContext?: Array<{ path: string; content: string }>;
}

export interface CompletionResult {
  content: string;
  model: ModelType;
  tokensInput: number;
  tokensOutput: number;
  stopReason: string;
  // Cache metrics
  cacheCreationInputTokens?: number;
  cacheReadInputTokens?: number;
}

/**
 * Wrapper around Anthropic SDK with typed responses and prompt caching support
 */
export class ClaudeClient {
  private client: Anthropic;
  private enablePromptCaching: boolean;

  constructor(config: ClaudeClientConfig) {
    this.client = new Anthropic({
      apiKey: config.apiKey,
      maxRetries: config.maxRetries ?? 2,
      timeout: config.timeout ?? 120000,
    });
    this.enablePromptCaching = config.enablePromptCaching ?? true;
  }

  /**
   * Create a completion with optional prompt caching
   */
  async complete(params: CompletionParams): Promise<CompletionResult> {
    const {
      model,
      messages,
      systemPrompt,
      maxTokens,
      temperature,
      stopSequences,
      cacheSystemPrompt,
      cacheFileContext,
      fileContext,
    } = params;

    // Build system content with optional caching
    const systemContent = this.buildSystemContent(
      systemPrompt,
      fileContext,
      cacheSystemPrompt ?? this.enablePromptCaching,
      cacheFileContext ?? this.enablePromptCaching
    );

    const response = await this.client.messages.create({
      model,
      max_tokens: maxTokens ?? 4096,
      temperature: temperature ?? 0.7,
      system: systemContent,
      messages: messages.map(m => ({
        role: m.role,
        content: m.content,
      })),
      stop_sequences: stopSequences,
    });

    const textContent = response.content.find(c => c.type === 'text');
    const content = textContent?.type === 'text' ? textContent.text : '';

    // Extract cache metrics from usage if available
    const usage = response.usage as any;

    return {
      content,
      model: model,
      tokensInput: response.usage.input_tokens,
      tokensOutput: response.usage.output_tokens,
      stopReason: response.stop_reason ?? 'unknown',
      cacheCreationInputTokens: usage?.cache_creation_input_tokens,
      cacheReadInputTokens: usage?.cache_read_input_tokens,
    };
  }

  /**
   * Stream a completion with optional prompt caching
   */
  async *stream(params: CompletionParams): AsyncGenerator<{
    type: 'text' | 'done';
    content?: string;
    result?: CompletionResult;
  }> {
    const {
      model,
      messages,
      systemPrompt,
      maxTokens,
      temperature,
      stopSequences,
      cacheSystemPrompt,
      cacheFileContext,
      fileContext,
    } = params;

    // Build system content with optional caching
    const systemContent = this.buildSystemContent(
      systemPrompt,
      fileContext,
      cacheSystemPrompt ?? this.enablePromptCaching,
      cacheFileContext ?? this.enablePromptCaching
    );

    const stream = this.client.messages.stream({
      model,
      max_tokens: maxTokens ?? 4096,
      temperature: temperature ?? 0.7,
      system: systemContent,
      messages: messages.map(m => ({
        role: m.role,
        content: m.content,
      })),
      stop_sequences: stopSequences,
    });

    let fullContent = '';
    let tokensInput = 0;
    let tokensOutput = 0;
    let stopReason = 'unknown';
    let cacheCreationInputTokens: number | undefined;
    let cacheReadInputTokens: number | undefined;

    for await (const event of stream) {
      if (event.type === 'content_block_delta') {
        const delta = event.delta;
        if ('text' in delta) {
          fullContent += delta.text;
          yield { type: 'text', content: delta.text };
        }
      } else if (event.type === 'message_delta') {
        if (event.usage) {
          tokensOutput = event.usage.output_tokens;
        }
        if (event.delta?.stop_reason) {
          stopReason = event.delta.stop_reason;
        }
      } else if (event.type === 'message_start') {
        if (event.message.usage) {
          tokensInput = event.message.usage.input_tokens;
          // Extract cache metrics
          const usage = event.message.usage as any;
          cacheCreationInputTokens = usage?.cache_creation_input_tokens;
          cacheReadInputTokens = usage?.cache_read_input_tokens;
        }
      }
    }

    yield {
      type: 'done',
      result: {
        content: fullContent,
        model,
        tokensInput,
        tokensOutput,
        stopReason,
        cacheCreationInputTokens,
        cacheReadInputTokens,
      },
    };
  }

  /**
   * Build system content with cacheable sections
   */
  private buildSystemContent(
    systemPrompt?: string,
    fileContext?: Array<{ path: string; content: string }>,
    cacheSystemPrompt?: boolean,
    cacheFileContext?: boolean
  ): string | CacheableContent[] {
    // If no caching requested, return simple string
    if (!cacheSystemPrompt && !cacheFileContext) {
      let content = systemPrompt || '';
      if (fileContext && fileContext.length > 0) {
        content += '\n\n## File Context\n';
        for (const file of fileContext) {
          content += `\n### ${file.path}\n\`\`\`\n${file.content}\n\`\`\`\n`;
        }
      }
      return content;
    }

    // Build cacheable content blocks
    const contentBlocks: CacheableContent[] = [];

    // Add system prompt (cacheable if enabled)
    if (systemPrompt) {
      contentBlocks.push({
        type: 'text',
        text: systemPrompt,
        ...(cacheSystemPrompt ? { cache_control: { type: 'ephemeral' as const } } : {}),
      });
    }

    // Add file context (each file as a separate cacheable block)
    if (fileContext && fileContext.length > 0) {
      // Group small files together, keep large files separate
      const CACHE_THRESHOLD = 1000; // Characters - files larger than this get their own cache block

      let smallFilesContent = '';
      const largeFiles: Array<{ path: string; content: string }> = [];

      for (const file of fileContext) {
        if (file.content.length > CACHE_THRESHOLD) {
          largeFiles.push(file);
        } else {
          smallFilesContent += `\n### ${file.path}\n\`\`\`\n${file.content}\n\`\`\`\n`;
        }
      }

      // Add grouped small files
      if (smallFilesContent) {
        contentBlocks.push({
          type: 'text',
          text: '\n## File Context (Small Files)\n' + smallFilesContent,
          ...(cacheFileContext ? { cache_control: { type: 'ephemeral' as const } } : {}),
        });
      }

      // Add large files as separate cacheable blocks
      for (const file of largeFiles) {
        contentBlocks.push({
          type: 'text',
          text: `\n### ${file.path}\n\`\`\`\n${file.content}\n\`\`\`\n`,
          ...(cacheFileContext ? { cache_control: { type: 'ephemeral' as const } } : {}),
        });
      }
    }

    return contentBlocks.length > 0 ? contentBlocks : '';
  }

  /**
   * Count tokens in a string (approximate)
   */
  estimateTokens(text: string): number {
    // Rough approximation: ~4 characters per token
    return Math.ceil(text.length / 4);
  }

  /**
   * Calculate cost savings from cache hits
   */
  calculateCacheSavings(
    model: ModelType,
    cacheReadTokens: number,
    totalInputTokens: number
  ): { savedTokens: number; savedCostUsd: number; savingsPercent: number } {
    // Cache reads are 90% cheaper
    const CACHE_DISCOUNT = 0.9;

    // Pricing per million tokens
    const pricing: Record<ModelType, number> = {
      'claude-haiku-4-5-20250514': 0.25,
      'claude-sonnet-4-5-20250929': 3,
      'claude-opus-4-5-20251101': 15,
    };

    const inputRate = pricing[model];
    const savedCostUsd = (cacheReadTokens / 1_000_000) * inputRate * CACHE_DISCOUNT;
    const savingsPercent = totalInputTokens > 0
      ? (cacheReadTokens / totalInputTokens) * 100 * CACHE_DISCOUNT
      : 0;

    return {
      savedTokens: cacheReadTokens,
      savedCostUsd,
      savingsPercent,
    };
  }
}
