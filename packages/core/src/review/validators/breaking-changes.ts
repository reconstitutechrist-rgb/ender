import type { GeneratedFile, ReviewStepResult, ReviewIssue } from '@ender/types';
import { createTwoFilesPatch } from 'diff';

/**
 * Detects potentially breaking changes in generated code
 */
export class BreakingChangeDetector {
  async validate(
    files: GeneratedFile[],
    existingFiles?: Map<string, string>
  ): Promise<ReviewStepResult> {
    const issues: ReviewIssue[] = [];

    for (const file of files) {
      if (file.operation === 'create') {
        // New files can't have breaking changes
        continue;
      }

      if (file.operation === 'delete') {
        issues.push(...this.checkDeletedFile(file));
        continue;
      }

      // For updates, compare with existing content
      const existingContent = existingFiles?.get(file.path);
      if (existingContent) {
        issues.push(...this.compareFiles(file, existingContent));
      } else {
        // Analyze the file standalone for potential issues
        issues.push(...this.analyzeStandalone(file));
      }
    }

    return {
      step: 'breaking_changes',
      passed: !issues.some(i => i.severity === 'error'),
      issues,
      duration: 0,
    };
  }

  private checkDeletedFile(file: GeneratedFile): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    issues.push({
      severity: 'warning',
      message: `File deletion: "${file.path}" - ensure no other files depend on it`,
      file: file.path,
      code: 'BREAK_FILE_DELETE',
      suggestion: 'Check imports in other files before deleting',
    });

