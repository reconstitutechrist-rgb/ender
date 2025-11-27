import React, { useState, useCallback } from 'react';
import { Copy, Check, FileCode } from 'lucide-react';

export interface CodeBlockProps {
  code: string;
  language?: string;
  filename?: string;
  showLineNumbers?: boolean;
  highlightLines?: number[];
  maxHeight?: string;
  copyable?: boolean;
  className?: string;
}

// Language display names
const languageNames: Record<string, string> = {
  js: 'JavaScript',
  jsx: 'JSX',
  ts: 'TypeScript',
  tsx: 'TSX',
  py: 'Python',
  rb: 'Ruby',
  go: 'Go',
  rs: 'Rust',
  java: 'Java',
  cpp: 'C++',
  c: 'C',
  cs: 'C#',
  php: 'PHP',
  swift: 'Swift',
  kt: 'Kotlin',
  sql: 'SQL',
  html: 'HTML',
  css: 'CSS',
  scss: 'SCSS',
  json: 'JSON',
  yaml: 'YAML',
  yml: 'YAML',
  md: 'Markdown',
  sh: 'Shell',
  bash: 'Bash',
  zsh: 'Zsh',
  dockerfile: 'Dockerfile',
  graphql: 'GraphQL',
  prisma: 'Prisma',
};

// Simple syntax highlighting patterns
const syntaxPatterns: Record<string, Array<{ pattern: RegExp; className: string }>> = {
  default: [
    // Strings (double and single quotes)
    { pattern: /(["'`])(?:(?!\1)[^\\]|\\.)*\1/g, className: 'text-green-600' },
    // Comments (single line)
    { pattern: /\/\/.*/g, className: 'text-gray-400 italic' },
    // Comments (multi line)
    { pattern: /\/\*[\s\S]*?\*\//g, className: 'text-gray-400 italic' },
    // Numbers
    { pattern: /\b\d+\.?\d*\b/g, className: 'text-orange-500' },
    // Keywords
    {
      pattern:
        /\b(const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|try|catch|finally|throw|new|class|extends|import|export|from|default|async|await|yield|typeof|instanceof|in|of|true|false|null|undefined|this|super)\b/g,
      className: 'text-purple-600',
    },
    // Types/Classes (capitalized words)
    { pattern: /\b[A-Z][a-zA-Z0-9]*\b/g, className: 'text-yellow-600' },
    // Functions
    { pattern: /\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*(?=\()/g, className: 'text-blue-600' },
  ],
};

function highlightSyntax(code: string, _language: string): string {
  const patterns = syntaxPatterns['default'];
  let result = code;

  // Escape HTML first
  result = result
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Apply syntax highlighting
  // Note: This is a simple implementation. For production, consider using a library like Prism or highlight.js
  if (patterns) {
    patterns.forEach(({ pattern, className }) => {
      result = result.replace(pattern, (match) => {
        // Skip if already wrapped in a span
        if (match.startsWith('<span')) return match;
        return `<span class="${className}">${match}</span>`;
      });
    });
  }

  return result;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({
  code,
  language = 'text',
  filename,
  showLineNumbers = true,
  highlightLines = [],
  maxHeight = '400px',
  copyable = true,
  className = '',
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  }, [code]);

  const lines = code.split('\n');
  const languageDisplay = languageNames[language.toLowerCase()] || language;

  return (
    <div
      className={`overflow-hidden rounded-lg border border-gray-200 bg-gray-900 ${className}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-700 bg-gray-800 px-4 py-2">
        <div className="flex items-center gap-2">
          <FileCode className="h-4 w-4 text-gray-400" />
          {filename ? (
            <span className="text-sm font-medium text-gray-200">{filename}</span>
          ) : (
            <span className="text-sm text-gray-400">{languageDisplay}</span>
          )}
        </div>
        {copyable && (
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-400 transition-colors hover:bg-gray-700 hover:text-gray-200"
            aria-label={copied ? 'Copied!' : 'Copy code'}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-green-500" />
                <span className="text-green-500">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Code content */}
      <div
        className="overflow-auto"
        style={{ maxHeight }}
      >
        <pre className="p-4 text-sm leading-relaxed">
          <code className="font-mono">
            {lines.map((line, index) => {
              const lineNumber = index + 1;
              const isHighlighted = highlightLines.includes(lineNumber);
              const highlightedLine = highlightSyntax(line || ' ', language);

              return (
                <div
                  key={index}
                  className={`flex ${
                    isHighlighted ? 'bg-yellow-500/10 -mx-4 px-4' : ''
                  }`}
                >
                  {showLineNumbers && (
                    <span
                      className="mr-4 inline-block w-8 flex-shrink-0 select-none text-right text-gray-500"
                      aria-hidden="true"
                    >
                      {lineNumber}
                    </span>
                  )}
                  <span
                    className="flex-1 text-gray-100"
                    dangerouslySetInnerHTML={{ __html: highlightedLine }}
                  />
                </div>
              );
            })}
          </code>
        </pre>
      </div>
    </div>
  );
};

CodeBlock.displayName = 'CodeBlock';
