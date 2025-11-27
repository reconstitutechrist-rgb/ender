interface FileSystemAdapter {
  readFile(path: string): Promise<string>;
}

export interface DependencyGraph {
  getDependencies(file: string): string[];
  getDependents(file: string): string[];
  getAll(): Map<string, string[]>;
}

/**
 * Builds a dependency graph from import/require statements
 */
export class DependencyGraphBuilder {
  /**
   * Build dependency graph from files
   */
  async build(
    files: Array<{ path: string; content: string }>,
    fs: FileSystemAdapter
  ): Promise<DependencyGraph> {
    const dependencies = new Map<string, Set<string>>();
    const dependents = new Map<string, Set<string>>();

    for (const file of files) {
      const deps = this.extractDependencies(file.path, file.content, files);
      
      dependencies.set(file.path, new Set(deps));

      // Build reverse index
      for (const dep of deps) {
        if (!dependents.has(dep)) {
          dependents.set(dep, new Set());
        }
        dependents.get(dep)!.add(file.path);
      }
    }

    return {
      getDependencies(file: string): string[] {
        return Array.from(dependencies.get(file) || []);
      },
      getDependents(file: string): string[] {
        return Array.from(dependents.get(file) || []);
      },
      getAll(): Map<string, string[]> {
        const result = new Map<string, string[]>();
        for (const [key, value] of dependencies) {
          result.set(key, Array.from(value));
        }
        return result;
      },
    };
  }

  private extractDependencies(
    filePath: string,
    content: string,
    allFiles: Array<{ path: string }>
  ): string[] {
    const dependencies: string[] = [];
    const fileDir = filePath.substring(0, filePath.lastIndexOf('/'));
    const allFilePaths = new Set(allFiles.map(f => f.path));

    // Match ES6 imports
    const importRegex = /import\s+(?:.*?\s+from\s+)?['"]([^'"]+)['"]/g;
    let match;

    while ((match = importRegex.exec(content)) !== null) {
      const importPath = match[1];
      const resolved = this.resolveImport(importPath, fileDir, allFilePaths);
      if (resolved) {
        dependencies.push(resolved);
      }
    }

    // Match require statements
    const requireRegex = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((match = requireRegex.exec(content)) !== null) {
      const requirePath = match[1];
      const resolved = this.resolveImport(requirePath, fileDir, allFilePaths);
      if (resolved) {
        dependencies.push(resolved);
      }
    }

    // Match dynamic imports
    const dynamicImportRegex = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((match = dynamicImportRegex.exec(content)) !== null) {
      const importPath = match[1];
      const resolved = this.resolveImport(importPath, fileDir, allFilePaths);
      if (resolved) {
        dependencies.push(resolved);
      }
    }

    return [...new Set(dependencies)];
  }

  private resolveImport(
    importPath: string,
    fromDir: string,
    allFilePaths: Set<string>
  ): string | null {
    // Skip external packages
    if (!importPath.startsWith('.') && !importPath.startsWith('/')) {
      return null;
    }

    // Resolve relative path
    let resolved: string;
    if (importPath.startsWith('./')) {
      resolved = `${fromDir}/${importPath.substring(2)}`;
    } else if (importPath.startsWith('../')) {
      const parts = fromDir.split('/');
      let upCount = 0;
      let remainingPath = importPath;
      
      while (remainingPath.startsWith('../')) {
        upCount++;
        remainingPath = remainingPath.substring(3);
      }
      
      parts.splice(-upCount);
      resolved = parts.join('/') + '/' + remainingPath;
    } else if (importPath.startsWith('/')) {
      resolved = importPath.substring(1);
    } else {
      return null;
    }

    // Try different extensions
    const extensions = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.js'];
    
    for (const ext of extensions) {
      const fullPath = resolved + ext;
      if (allFilePaths.has(fullPath)) {
        return fullPath;
      }
    }

    return null;
  }
}
