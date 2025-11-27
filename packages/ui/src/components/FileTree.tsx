import React, { useState, useCallback } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  File,
  FileCode,
  FileJson,
  FileText,
  Image,
  FileType,
} from 'lucide-react';

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'folder';
  children?: FileTreeNode[];
  isOpen?: boolean;
}

export interface FileTreeProps {
  data: FileTreeNode[];
  onSelect?: (node: FileTreeNode) => void;
  selectedPath?: string;
  defaultExpanded?: boolean;
  showIcons?: boolean;
  className?: string;
}

interface FileTreeItemProps {
  node: FileTreeNode;
  depth: number;
  onSelect?: (node: FileTreeNode) => void;
  selectedPath?: string;
  defaultExpanded: boolean;
  showIcons: boolean;
}

// File extension to icon mapping
function getFileIcon(filename: string): React.ReactNode {
  const ext = filename.split('.').pop()?.toLowerCase();

  switch (ext) {
    case 'js':
    case 'jsx':
    case 'ts':
    case 'tsx':
    case 'py':
    case 'rb':
    case 'go':
    case 'rs':
    case 'java':
    case 'cpp':
    case 'c':
    case 'cs':
    case 'php':
    case 'swift':
    case 'kt':
      return <FileCode className="h-4 w-4 text-blue-500" />;
    case 'json':
    case 'yaml':
    case 'yml':
    case 'toml':
      return <FileJson className="h-4 w-4 text-yellow-500" />;
    case 'md':
    case 'mdx':
    case 'txt':
      return <FileText className="h-4 w-4 text-gray-500" />;
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'svg':
    case 'webp':
    case 'ico':
      return <Image className="h-4 w-4 text-purple-500" />;
    case 'css':
    case 'scss':
    case 'sass':
    case 'less':
      return <FileType className="h-4 w-4 text-pink-500" />;
    case 'html':
    case 'htm':
      return <FileCode className="h-4 w-4 text-orange-500" />;
    default:
      return <File className="h-4 w-4 text-gray-400" />;
  }
}

const FileTreeItem: React.FC<FileTreeItemProps> = ({
  node,
  depth,
  onSelect,
  selectedPath,
  defaultExpanded,
  showIcons,
}) => {
  const [isOpen, setIsOpen] = useState(node.isOpen ?? defaultExpanded);
  const isSelected = selectedPath === node.path;
  const hasChildren = node.type === 'folder' && node.children && node.children.length > 0;

  const handleClick = useCallback(() => {
    if (node.type === 'folder') {
      setIsOpen(!isOpen);
    }
    onSelect?.(node);
  }, [node, isOpen, onSelect]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        handleClick();
      }
      if (node.type === 'folder') {
        if (event.key === 'ArrowRight' && !isOpen) {
          event.preventDefault();
          setIsOpen(true);
        }
        if (event.key === 'ArrowLeft' && isOpen) {
          event.preventDefault();
          setIsOpen(false);
        }
      }
    },
    [handleClick, node.type, isOpen]
  );

  const paddingLeft = depth * 16;

  return (
    <div role="treeitem" aria-expanded={node.type === 'folder' ? isOpen : undefined}>
      <div
        className={`flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-sm transition-colors hover:bg-gray-100 ${
          isSelected ? 'bg-primary-50 text-primary-700' : 'text-gray-700'
        }`}
        style={{ paddingLeft: `${paddingLeft + 8}px` }}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="button"
        aria-label={`${node.type === 'folder' ? 'Folder' : 'File'}: ${node.name}`}
      >
        {/* Expand/collapse indicator */}
        <span className="flex h-4 w-4 items-center justify-center">
          {hasChildren ? (
            isOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-gray-400" />
            )
          ) : node.type === 'folder' ? (
            <span className="w-3.5" />
          ) : null}
        </span>

        {/* Icon */}
        {showIcons && (
          <span className="flex-shrink-0">
            {node.type === 'folder' ? (
              isOpen ? (
                <FolderOpen className="h-4 w-4 text-yellow-500" />
              ) : (
                <Folder className="h-4 w-4 text-yellow-500" />
              )
            ) : (
              getFileIcon(node.name)
            )}
          </span>
        )}

        {/* Name */}
        <span className="truncate">{node.name}</span>
      </div>

      {/* Children */}
      {hasChildren && isOpen && (
        <div role="group">
          {node.children!.map((child) => (
            <FileTreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              onSelect={onSelect}
              selectedPath={selectedPath}
              defaultExpanded={defaultExpanded}
              showIcons={showIcons}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const FileTree: React.FC<FileTreeProps> = ({
  data,
  onSelect,
  selectedPath,
  defaultExpanded = false,
  showIcons = true,
  className = '',
}) => {
  // Sort nodes: folders first, then alphabetically
  const sortedData = [...data].sort((a, b) => {
    if (a.type === 'folder' && b.type !== 'folder') return -1;
    if (a.type !== 'folder' && b.type === 'folder') return 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div
      className={`rounded-lg border border-gray-200 bg-white p-2 ${className}`}
      role="tree"
      aria-label="File tree"
    >
      {sortedData.length === 0 ? (
        <div className="px-2 py-4 text-center text-sm text-gray-500">
          No files to display
        </div>
      ) : (
        sortedData.map((node) => (
          <FileTreeItem
            key={node.path}
            node={node}
            depth={0}
            onSelect={onSelect}
            selectedPath={selectedPath}
            defaultExpanded={defaultExpanded}
            showIcons={showIcons}
          />
        ))
      )}
    </div>
  );
};

FileTree.displayName = 'FileTree';

// Helper function to build tree from flat file paths
export function buildFileTree(paths: string[]): FileTreeNode[] {
  const root: FileTreeNode[] = [];
  const nodeMap = new Map<string, FileTreeNode>();

  // Sort paths to ensure parent directories come before children
  const sortedPaths = [...paths].sort();

  for (const filePath of sortedPaths) {
    const parts = filePath.split('/').filter(Boolean);
    let currentPath = '';
    let currentLevel = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;

      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isFile = i === parts.length - 1;

      let existingNode = nodeMap.get(currentPath);

      if (!existingNode) {
        const newNode: FileTreeNode = {
          name: part,
          path: currentPath,
          type: isFile ? 'file' : 'folder',
          children: isFile ? undefined : [],
        };
        nodeMap.set(currentPath, newNode);
        currentLevel.push(newNode);
        existingNode = newNode;
      }

      if (!isFile && existingNode.children) {
        currentLevel = existingNode.children;
      }
    }
  }

  return root;
}
