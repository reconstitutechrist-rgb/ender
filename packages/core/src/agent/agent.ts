import type {
  Project,
  ProjectMemory,
  Task,
  TaskType,
  AgentBehaviorSettings,
  ModelType,
  GeneratedFile,
} from '@ender/types';
import { ClaudeClient, type CompletionResult } from './claude-client';
import { ModelRouter, type ModelSelection } from './model-router';
import type { ContextAssembler, AssembledContext } from '../context';
import type { ReviewPipeline, ReviewResult } from '../review';

export interface AgentConfig {
  apiKey: string;
  defaultBehavior?: Partial<AgentBehaviorSettings>;
}

export interface AgentRequest {
  project: Project;
  taskType: TaskType;
  prompt: string;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  fileContext?: Array<{ path: string; content: string }>;
  forceModel?: ModelType;
}

export interface AgentResponse {
  content: string;
  model: ModelType;
  modelReason: string;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
  files?: GeneratedFile[];
  reviewResult?: ReviewResult;
}

/**
 * Main AI agent that handles all Claude interactions
 */
export class Agent {
  private client: ClaudeClient;
  private router: ModelRouter;
  private contextAssembler?: ContextAssembler;
  private reviewPipeline?: ReviewPipeline;

  constructor(config: AgentConfig) {
    this.client = new ClaudeClient({ apiKey: config.apiKey });
    this.router = new ModelRouter();
  }

  /**
   * Set the context assembler
   */
  setContextAssembler(assembler: ContextAssembler): void {
    this.contextAssembler = assembler;
  }

  /**
   * Set the review pipeline
   */
  setReviewPipeline(pipeline: ReviewPipeline): void {
    this.reviewPipeline = pipeline;
  }

  /**
   * Process a request
   */
  async process(request: AgentRequest): Promise<AgentResponse> {
    const { project, taskType, prompt, conversationHistory, fileContext, forceModel } = request;

    // Estimate token count
    const estimatedTokens = this.estimateRequestTokens(prompt, conversationHistory, fileContext);

    // Select model
    const modelSelection = this.router.selectModel({
      taskType,
      prompt,
      estimatedTokens,
      fileCount: fileContext?.length,
      forceModel,
    });

    // Build system prompt
    const systemPrompt = this.buildSystemPrompt(project, fileContext);

    // Build messages
    const messages = this.buildMessages(prompt, conversationHistory);

    // Get completion
    const result = await this.client.complete({
      model: modelSelection.model,
      messages,
      systemPrompt,
      maxTokens: this.getMaxTokens(taskType),
      temperature: this.getTemperature(taskType),
    });

    // Calculate cost
    const costUsd = this.router.estimateCost(
      modelSelection.model,
      result.tokensInput,
      result.tokensOutput
    );

    // Parse response for files if this is a code generation task
    let files: GeneratedFile[] | undefined;
    let reviewResult: ReviewResult | undefined;

    if (taskType === 'implementation' || taskType === 'phase') {
      files = this.parseGeneratedFiles(result.content);

      // Run review if we have files and a review pipeline
      if (files && files.length > 0 && this.reviewPipeline) {
        reviewResult = await this.reviewPipeline.review({
          files,
          project,
          originalRequest: prompt,
        });
      }
    }

    return {
      content: result.content,
      model: modelSelection.model,
      modelReason: modelSelection.reason,
      tokensInput: result.tokensInput,
      tokensOutput: result.tokensOutput,
      costUsd,
      files,
      reviewResult,
    };
  }

  /**
   * Process a request with streaming
   */
  async *processStream(request: AgentRequest): AsyncGenerator<{
    type: 'text' | 'progress' | 'done';
    content?: string;
    progress?: { stage: string; message: string };
    response?: AgentResponse;
  }> {
    const { project, taskType, prompt, conversationHistory, fileContext, forceModel } = request;

    yield { type: 'progress', progress: { stage: 'routing', message: 'Selecting model...' } };

    const estimatedTokens = this.estimateRequestTokens(prompt, conversationHistory, fileContext);
    const modelSelection = this.router.selectModel({
      taskType,
      prompt,
      estimatedTokens,
      fileCount: fileContext?.length,
      forceModel,
    });

    yield {
      type: 'progress',
      progress: { stage: 'model_selected', message: `Using ${modelSelection.model}` },
    };

    const systemPrompt = this.buildSystemPrompt(project, fileContext);
    const messages = this.buildMessages(prompt, conversationHistory);

    let fullContent = '';
    let tokensInput = 0;
    let tokensOutput = 0;

    for await (const chunk of this.client.stream({
      model: modelSelection.model,
      messages,
      systemPrompt,
      maxTokens: this.getMaxTokens(taskType),
      temperature: this.getTemperature(taskType),
    })) {
      if (chunk.type === 'text' && chunk.content) {
        fullContent += chunk.content;
        yield { type: 'text', content: chunk.content };
      } else if (chunk.type === 'done' && chunk.result) {
        tokensInput = chunk.result.tokensInput;
        tokensOutput = chunk.result.tokensOutput;
      }
    }

    const costUsd = this.router.estimateCost(modelSelection.model, tokensInput, tokensOutput);

    let files: GeneratedFile[] | undefined;
    let reviewResult: ReviewResult | undefined;

    if (taskType === 'implementation' || taskType === 'phase') {
      yield { type: 'progress', progress: { stage: 'parsing', message: 'Parsing generated code...' } };
      files = this.parseGeneratedFiles(fullContent);

      if (files && files.length > 0 && this.reviewPipeline) {
        yield { type: 'progress', progress: { stage: 'reviewing', message: 'Running self-review...' } };
        reviewResult = await this.reviewPipeline.review({
          files,
          project,
          originalRequest: prompt,
        });
      }
    }

    yield {
      type: 'done',
      response: {
        content: fullContent,
        model: modelSelection.model,
        modelReason: modelSelection.reason,
        tokensInput,
        tokensOutput,
        costUsd,
        files,
        reviewResult,
      },
    };
  }

