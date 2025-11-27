import ignore, { Ignore } from 'ignore';

/**
 * Handles .enderignore file patterns
 */
export class EnderIgnore {
  private ig: Ignore;
  private loaded: boolean = false;

  constructor() {
    this.ig = ignore();
    this.addDefaults();
  }

  /**
   * Load patterns from .enderignore content
   */
  load(content: string): void {
    const lines = content.split('\n').filter(line => {
      const trimmed = line.trim();
      return trimmed && !trimmed.startsWith('#');
    });

    this.ig.add(lines);
    this.loaded = true;
  }

  /**
   * Check if a path should be ignored
   */
  isIgnored(path: string): boolean {
    // Normalize path
    const normalized = path.replace(/\\/g, '/');
    return this.ig.ignores(normalized);
  }

  /**
   * Filter an array of paths
   */
  filter(paths: string[]): string[] {
    return paths.filter(p => !this.isIgnored(p));
  }

  /**
   * Check if custom patterns were loaded
   */
  hasCustomPatterns(): boolean {
    return this.loaded;
  }

  /**
   * Add default ignore patterns
   */
  private addDefaults(): void {
    this.ig.add([
      // Dependencies
      'node_modules',
      '.pnpm-store',
      'vendor',

      // Build outputs
      'dist',
      'build',
      '.next',
      'out',
      '.output',
      '.nuxt',

      // Environment
      '.env',
      '.env.local',
      '.env.*.local',

      // IDE
      '.vscode',
      '.idea',
      '*.swp',
      '*.swo',

      // OS
      '.DS_Store',
      'Thumbs.db',

      // Logs
      '*.log',
      'npm-debug.log*',
      'pnpm-debug.log*',

      // Testing
      'coverage',
      '.nyc_output',

      // Package managers
      'package-lock.json',
      'pnpm-lock.yaml',
      'yarn.lock',

      // Git
      '.git',

      // Cache
      '.turbo',
      '.cache',
      '*.tsbuildinfo',

      // Generated
      '*.generated.*',
      '*.d.ts',

      // Large files
      '*.min.js',
      '*.min.css',
      '*.map',
    ]);
  }

  /**
   * Generate default .enderignore content
   */
  static generateDefault(): string {
    return `# Ender Ignore File
# Files and directories matching these patterns will be excluded from context

# Dependencies
node_modules/
.pnpm-store/

# Build outputs
dist/
build/
.next/
out/

# Environment files
.env
.env.local
.env.*.local

# IDE files
.vscode/
.idea/

# OS files
.DS_Store
Thumbs.db

# Logs
*.log

# Testing
coverage/

# Git
.git/

# Cache
.turbo/
.cache/
*.tsbuildinfo

# Generated files
*.generated.*
*.min.js
*.min.css
*.map

# Add your custom patterns below
`;
  }
}
