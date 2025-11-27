import { readFile, writeFile, access, constants } from 'fs/promises';
import { resolve, join, isAbsolute, normalize } from 'path';
import fg from 'fast-glob';

/**
 * Interface for file system operations
 */
export interface FileSystemAdapter {
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  listFiles(dir: string, pattern?: string): Promise<string[]>;
  exists(path: string): Promise<boolean>;
}

/**
 * Node.js implementation of FileSystemAdapter
 */
export class NodeFileSystemAdapter implements FileSystemAdapter {
  constructor(private baseDir?: string) {}

  /**
   * Resolve path relative to base directory if set
   */
  private resolvePath(path: string): string {
    if (!this.baseDir) {
      return isAbsolute(path) ? normalize(path) : resolve(process.cwd(), path);
    }

    if (isAbsolute(path)) {
      return normalize(path);
    }

    return normalize(join(this.baseDir, path));
  }

  /**
   * Read file contents as UTF-8 string
   */
  async readFile(path: string): Promise<string> {
    try {
      const resolvedPath = this.resolvePath(path);
      const content = await readFile(resolvedPath, 'utf-8');
      return content;
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to read file ${path}: ${error.message}`);
      }
      throw new Error(`Failed to read file ${path}: Unknown error`);
    }
  }

  /**
   * Write content to file
   */
  async writeFile(path: string, content: string): Promise<void> {
    try {
      const resolvedPath = this.resolvePath(path);
      await writeFile(resolvedPath, content, 'utf-8');
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to write file ${path}: ${error.message}`);
      }
      throw new Error(`Failed to write file ${path}: Unknown error`);
    }
  }

  /**
   * List files in directory matching optional glob pattern
   */
  async listFiles(dir: string, pattern?: string): Promise<string[]> {
    try {
      const resolvedDir = this.resolvePath(dir);

      // Default pattern matches common source files if not specified
      const globPattern = pattern || '**/*.{ts,tsx,js,jsx,json,md}';

      // Combine directory with pattern
      const fullPattern = join(resolvedDir, globPattern).replace(/\\/g, '/');

      // Use fast-glob to find matching files
      const files = await fg(fullPattern, {
        dot: false,
        onlyFiles: true,
        absolute: false,
        cwd: resolvedDir,
        ignore: [
          '**/node_modules/**',
          '**/dist/**',
          '**/build/**',
          '**/.git/**',
          '**/coverage/**',
          '**/.next/**',
          '**/.turbo/**',
        ],
      });

      // Return paths relative to the base directory or as absolute paths
      return files.map(file => {
        const fullPath = join(resolvedDir, file);
        return this.baseDir
          ? normalize(fullPath).replace(normalize(this.baseDir) + '\\', '').replace(/\\/g, '/')
          : normalize(fullPath).replace(/\\/g, '/');
      });
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to list files in ${dir}: ${error.message}`);
      }
      throw new Error(`Failed to list files in ${dir}: Unknown error`);
    }
  }

  /**
   * Check if file or directory exists
   */
  async exists(path: string): Promise<boolean> {
    try {
      const resolvedPath = this.resolvePath(path);
      await access(resolvedPath, constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Create a new file system adapter with optional base directory
 */
export function createFileSystemAdapter(baseDir?: string): FileSystemAdapter {
  return new NodeFileSystemAdapter(baseDir);
}