  private buildSystemPrompt(project: Project, fileContext?: Array<{ path: string; content: string }>): string {
    const behavior = project.settings.behavior;
    const parts: string[] = [];

    parts.push(`You are Ender, an AI coding assistant working on the project "${project.name}".`);
    parts.push(`Tech stack: ${project.techStack.join(', ')}`);

    // Add behavior instructions
    parts.push('\n## Behavior Guidelines');
    parts.push(`- Verbosity: ${behavior.verbosity}`);
    parts.push(`- Coding style: ${behavior.codingStyle}`);
    parts.push(`- Comment level: ${behavior.commentLevel}`);

    // Add custom rules
    if (project.settings.customRules.length > 0) {
      parts.push('\n## Custom Rules');
      project.settings.customRules.forEach((rule, i) => {
        parts.push(`${i + 1}. ${rule}`);
      });
    }

    // Add file context
    if (fileContext && fileContext.length > 0) {
      parts.push('\n## Current File Context');
      fileContext.forEach(file => {
        parts.push(`\n### ${file.path}\n\`\`\`\n${file.content}\n\`\`\``);
      });
    }

    // Code generation instructions
    parts.push('\n## Code Generation Format');
    parts.push('When generating code, use this format for each file:');
    parts.push('```[language]:[filepath]');
    parts.push('// code here');
    parts.push('```');
    parts.push('Mark file operations as: [CREATE], [UPDATE], or [DELETE] before the code block.');

    return parts.join('\n');
  }

  private buildMessages(
    prompt: string,
    conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>
  ): Array<{ role: 'user' | 'assistant'; content: string }> {
    const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];

    if (conversationHistory) {
      messages.push(...conversationHistory);
    }

    messages.push({ role: 'user', content: prompt });

    return messages;
  }

  private parseGeneratedFiles(content: string): GeneratedFile[] {
    const files: GeneratedFile[] = [];
    
    // Match code blocks with filepath: ```language:path/to/file.ts
    const codeBlockRegex = /\[(CREATE|UPDATE|DELETE)\]\s*```(\w+):([^\n]+)\n([\s\S]*?)```/g;
    
    let match;
    while ((match = codeBlockRegex.exec(content)) !== null) {
      const [, operation, , filepath, code] = match;
      files.push({
        path: filepath.trim(),
        content: code.trim(),
        operation: operation.toLowerCase() as 'create' | 'update' | 'delete',
      });
    }

    // Also try simpler format without operation marker
    const simpleRegex = /```(\w+):([^\n]+)\n([\s\S]*?)```/g;
    while ((match = simpleRegex.exec(content)) !== null) {
      const [fullMatch, , filepath, code] = match;
      // Skip if already matched with operation marker
      if (content.substring(match.index - 10, match.index).includes('[')) continue;
      
      files.push({
        path: filepath.trim(),
        content: code.trim(),
        operation: 'create', // Default to create
      });
    }

    return files;
  }

  private estimateRequestTokens(
    prompt: string,
    conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>,
    fileContext?: Array<{ path: string; content: string }>
  ): number {
    let totalChars = prompt.length;

    if (conversationHistory) {
      totalChars += conversationHistory.reduce((sum, m) => sum + m.content.length, 0);
    }

    if (fileContext) {
      totalChars += fileContext.reduce((sum, f) => sum + f.content.length, 0);
    }

    // Approximate 4 chars per token
    return Math.ceil(totalChars / 4);
  }

  private getMaxTokens(taskType: TaskType): number {
    const tokenLimits: Record<TaskType, number> = {
      chat_request: 2048,
      implementation: 8192,
      phase: 8192,
      review: 4096,
      suggestion: 2048,
      documentation: 4096,
    };
    return tokenLimits[taskType] ?? 4096;
  }

  private getTemperature(taskType: TaskType): number {
    const temperatures: Record<TaskType, number> = {
      chat_request: 0.7,
      implementation: 0.3,
      phase: 0.3,
      review: 0.2,
      suggestion: 0.7,
      documentation: 0.5,
    };
    return temperatures[taskType] ?? 0.5;
  }
}
