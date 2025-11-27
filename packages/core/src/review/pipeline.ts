import type {
  Project,
  GeneratedFile,
  ReviewResult,
  ReviewStepResult,
  ReviewStep,
  ReviewIssue,
  ReviewWarning,
} from '@ender/types';
import { SyntaxValidator } from './validators/syntax';
import { BestPracticesChecker } from './validators/best-practices';
import { SecurityScanner } from './validators/security';
import { PlanComplianceChecker } from './validators/plan-compliance';
import { BreakingChangeDetector } from './validators/breaking-changes';

export interface ReviewPipelineConfig {
  maxRevisions: number;
  strictness: 'lenient' | 'moderate' | 'strict';
  enabledSteps: ReviewStep[];
  aiReviewEnabled: boolean;
}

interface ReviewContext {
  project: Project;
  files: GeneratedFile[];
  originalRequest: string;
  plan?: {
    phases: Array<{
      filesAffected: string[];
      description: string;
    }>;
    currentPhase: number;
  };
  existingFiles?: Map<string, string>;
}

interface Validator {
  name: ReviewStep;
  validate(context: ReviewContext): Promise<ReviewStepResult>;
}

const DEFAULT_CONFIG: ReviewPipelineConfig = {
  maxRevisions: 3,
  strictness: 'moderate',
  enabledSteps: [
    'syntax_validation',
    'best_practices',
    'security_scan',
    'plan_compliance',
    'breaking_changes',
  ],
  aiReviewEnabled: true,
};

/**
 * Self-review pipeline that validates generated code
 */
export class ReviewPipeline {
  private config: ReviewPipelineConfig;
  private validators: Map<ReviewStep, Validator>;

  constructor(config: Partial<ReviewPipelineConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.validators = new Map();
    this.initializeValidators();
  }

  private initializeValidators(): void {
    this.validators.set('syntax_validation', {
      name: 'syntax_validation',
      validate: async (ctx) => new SyntaxValidator().validate(ctx.files),
    });

    this.validators.set('best_practices', {
      name: 'best_practices',
      validate: async (ctx) => 
        new BestPracticesChecker(this.config.strictness).validate(ctx.files, ctx.project),
    });

    this.validators.set('security_scan', {
      name: 'security_scan',
      validate: async (ctx) => new SecurityScanner().validate(ctx.files),
    });

    this.validators.set('plan_compliance', {
      name: 'plan_compliance',
      validate: async (ctx) => 
        new PlanComplianceChecker().validate(ctx.files, ctx.originalRequest, ctx.plan),
    });

    this.validators.set('breaking_changes', {
      name: 'breaking_changes',
      validate: async (ctx) =>
        new BreakingChangeDetector().validate(ctx.files, ctx.existingFiles),
    });
  }

  /**
   * Run the full review pipeline
   */
  async review(params: {
    files: GeneratedFile[];
    project: Project;
    originalRequest: string;
    plan?: ReviewContext['plan'];
    existingFiles?: Map<string, string>;
  }): Promise<ReviewResult> {
    const context: ReviewContext = {
      project: params.project,
      files: params.files,
      originalRequest: params.originalRequest,
      plan: params.plan,
      existingFiles: params.existingFiles,
    };

    const steps: ReviewStepResult[] = [];
    const warnings: ReviewWarning[] = [];
    let revisionCount = 0;

    // Run each enabled validation step
    for (const stepName of this.config.enabledSteps) {
      const validator = this.validators.get(stepName);
      if (!validator) continue;

      const startTime = Date.now();
      const result = await validator.validate(context);
      result.duration = Date.now() - startTime;

      steps.push(result);

      // Collect warnings
      for (const issue of result.issues) {
        if (issue.severity === 'warning') {
          warnings.push({
            type: stepName,
            message: issue.message,
            acknowledged: false,
          });
        }
      }
    }

    // Calculate overall pass/fail
    const passed = this.evaluateResults(steps);

    // Calculate confidence score
    const confidenceScore = this.calculateConfidence(steps);

    // Generate summary
    const summary = this.generateSummary(steps, passed, confidenceScore);

    return {
      passed,
      confidenceScore,
      steps,
      summary,
      warnings,
      revisionCount,
    };
  }

  private evaluateResults(steps: ReviewStepResult[]): boolean {
    const errorSteps = steps.filter(s => !s.passed);

    switch (this.config.strictness) {
      case 'lenient':
        // Only fail on critical issues
        return !errorSteps.some(s => 
          s.issues.some(i => i.severity === 'error' && i.code?.startsWith('CRITICAL'))
        );

      case 'moderate':
        // Fail on any errors
        return !errorSteps.some(s => s.issues.some(i => i.severity === 'error'));

      case 'strict':
        // Fail on errors or multiple warnings
        return errorSteps.length === 0;

      default:
        return errorSteps.length === 0;
    }
  }

  private calculateConfidence(steps: ReviewStepResult[]): number {
    let score = 100;

    for (const step of steps) {
      if (!step.passed) {
        score -= 15;
      }

      for (const issue of step.issues) {
        switch (issue.severity) {
          case 'error':
            score -= 10;
            break;
          case 'warning':
            score -= 3;
            break;
          case 'info':
            score -= 1;
            break;
        }
      }
    }

    return Math.max(0, Math.min(100, score));
  }

  private generateSummary(
    steps: ReviewStepResult[],
    passed: boolean,
    confidence: number
  ): string {
    const parts: string[] = [];

    if (passed) {
      parts.push(`✅ Review passed with ${confidence}% confidence.`);
    } else {
      parts.push(`❌ Review failed with ${confidence}% confidence.`);
    }

    const errorCount = steps.reduce(
      (sum, s) => sum + s.issues.filter(i => i.severity === 'error').length,
      0
    );
    const warningCount = steps.reduce(
      (sum, s) => sum + s.issues.filter(i => i.severity === 'warning').length,
      0
    );

    if (errorCount > 0) {
      parts.push(`Found ${errorCount} error(s).`);
    }
    if (warningCount > 0) {
      parts.push(`Found ${warningCount} warning(s).`);
    }

    const failedSteps = steps.filter(s => !s.passed).map(s => s.step);
    if (failedSteps.length > 0) {
      parts.push(`Failed steps: ${failedSteps.join(', ')}`);
    }

    return parts.join(' ');
  }
}
