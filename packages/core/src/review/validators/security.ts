import type { GeneratedFile, ReviewStepResult, ReviewIssue } from '@ender/types';

/**
 * Scans code for security vulnerabilities
 */
export class SecurityScanner {
  async validate(files: GeneratedFile[]): Promise<ReviewStepResult> {
    const issues: ReviewIssue[] = [];

    for (const file of files) {
      if (file.operation === 'delete') continue;

      const fileIssues = await this.scanFile(file);
      issues.push(...fileIssues);
    }

    return {
      step: 'security_scan',
      passed: !issues.some(i => i.severity === 'error'),
      issues,
      duration: 0,
    };
  }

  private async scanFile(file: GeneratedFile): Promise<ReviewIssue[]> {
    const issues: ReviewIssue[] = [];
    const content = file.content;
    const lines = content.split('\n');

    // Check for hardcoded secrets
    issues.push(...this.checkHardcodedSecrets(file, lines));

    // Check for SQL injection vulnerabilities
    issues.push(...this.checkSqlInjection(file, lines));

    // Check for XSS vulnerabilities
    issues.push(...this.checkXss(file, lines));

    // Check for path traversal
    issues.push(...this.checkPathTraversal(file, lines));

    // Check for insecure dependencies
    issues.push(...this.checkInsecureDependencies(file, content));

    // Check for unsafe eval/exec
    issues.push(...this.checkUnsafeExecution(file, lines));

    // Check for insecure crypto
    issues.push(...this.checkInsecureCrypto(file, content));

    return issues;
  }

