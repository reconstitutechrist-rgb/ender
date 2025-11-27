import type { GeneratedFile, Project, ReviewStepResult, ReviewIssue } from '@ender/types';

/**
 * Checks code against best practices
 */
export class BestPracticesChecker {
  constructor(private strictness: 'lenient' | 'moderate' | 'strict' = 'moderate') {}

  async validate(files: GeneratedFile[], project: Project): Promise<ReviewStepResult> {
    const issues: ReviewIssue[] = [];

    for (const file of files) {
      if (file.operation === 'delete') continue;

      const fileIssues = await this.checkFile(file, project);
      issues.push(...fileIssues);
    }

    // Apply strictness filter
    const filteredIssues = this.filterByStrictness(issues);

    return {
      step: 'best_practices',
      passed: !filteredIssues.some(i => i.severity === 'error'),
      issues: filteredIssues,
      duration: 0,
    };
  }

  private async checkFile(file: GeneratedFile, project: Project): Promise<ReviewIssue[]> {
    const issues: ReviewIssue[] = [];
    const ext = file.path.split('.').pop()?.toLowerCase();

    // Language-specific checks
    if (ext === 'ts' || ext === 'tsx') {
      issues.push(...this.checkTypeScript(file, project));
    }
    if (ext === 'tsx' || ext === 'jsx') {
      issues.push(...this.checkReact(file));
    }

    // General checks
    issues.push(...this.checkGeneral(file));
    issues.push(...this.checkNaming(file));

    return issues;
  }

