import type { GeneratedFile, ReviewStepResult, ReviewIssue } from '@ender/types';

/**
 * Validates syntax of generated code
 */
export class SyntaxValidator {
  async validate(files: GeneratedFile[]): Promise<ReviewStepResult> {
    const issues: ReviewIssue[] = [];

    for (const file of files) {
      if (file.operation === 'delete') continue;

      const fileIssues = await this.validateFile(file);
      issues.push(...fileIssues);
    }

    return {
      step: 'syntax_validation',
      passed: !issues.some(i => i.severity === 'error'),
      issues,
      duration: 0, // Will be set by pipeline
    };
  }

  private async validateFile(file: GeneratedFile): Promise<ReviewIssue[]> {
    const issues: ReviewIssue[] = [];
    const ext = this.getExtension(file.path);

    switch (ext) {
      case 'ts':
      case 'tsx':
        issues.push(...this.validateTypeScript(file));
        break;
      case 'js':
      case 'jsx':
        issues.push(...this.validateJavaScript(file));
        break;
      case 'json':
        issues.push(...this.validateJson(file));
        break;
    }

    // Common checks
    issues.push(...this.validateCommon(file));

    return issues;
  }

  private validateTypeScript(file: GeneratedFile): ReviewIssue[] {
    const issues: ReviewIssue[] = [];
    const content = file.content;
    const lines = content.split('\n');

    // Check for unclosed brackets/braces
    const bracketBalance = this.checkBracketBalance(content);
    if (bracketBalance.braces !== 0) {
      issues.push({
        severity: 'error',
        message: `Unbalanced curly braces: ${bracketBalance.braces > 0 ? 'missing }' : 'extra }'}`,
        file: file.path,
        code: 'SYNTAX_BRACES',
      });
    }
    if (bracketBalance.brackets !== 0) {
      issues.push({
        severity: 'error',
        message: `Unbalanced square brackets: ${bracketBalance.brackets > 0 ? 'missing ]' : 'extra ]'}`,
        file: file.path,
        code: 'SYNTAX_BRACKETS',
      });
    }
    if (bracketBalance.parens !== 0) {
      issues.push({
        severity: 'error',
        message: `Unbalanced parentheses: ${bracketBalance.parens > 0 ? 'missing )' : 'extra )'}`,
        file: file.path,
        code: 'SYNTAX_PARENS',
      });
    }

    // Check for common TypeScript issues
    lines.forEach((line, index) => {
      // Check for `any` type usage
      if (/:\s*any\b/.test(line)) {
        issues.push({
          severity: 'warning',
          message: 'Explicit `any` type usage - consider using a more specific type',
          file: file.path,
          line: index + 1,
          code: 'TS_ANY_TYPE',
        });
      }

      // Check for missing semicolons (if using semicolons)
      if (this.shouldHaveSemicolon(line) && !line.trim().endsWith(';') && !line.trim().endsWith('{') && !line.trim().endsWith(',')) {
        // This is just a warning as TypeScript allows ASI
      }

      // Check for console.log statements
      if (/console\.(log|debug|info)\s*\(/.test(line)) {
        issues.push({
          severity: 'info',
          message: 'Console statement found - remove before production',
          file: file.path,
          line: index + 1,
          code: 'DEBUG_CONSOLE',
        });
      }
    });

    return issues;
  }

  private validateJavaScript(file: GeneratedFile): ReviewIssue[] {
    // Similar to TypeScript validation
    return this.validateTypeScript(file);
  }

  private validateJson(file: GeneratedFile): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    try {
      JSON.parse(file.content);
    } catch (error) {
      issues.push({
        severity: 'error',
        message: `Invalid JSON: ${error instanceof Error ? error.message : 'parse error'}`,
        file: file.path,
        code: 'JSON_INVALID',
      });
    }

    return issues;
  }

  private validateCommon(file: GeneratedFile): ReviewIssue[] {
    const issues: ReviewIssue[] = [];
    const lines = file.content.split('\n');

    // Check for very long lines
    lines.forEach((line, index) => {
      if (line.length > 200) {
        issues.push({
          severity: 'warning',
          message: `Line exceeds 200 characters (${line.length} chars)`,
          file: file.path,
          line: index + 1,
          code: 'LINE_TOO_LONG',
        });
      }
    });

    // Check for trailing whitespace
    const trailingWhitespace = lines.filter(l => /\s+$/.test(l)).length;
    if (trailingWhitespace > 5) {
      issues.push({
        severity: 'info',
        message: `${trailingWhitespace} lines have trailing whitespace`,
        file: file.path,
        code: 'TRAILING_WHITESPACE',
      });
    }

    // Check for TODO/FIXME comments
    lines.forEach((line, index) => {
      if (/\b(TODO|FIXME|XXX|HACK)\b/i.test(line)) {
        issues.push({
          severity: 'info',
          message: 'TODO/FIXME comment found',
          file: file.path,
          line: index + 1,
          code: 'TODO_COMMENT',
        });
      }
    });

    return issues;
  }

  private checkBracketBalance(content: string): { braces: number; brackets: number; parens: number } {
    let braces = 0;
    let brackets = 0;
    let parens = 0;
    let inString = false;
    let stringChar = '';
    let escaped = false;

    for (let i = 0; i < content.length; i++) {
      const char = content[i];

      if (escaped) {
        escaped = false;
        continue;
      }

      if (char === '\\') {
        escaped = true;
        continue;
      }

      if (inString) {
        if (char === stringChar) {
          inString = false;
        }
        continue;
      }

      if (char === '"' || char === "'" || char === '`') {
        inString = true;
        stringChar = char;
        continue;
      }

      switch (char) {
        case '{': braces++; break;
        case '}': braces--; break;
        case '[': brackets++; break;
        case ']': brackets--; break;
        case '(': parens++; break;
        case ')': parens--; break;
      }
    }

    return { braces, brackets, parens };
  }

  private shouldHaveSemicolon(line: string): boolean {
    const trimmed = line.trim();
    return (
      trimmed.length > 0 &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('/*') &&
      !trimmed.startsWith('*') &&
      !trimmed.endsWith('{') &&
      !trimmed.endsWith('}') &&
      !trimmed.endsWith(',') &&
      !/^(if|else|for|while|switch|try|catch|finally|class|interface|type|enum|function|import|export)\b/.test(trimmed)
    );
  }

  private getExtension(path: string): string {
    const parts = path.split('.');
    return parts[parts.length - 1].toLowerCase();
  }
}