    return issues;
  }

  private compareFiles(file: GeneratedFile, existingContent: string): ReviewIssue[] {
    const issues: ReviewIssue[] = [];

    // Check for removed exports
    const removedExports = this.findRemovedExports(existingContent, file.content);
    for (const exp of removedExports) {
      issues.push({
        severity: 'error',
        message: `Removed export: "${exp}" - this may break dependent files`,
        file: file.path,
        code: 'BREAK_REMOVED_EXPORT',
        suggestion: `Ensure no files import "${exp}" from this module`,
      });
    }

    // Check for changed function signatures
    const changedSignatures = this.findChangedSignatures(existingContent, file.content);
    for (const sig of changedSignatures) {
      issues.push({
        severity: 'warning',
        message: `Function signature changed: "${sig.name}" - ${sig.change}`,
        file: file.path,
        code: 'BREAK_SIGNATURE_CHANGE',
        suggestion: 'Update all call sites to match the new signature',
      });
    }

    // Check for renamed/removed types
    const removedTypes = this.findRemovedTypes(existingContent, file.content);
    for (const type of removedTypes) {
      issues.push({
        severity: 'error',
        message: `Removed type: "${type}" - this may break type checking`,
        file: file.path,
        code: 'BREAK_REMOVED_TYPE',
        suggestion: 'Ensure no files reference this type',
      });
    }

    // Check for interface changes
    const interfaceChanges = this.findInterfaceChanges(existingContent, file.content);
    for (const change of interfaceChanges) {
      issues.push({
        severity: change.severity as 'error' | 'warning',
        message: `Interface "${change.name}": ${change.description}`,
        file: file.path,
        code: 'BREAK_INTERFACE_CHANGE',
        suggestion: change.suggestion,
      });
    }

    return issues;
  }

  private analyzeStandalone(file: GeneratedFile): ReviewIssue[] {
    const issues: ReviewIssue[] = [];
    const content = file.content;

    // Check for potentially problematic patterns
    
    // Check for 'any' casts that might hide type errors
    const anyCasts = content.match(/as\s+any/g) || [];
    if (anyCasts.length > 3) {
      issues.push({
        severity: 'warning',
        message: `Multiple "as any" casts (${anyCasts.length}) - may hide type errors`,
        file: file.path,
        code: 'BREAK_TYPE_CAST',
        suggestion: 'Consider using proper type assertions or fixing the underlying type issues',
      });
    }

    // Check for non-null assertions
    const nonNullAssertions = content.match(/!\./g) || [];
    if (nonNullAssertions.length > 5) {
      issues.push({
        severity: 'info',
        message: `Multiple non-null assertions (${nonNullAssertions.length}) - may cause runtime errors`,
        file: file.path,
        code: 'BREAK_NON_NULL',
        suggestion: 'Consider proper null checking instead of assertions',
      });
    }

    return issues;
  }

  private findRemovedExports(oldContent: string, newContent: string): string[] {
    const removed: string[] = [];

    // Find named exports
    const oldExports = this.extractExports(oldContent);
    const newExports = this.extractExports(newContent);

    for (const exp of oldExports) {
      if (!newExports.includes(exp)) {
        removed.push(exp);
      }
    }

    return removed;
  }

  private extractExports(content: string): string[] {
    const exports: string[] = [];

    // Named exports: export { name1, name2 }
    const namedExportMatch = content.match(/export\s*\{([^}]+)\}/g);
    if (namedExportMatch) {
      for (const match of namedExportMatch) {
        const names = match.replace(/export\s*\{/, '').replace(/\}/, '').split(',');
        exports.push(...names.map(n => n.trim().split(/\s+as\s+/)[0].trim()));
      }
    }

    // Direct exports: export const/function/class/type/interface name
    const directExportMatch = content.match(/export\s+(?:const|let|var|function|class|type|interface|enum)\s+(\w+)/g);
    if (directExportMatch) {
      for (const match of directExportMatch) {
        const name = match.split(/\s+/).pop();
        if (name) exports.push(name);
      }
    }

    // Default export
    if (/export\s+default/.test(content)) {
      exports.push('default');
    }

    return exports;
  }

  private findChangedSignatures(oldContent: string, newContent: string): Array<{ name: string; change: string }> {
    const changes: Array<{ name: string; change: string }> = [];

    // Extract function signatures
    const oldFunctions = this.extractFunctionSignatures(oldContent);
    const newFunctions = this.extractFunctionSignatures(newContent);

    for (const [name, oldSig] of Object.entries(oldFunctions)) {
      const newSig = newFunctions[name];
      
      if (newSig) {
        // Compare parameter counts
        const oldParams = (oldSig.match(/,/g) || []).length + (oldSig.includes('(') && !oldSig.includes('()') ? 1 : 0);
        const newParams = (newSig.match(/,/g) || []).length + (newSig.includes('(') && !newSig.includes('()') ? 1 : 0);

        if (oldParams !== newParams) {
          changes.push({
            name,
            change: `parameter count changed from ${oldParams} to ${newParams}`,
          });
        }
      }
    }

    return changes;
  }

  private extractFunctionSignatures(content: string): Record<string, string> {
    const signatures: Record<string, string> = {};

    // Match function declarations and expressions
    const functionPattern = /(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*(\([^)]*\))/g;
    let match;

    while ((match = functionPattern.exec(content)) !== null) {
      signatures[match[1]] = match[2];
    }

    // Match arrow functions assigned to constants
    const arrowPattern = /(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s+)?(\([^)]*\))\s*=>/g;
    while ((match = arrowPattern.exec(content)) !== null) {
      signatures[match[1]] = match[2];
    }

    return signatures;
  }

  private findRemovedTypes(oldContent: string, newContent: string): string[] {
    const removed: string[] = [];

    const oldTypes = this.extractTypeNames(oldContent);
    const newTypes = this.extractTypeNames(newContent);

    for (const type of oldTypes) {
      if (!newTypes.includes(type)) {
        removed.push(type);
      }
    }

    return removed;
  }

  private extractTypeNames(content: string): string[] {
    const types: string[] = [];

    // Match type and interface declarations
    const typePattern = /(?:export\s+)?(?:type|interface)\s+(\w+)/g;
    let match;

    while ((match = typePattern.exec(content)) !== null) {
      types.push(match[1]);
    }

    return types;
  }

  private findInterfaceChanges(oldContent: string, newContent: string): Array<{
    name: string;
    description: string;
    severity: string;
    suggestion: string;
  }> {
    const changes: Array<{
      name: string;
      description: string;
      severity: string;
      suggestion: string;
    }> = [];

    // Extract interface definitions
    const interfacePattern = /interface\s+(\w+)\s*(?:extends\s+[^{]+)?\{([^}]+)\}/g;

    const oldInterfaces = new Map<string, string>();
    let match;
    while ((match = interfacePattern.exec(oldContent)) !== null) {
      oldInterfaces.set(match[1], match[2]);
    }

    interfacePattern.lastIndex = 0;
    while ((match = interfacePattern.exec(newContent)) !== null) {
      const name = match[1];
      const newBody = match[2];
      const oldBody = oldInterfaces.get(name);

      if (oldBody) {
        // Check for removed required properties
        const oldProps = this.extractInterfaceProperties(oldBody);
        const newProps = this.extractInterfaceProperties(newBody);

        for (const [propName, propDef] of Object.entries(oldProps)) {
          if (!newProps[propName]) {
            changes.push({
              name,
              description: `removed property "${propName}"`,
              severity: propDef.required ? 'error' : 'warning',
              suggestion: 'Ensure no code depends on this property',
            });
          } else if (oldProps[propName].required && !newProps[propName].required) {
            // Property became optional - usually not breaking
            changes.push({
              name,
              description: `property "${propName}" became optional`,
              severity: 'info',
              suggestion: 'Consider if existing code handles undefined',
            });
          }
        }

        // Check for new required properties
        for (const [propName, propDef] of Object.entries(newProps)) {
          if (!oldProps[propName] && propDef.required) {
            changes.push({
              name,
              description: `added required property "${propName}"`,
              severity: 'warning',
              suggestion: 'Ensure all implementations provide this property',
            });
          }
        }
      }
    }

    return changes;
  }

  private extractInterfaceProperties(body: string): Record<string, { required: boolean }> {
    const props: Record<string, { required: boolean }> = {};

    const lines = body.split(/[;\n]/).map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      const match = line.match(/^(\w+)(\?)?:/);
      if (match) {
        props[match[1]] = { required: !match[2] };
      }
    }

    return props;
  }
}