  private checkHardcodedSecrets(file: GeneratedFile, lines: string[]): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    const secretPatterns = [
      { pattern: /(?:api[_-]?key|apikey)\s*[:=]\s*['"][a-zA-Z0-9]{20,}['"]/i, name: 'API key' },
      { pattern: /(?:secret|password|passwd|pwd)\s*[:=]\s*['"][^'"]{8,}['"]/i, name: 'Password/Secret' },
      { pattern: /(?:token|auth)\s*[:=]\s*['"][a-zA-Z0-9_\-.]{20,}['"]/i, name: 'Token' },
      { pattern: /(?:private[_-]?key)\s*[:=]\s*['"]-----BEGIN/i, name: 'Private key' },
      { pattern: /sk_live_[a-zA-Z0-9]{24,}/i, name: 'Stripe live key' },
      { pattern: /AIza[0-9A-Za-z\-_]{35}/i, name: 'Google API key' },
      { pattern: /ghp_[a-zA-Z0-9]{36}/i, name: 'GitHub token' },
      { pattern: /aws[_-]?(?:access[_-]?key|secret)/i, name: 'AWS credentials' },
    ];

    lines.forEach((line, index) => {
      // Skip comments
      if (line.trim().startsWith('//') || line.trim().startsWith('*')) return;
      // Skip env references
      if (line.includes('process.env') || line.includes('import.meta.env')) return;

      for (const { pattern, name } of secretPatterns) {
        if (pattern.test(line)) {
          issues.push({
            severity: 'error',
            message: `Possible hardcoded ${name} detected - use environment variables`,
            file: file.path,
            line: index + 1,
            code: 'SEC_HARDCODED_SECRET',
            suggestion: 'Move sensitive values to environment variables',
          });
        }
      }
    });

    return issues;
  }

  private checkSqlInjection(file: GeneratedFile, lines: string[]): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    const sqlPatterns = [
      /`SELECT\s+.*\$\{/i,
      /`INSERT\s+.*\$\{/i,
      /`UPDATE\s+.*\$\{/i,
      /`DELETE\s+.*\$\{/i,
      /"SELECT\s+.*"\s*\+/i,
      /'SELECT\s+.*'\s*\+/i,
    ];

    lines.forEach((line, index) => {
      for (const pattern of sqlPatterns) {
        if (pattern.test(line)) {
          issues.push({
            severity: 'error',
            message: 'Possible SQL injection vulnerability - use parameterized queries',
            file: file.path,
            line: index + 1,
            code: 'SEC_SQL_INJECTION',
            suggestion: 'Use prepared statements or query builders instead of string interpolation',
          });
        }
      }
    });

    return issues;
  }

  private checkXss(file: GeneratedFile, lines: string[]): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    const xssPatterns = [
      { pattern: /innerHTML\s*=/, name: 'innerHTML assignment' },
      { pattern: /dangerouslySetInnerHTML/, name: 'dangerouslySetInnerHTML' },
      { pattern: /document\.write\s*\(/, name: 'document.write' },
      { pattern: /eval\s*\([^)]*\$\{/, name: 'eval with interpolation' },
    ];

    lines.forEach((line, index) => {
      for (const { pattern, name } of xssPatterns) {
        if (pattern.test(line)) {
          issues.push({
            severity: 'warning',
            message: `Potential XSS vulnerability: ${name} - ensure input is sanitized`,
            file: file.path,
            line: index + 1,
            code: 'SEC_XSS',
            suggestion: 'Sanitize user input before rendering or use safe alternatives',
          });
        }
      }
    });

    return issues;
  }

  private checkPathTraversal(file: GeneratedFile, lines: string[]): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    const pathPatterns = [
      /(?:readFile|writeFile|appendFile|readdir|mkdir|rmdir|unlink)\s*\([^)]*\$\{/,
      /path\.(?:join|resolve)\s*\([^)]*\$\{/,
      /require\s*\([^)]*\$\{/,
    ];

    lines.forEach((line, index) => {
      // Skip if there's validation nearby
      const hasValidation = lines.slice(Math.max(0, index - 5), index).some(l => 
        l.includes('normalize') || l.includes('startsWith') || l.includes('includes(\'..\')')
      );
      
      if (hasValidation) return;

      for (const pattern of pathPatterns) {
        if (pattern.test(line)) {
          issues.push({
            severity: 'warning',
            message: 'Potential path traversal vulnerability - validate and sanitize paths',
            file: file.path,
            line: index + 1,
            code: 'SEC_PATH_TRAVERSAL',
            suggestion: 'Validate paths against allowed directories and normalize input',
          });
        }
      }
    });

    return issues;
  }

  private checkInsecureDependencies(file: GeneratedFile, content: string): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    // Only check package.json
    if (!file.path.endsWith('package.json')) return issues;

    const insecurePackages = [
      { name: 'request', reason: 'deprecated, use node-fetch or axios' },
      { name: 'querystring', reason: 'deprecated, use URLSearchParams' },
      { name: 'crypto-js', reason: 'consider using native crypto or Web Crypto API' },
    ];

    for (const { name, reason } of insecurePackages) {
      if (content.includes(`"${name}"`)) {
        issues.push({
          severity: 'info',
          message: `Package "${name}" - ${reason}`,
          file: file.path,
          code: 'SEC_INSECURE_DEP',
        });
      }
    }

    return issues;
  }

  private checkUnsafeExecution(file: GeneratedFile, lines: string[]): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    const unsafePatterns = [
      { pattern: /\beval\s*\(/, name: 'eval()' },
      { pattern: /new\s+Function\s*\(/, name: 'new Function()' },
      { pattern: /child_process\.exec\s*\([^)]*\$\{/, name: 'exec with interpolation' },
      { pattern: /\.exec\s*\(\s*`/, name: 'exec with template literal' },
    ];

    lines.forEach((line, index) => {
      for (const { pattern, name } of unsafePatterns) {
        if (pattern.test(line)) {
          issues.push({
            severity: 'error',
            message: `Unsafe code execution: ${name}`,
            file: file.path,
            line: index + 1,
            code: 'SEC_UNSAFE_EXEC',
            suggestion: 'Avoid dynamic code execution or use safer alternatives',
          });
        }
      }
    });

    return issues;
  }

  private checkInsecureCrypto(file: GeneratedFile, content: string): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    const insecureCrypto = [
      { pattern: /createHash\s*\(\s*['"]md5['"]/i, name: 'MD5 hash' },
      { pattern: /createHash\s*\(\s*['"]sha1['"]/i, name: 'SHA1 hash' },
      { pattern: /createCipher\s*\(/i, name: 'createCipher (deprecated)' },
      { pattern: /Math\.random\s*\(\)/, name: 'Math.random for security' },
    ];

    for (const { pattern, name } of insecureCrypto) {
      if (pattern.test(content)) {
        // Check context for Math.random
        if (name === 'Math.random for security') {
          const hasSecurityContext = /(?:token|secret|key|password|random.*id)/i.test(content);
          if (!hasSecurityContext) continue;
        }

        issues.push({
          severity: 'warning',
          message: `Potentially insecure cryptography: ${name}`,
          file: file.path,
          code: 'SEC_WEAK_CRYPTO',
          suggestion: name === 'Math.random for security' 
            ? 'Use crypto.randomBytes() or crypto.randomUUID() for security-sensitive random values'
            : 'Use stronger algorithms like SHA-256 or SHA-3',
        });
      }
    }

    return issues;
  }
}
