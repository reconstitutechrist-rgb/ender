import type { GeneratedFile, ReviewStepResult, ReviewIssue } from '@ender/types';

interface Plan {
  phases: Array<{
    filesAffected: string[];
    description: string;
  }>;
  currentPhase: number;
}

/**
 * Checks if generated code complies with the implementation plan
 */
export class PlanComplianceChecker {
  async validate(
    files: GeneratedFile[],
    originalRequest: string,
    plan?: Plan
  ): Promise<ReviewStepResult> {
    const issues: ReviewIssue[] = [];

    // Check scope compliance
    issues.push(...this.checkScopeCompliance(files, plan));

    // Check request fulfillment
    issues.push(...this.checkRequestFulfillment(files, originalRequest));

    // Check for unintended changes
    issues.push(...this.checkUnintendedChanges(files, plan));

    return {
      step: 'plan_compliance',
      passed: !issues.some(i => i.severity === 'error'),
      issues,
      duration: 0,
    };
  }

  private checkScopeCompliance(files: GeneratedFile[], plan?: Plan): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    if (!plan) return issues;

    const currentPhase = plan.phases[plan.currentPhase];
    if (!currentPhase) return issues;

    const allowedFiles = new Set(currentPhase.filesAffected.map(f => this.normalizePath(f)));

    for (const file of files) {
      const normalizedPath = this.normalizePath(file.path);
      
      // Check if file is in the allowed list
      const isAllowed = allowedFiles.has(normalizedPath) || 
        Array.from(allowedFiles).some(allowed => 
          normalizedPath.includes(allowed) || allowed.includes(normalizedPath)
        );

      if (!isAllowed) {
        issues.push({
          severity: 'warning',
          message: `File "${file.path}" was not in the planned scope for this phase`,
          file: file.path,
          code: 'PLAN_OUT_OF_SCOPE',
          suggestion: 'Verify this change is intentional and update the plan if needed',
        });
      }
    }

    // Check if all planned files were addressed
    for (const plannedFile of currentPhase.filesAffected) {
      const wasModified = files.some(f => 
        this.normalizePath(f.path).includes(this.normalizePath(plannedFile)) ||
        this.normalizePath(plannedFile).includes(this.normalizePath(f.path))
      );

      if (!wasModified) {
        issues.push({
          severity: 'info',
          message: `Planned file "${plannedFile}" was not modified`,
          code: 'PLAN_MISSING_FILE',
          suggestion: 'Ensure all planned files are addressed or update the plan',
        });
      }
    }

    return issues;
  }

  private checkRequestFulfillment(files: GeneratedFile[], originalRequest: string): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    if (!originalRequest) return issues;

    // Extract key terms from the request
    const keyTerms = this.extractKeyTerms(originalRequest);

    // Check if generated code addresses key terms
    const allContent = files
      .filter(f => f.operation !== 'delete')
      .map(f => f.content)
      .join('\n')
      .toLowerCase();

    const unmatchedTerms: string[] = [];

    for (const term of keyTerms) {
      // Check for the term or related variations
      const variations = this.getTermVariations(term);
      const found = variations.some(v => allContent.includes(v.toLowerCase()));
      
      if (!found) {
        unmatchedTerms.push(term);
      }
    }

    if (unmatchedTerms.length > 0 && unmatchedTerms.length < keyTerms.length) {
      issues.push({
        severity: 'info',
        message: `Some requested features may not be implemented: ${unmatchedTerms.join(', ')}`,
        code: 'PLAN_PARTIAL_FULFILLMENT',
        suggestion: 'Review the generated code to ensure all requirements are met',
      });
    }

    return issues;
  }

  private checkUnintendedChanges(files: GeneratedFile[], plan?: Plan): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    // Check for potentially dangerous patterns
    for (const file of files) {
      if (file.operation === 'delete') continue;

      const content = file.content;

      // Check for removal of important code patterns
      if (file.operation === 'update') {
        // These patterns suggest potentially dangerous changes
        const dangerousPatterns = [
          { pattern: /export\s+default/, name: 'default export' },
          { pattern: /export\s+\{[^}]+\}/, name: 'named exports' },
          { pattern: /constructor\s*\(/, name: 'class constructor' },
          { pattern: /componentDidMount|useEffect/, name: 'lifecycle methods' },
        ];

        // Note: In a real implementation, we'd compare against the original file
        // For now, just flag if file seems incomplete
        if (content.trim().length < 50) {
          issues.push({
            severity: 'warning',
            message: `File "${file.path}" seems unusually short after update`,
            file: file.path,
            code: 'PLAN_POTENTIAL_DATA_LOSS',
            suggestion: 'Verify the update didn\'t accidentally remove important code',
          });
        }
      }

      // Check for debug code
      if (/console\.(log|debug|warn|error)\s*\(/g.test(content)) {
        const matches = content.match(/console\.(log|debug|warn|error)\s*\(/g) || [];
        if (matches.length > 5) {
          issues.push({
            severity: 'info',
            message: `Multiple console statements (${matches.length}) - remove before production`,
            file: file.path,
            code: 'PLAN_DEBUG_CODE',
          });
        }
      }
    }

    return issues;
  }

  private extractKeyTerms(request: string): string[] {
    // Remove common words and extract significant terms
    const stopWords = new Set([
      'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been',
      'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will',
      'would', 'could', 'should', 'may', 'might', 'must', 'shall',
      'can', 'need', 'to', 'of', 'in', 'for', 'on', 'with', 'at',
      'by', 'from', 'as', 'into', 'through', 'during', 'before',
      'after', 'above', 'below', 'between', 'under', 'again',
      'further', 'then', 'once', 'here', 'there', 'when', 'where',
      'why', 'how', 'all', 'each', 'few', 'more', 'most', 'other',
      'some', 'such', 'no', 'not', 'only', 'own', 'same', 'so',
      'than', 'too', 'very', 'just', 'and', 'but', 'if', 'or',
      'because', 'until', 'while', 'create', 'add', 'make', 'build',
      'implement', 'please', 'want', 'like', 'this', 'that', 'it',
    ]);

    const words = request
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(word => word.length > 2 && !stopWords.has(word));

    // Return unique terms
    return [...new Set(words)].slice(0, 10);
  }

  private getTermVariations(term: string): string[] {
    const variations = [term];
    
    // Add common variations
    if (term.endsWith('s')) {
      variations.push(term.slice(0, -1));
    } else {
      variations.push(term + 's');
    }

    if (term.endsWith('ing')) {
      variations.push(term.slice(0, -3));
      variations.push(term.slice(0, -3) + 'e');
    }

    if (term.endsWith('ed')) {
      variations.push(term.slice(0, -2));
      variations.push(term.slice(0, -1));
    }

    // CamelCase and snake_case variations
    variations.push(term.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase());
    variations.push(term.replace(/_([a-z])/g, (_, c) => c.toUpperCase()));

    return variations;
  }

  private normalizePath(path: string): string {
    return path.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  }
}
