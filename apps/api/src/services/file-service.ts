import { createFileSystemAdapter, type FileSystemAdapter } from '@ender/core';
import { resolve, normalize, relative, isAbsolute } from 'path';
import type { GeneratedFile } from '@ender/types';

/**
 * Security error thrown when path traversal is detected
 */
export class PathTraversalError extends Error {
  constructor(path: string) {
    super(`Path traversal attack detected: ${path}`);
    this.name = 'PathTraversalError';
  }
}

/**
 * File operation error
 */
export class FileOperationError extends Error {
  constructor(operation: string, path: string, cause?: Error) {
    super(`Failed to ${operation} file ${path}: ${cause?.message || 'Unknown error'}`);
    this.name = 'FileOperationError';
    this.cause = cause;
  }
}

/**
 * Service for handling file system operations with security measures
 */
export class FileService {
  private adapter: FileSystemAdapter;

  constructor(private projectRootPath: string) {
    // Normalize the project root path
    this.projectRootPath = normalize(resolve(projectRootPath));
    this.adapter = createFileSystemAdapter(this.projectRootPath);
  }

  /**
   * Validate that a path is within the project root (prevent path traversal)
   */
  private validatePath(filePath: string): string {
    // Resolve the path relative to project root
    const resolvedPath = isAbsolute(filePath)
      ? normalize(filePath)
      : normalize(resolve(this.projectRootPath, filePath));

    // Get relative path from project root
    const relativePath = relative(this.projectRootPath, resolvedPath);

    // Check if the path tries to escape the project root
    if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
      throw new PathTraversalError(filePath);
    }

    return relativePath;
  }

  /**
   * Read a file from the project
   */
  async readFile(filePath: string): Promise<string> {
    try {
      const validatedPath = this.validatePath(filePath);
      return await this.adapter.readFile(validatedPath);
    } catch (error) {
      if (error instanceof PathTraversalError) {
        throw error;
      }
      throw new FileOperationError('read', filePath, error as Error);
    }
  }

  /**
   * Write content to a file in the project
   */
  async writeFile(filePath: string, content: string): Promise<void> {
    try {
      const validatedPath = this.validatePath(filePath);
      await this.adapter.writeFile(validatedPath, content);
    } catch (error) {
      if (error instanceof PathTraversalError) {
        throw error;
      }
      throw new FileOperationError('write', filePath, error as Error);
    }
  }

  /**
   * List files in a directory with optional pattern
   */
  async listFiles(dirPath: string = '.', pattern?: string): Promise<string[]> {
    try {
      const validatedPath = this.validatePath(dirPath);
      return await this.adapter.listFiles(validatedPath, pattern);
    } catch (error) {
      if (error instanceof PathTraversalError) {
        throw error;
      }
      throw new FileOperationError('list', dirPath, error as Error);
    }
  }

  /**
   * Check if a file exists in the project
   */
  async fileExists(filePath: string): Promise<boolean> {
    try {
      const validatedPath = this.validatePath(filePath);
      return await this.adapter.exists(validatedPath);
    } catch (error) {
      if (error instanceof PathTraversalError) {
        throw error;
      }
      // For existence checks, return false on error rather than throwing
      return false;
    }
  }

  /**
   * Read multiple files
   */
  async readFiles(filePaths: string[]): Promise<Array<{ path: string; content: string }>> {
    const results = await Promise.allSettled(
      filePaths.map(async (path) => ({
        path,
        content: await this.readFile(path),
      }))
    );

    return results
      .filter((result): result is PromiseFulfilledResult<{ path: string; content: string }> =>
        result.status === 'fulfilled'
      )
      .map((result) => result.value);
  }

  /**
   * Apply generated file changes to the project
   */
  async applyGeneratedFiles(
    generatedFiles: GeneratedFile[]
  ): Promise<{ success: string[]; failed: Array<{ path: string; error: string }> }> {
    const success: string[] = [];
    const failed: Array<{ path: string; error: string }> = [];

    for (const file of generatedFiles) {
      try {
        await this.writeFile(file.path, file.content);
        success.push(file.path);
      } catch (error) {
        failed.push({
          path: file.path,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return { success, failed };
  }

  /**
   * Get the project root path
   */
  getProjectRoot(): string {
    return this.projectRootPath;
  }

  /**
   * Create a new FileService instance for a different project
   */
  static forProject(projectRootPath: string): FileService {
    return new FileService(projectRootPath);
  }
}