  private checkTypeScript(file: GeneratedFile, project: Project): ReviewIssue[] {
    const issues: ReviewIssue[] = [];
    const content = file.content;
    const lines = content.split('\n');

    // Check for proper type exports
    if (file.path.includes('types') || file.path.includes('interface')) {
      if (!content.includes('export')) {
        issues.push({
          severity: 'warning',
          message: 'Type file has no exports',
          file: file.path,
          code: 'BP_NO_EXPORTS',
        });
      }
    }

    // Check for async/await consistency
    const hasAsync = /async\s+/.test(content);
    const hasCallback = /\.then\s*\(/.test(content) || /\.catch\s*\(/.test(content);
    if (hasAsync && hasCallback) {
      issues.push({
        severity: 'info',
        message: 'Mixed async/await and Promise callbacks - consider using consistent style',
        file: file.path,
        code: 'BP_MIXED_ASYNC',
      });
    }

    // Check for proper error handling
    const tryCount = (content.match(/\btry\s*{/g) || []).length;
    const catchCount = (content.match(/\bcatch\s*\(/g) || []).length;
    if (tryCount !== catchCount) {
      issues.push({
        severity: 'error',
        message: 'Mismatched try/catch blocks',
        file: file.path,
        code: 'BP_TRY_CATCH',
      });
    }

    // Check for empty catch blocks
    if (/catch\s*\([^)]*\)\s*{\s*}/s.test(content)) {
      issues.push({
        severity: 'warning',
        message: 'Empty catch block - consider logging or handling the error',
        file: file.path,
        code: 'BP_EMPTY_CATCH',
      });
    }

    // Check for magic numbers
    lines.forEach((line, index) => {
      // Skip comments and imports
      if (line.trim().startsWith('//') || line.trim().startsWith('import')) return;
      
      const magicNumbers = line.match(/[^a-zA-Z0-9_](\d{2,})[^a-zA-Z0-9_]/g);
      if (magicNumbers) {
        for (const match of magicNumbers) {
          const num = parseInt(match.replace(/\D/g, ''));
          // Ignore common values
          if ([0, 1, 2, 10, 100, 1000, 60, 24, 7, 30, 365].includes(num)) continue;
          if (num > 50) {
            issues.push({
              severity: 'info',
              message: `Magic number ${num} - consider using a named constant`,
              file: file.path,
              line: index + 1,
              code: 'BP_MAGIC_NUMBER',
            });
          }
        }
      }
    });

    return issues;
  }

  private checkReact(file: GeneratedFile): ReviewIssue[] {
    const issues: ReviewIssue[] = [];
    const content = file.content;

    // Check for key prop in maps
    if (/\.map\s*\(/.test(content) && !content.includes('key=')) {
      issues.push({
        severity: 'warning',
        message: 'Array.map without key prop - add unique key to list items',
        file: file.path,
        code: 'BP_REACT_KEY',
      });
    }

    // Check for inline arrow functions in JSX props (performance)
    const inlineArrowInJsx = /\s(onClick|onChange|onSubmit|on\w+)=\{[^}]*=>/g;
    if (inlineArrowInJsx.test(content)) {
      issues.push({
        severity: 'info',
        message: 'Inline arrow function in JSX prop - consider useCallback for performance',
        file: file.path,
        code: 'BP_REACT_INLINE_HANDLER',
      });
    }

    // Check for missing useEffect cleanup
    if (/useEffect\s*\(\s*\(\s*\)\s*=>\s*{/.test(content)) {
      const effectMatches = content.match(/useEffect\s*\(\s*\(\s*\)\s*=>\s*{[^}]+}/gs);
      if (effectMatches) {
        for (const effect of effectMatches) {
          if (effect.includes('addEventListener') && !effect.includes('removeEventListener')) {
            issues.push({
              severity: 'warning',
              message: 'useEffect adds event listener without cleanup',
              file: file.path,
              code: 'BP_REACT_EFFECT_CLEANUP',
            });
          }
          if ((effect.includes('setInterval') || effect.includes('setTimeout')) && !effect.includes('clear')) {
            issues.push({
              severity: 'warning',
              message: 'useEffect sets timer without cleanup',
              file: file.path,
              code: 'BP_REACT_TIMER_CLEANUP',
            });
          }
        }
      }
    }

    // Check for proper component naming
    const componentMatch = content.match(/(?:export\s+)?(?:default\s+)?function\s+(\w+)/);
    if (componentMatch && file.path.endsWith('.tsx')) {
      const name = componentMatch[1];
      if (name[0] !== name[0].toUpperCase()) {
        issues.push({
          severity: 'warning',
          message: `React component name "${name}" should be PascalCase`,
          file: file.path,
          code: 'BP_REACT_COMPONENT_NAME',
        });
      }
    }

    return issues;
  }

  private checkGeneral(file: GeneratedFile): ReviewIssue[] {
    const issues: ReviewIssue[] = [];
    const content = file.content;
    const lines = content.split('\n');

    // Check file length
    if (lines.length > 500) {
      issues.push({
        severity: 'warning',
        message: `File has ${lines.length} lines - consider splitting into smaller modules`,
        file: file.path,
        code: 'BP_FILE_LENGTH',
      });
    }

    // Check function length
    let functionStart = -1;
    let braceCount = 0;
    lines.forEach((line, index) => {
      if (/(?:function|=>\s*{|{\s*$)/.test(line) && functionStart === -1) {
        functionStart = index;
        braceCount = 1;
      } else if (functionStart !== -1) {
        braceCount += (line.match(/{/g) || []).length;
        braceCount -= (line.match(/}/g) || []).length;
        
        if (braceCount === 0) {
          const functionLength = index - functionStart;
          if (functionLength > 100) {
            issues.push({
              severity: 'info',
              message: `Function starting at line ${functionStart + 1} is ${functionLength} lines - consider refactoring`,
              file: file.path,
              line: functionStart + 1,
              code: 'BP_FUNCTION_LENGTH',
            });
          }
          functionStart = -1;
        }
      }
    });

    // Check for commented-out code
    let commentedCodeLines = 0;
    lines.forEach(line => {
      if (/^\s*\/\/\s*(const|let|var|function|if|for|while|return|import|export)/.test(line)) {
        commentedCodeLines++;
      }
    });
    if (commentedCodeLines > 5) {
      issues.push({
        severity: 'info',
        message: `${commentedCodeLines} lines of commented-out code - consider removing`,
        file: file.path,
        code: 'BP_COMMENTED_CODE',
      });
    }

    return issues;
  }

  private checkNaming(file: GeneratedFile): ReviewIssue[] {
    const issues: ReviewIssue[] = [];
    const content = file.content;

    // Check for single-letter variables (except common ones)
    const singleLetterVars = content.match(/\b(const|let|var)\s+([a-z])\s*[=:]/g);
    if (singleLetterVars) {
      const filtered = singleLetterVars.filter(v => {
        const letter = v.match(/\s([a-z])\s/)?.[1];
        return letter && !['i', 'j', 'k', 'n', 'x', 'y', 'z', 'e', '_'].includes(letter);
      });
      if (filtered.length > 0) {
        issues.push({
          severity: 'info',
          message: 'Single-letter variable names found - consider more descriptive names',
          file: file.path,
          code: 'BP_VARIABLE_NAME',
        });
      }
    }

    // Check for proper constant naming (SCREAMING_SNAKE_CASE)
    const constMatches = content.match(/const\s+([A-Z][A-Z0-9_]*)\s*=/g);
    if (constMatches) {
      for (const match of constMatches) {
        const name = match.match(/const\s+([A-Z][A-Z0-9_]*)/)?.[1];
        if (name && !name.match(/^[A-Z][A-Z0-9_]*$/)) {
          issues.push({
            severity: 'info',
            message: `Constant "${name}" should be SCREAMING_SNAKE_CASE`,
            file: file.path,
            code: 'BP_CONSTANT_NAME',
          });
        }
      }
    }

    return issues;
  }

  private filterByStrictness(issues: ReviewIssue[]): ReviewIssue[] {
    switch (this.strictness) {
      case 'lenient':
        return issues.filter(i => i.severity === 'error');
      case 'moderate':
        return issues.filter(i => i.severity === 'error' || i.severity === 'warning');
      case 'strict':
        return issues;
      default:
        return issues;
    }
  }
}
