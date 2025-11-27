import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import {
  ListTodo,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Play,
  RotateCcw,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useProjectStore } from '../stores/project';
import { api } from '../services/api';
import type { Task, TaskStatus, TaskType } from '@ender/types';

const statusConfig: Record<TaskStatus, { icon: typeof Clock; color: string; label: string }> = {
  queued: { icon: Clock, color: 'text-gray-400', label: 'Queued' },
  estimating: { icon: Clock, color: 'text-blue-400', label: 'Estimating' },
  pending_approval: { icon: AlertCircle, color: 'text-yellow-400', label: 'Pending Approval' },
  running: { icon: Play, color: 'text-blue-400', label: 'Running' },
  reviewing: { icon: AlertCircle, color: 'text-purple-400', label: 'Reviewing' },
  completed: { icon: CheckCircle2, color: 'text-green-400', label: 'Completed' },
  failed: { icon: XCircle, color: 'text-red-400', label: 'Failed' },
  cancelled: { icon: XCircle, color: 'text-gray-400', label: 'Cancelled' },
};

const typeLabels: Record<TaskType, string> = {
  chat_request: 'Chat',
  implementation: 'Implementation',
  phase: 'Phase',
  review: 'Review',
  suggestion: 'Suggestion',
  documentation: 'Documentation',
};

export function TasksPage() {
  const { projectId } = useParams();
  const { currentProject } = useProjectStore();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<TaskStatus | 'all'>('all');
  const [expandedTasks, setExpandedTasks] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (projectId) {
      loadTasks();
    }
  }, [projectId, filter]);

  const loadTasks = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ projectId: projectId! });
      if (filter !== 'all') {
        params.append('status', filter);
      }
      const data = await api.get<Task[]>(`/api/tasks?${params}`);
      setTasks(data);
    } catch (error) {
      console.error('Failed to load tasks:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApprove = async (taskId: string, approved: boolean) => {
    try {
      await api.post(`/api/tasks/${taskId}/approval`, { approved });
      loadTasks();
    } catch (error) {
      console.error('Failed to update task:', error);
    }
  };

  const handleCancel = async (taskId: string) => {
    try {
      await api.post(`/api/tasks/${taskId}/cancel`);
      loadTasks();
    } catch (error) {
      console.error('Failed to cancel task:', error);
    }
  };

  const handleExecute = async (taskId: string) => {
    try {
      await api.post('/api/agent/execute', { taskId });
      loadTasks();
    } catch (error) {
      console.error('Failed to execute task:', error);
    }
  };

  const toggleExpanded = (taskId: string) => {
    setExpandedTasks(prev => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  };

  const groupedTasks = {
    active: tasks.filter(t => ['running', 'reviewing', 'estimating'].includes(t.status)),
    pending: tasks.filter(t => ['queued', 'pending_approval'].includes(t.status)),
    completed: tasks.filter(t => ['completed', 'failed', 'cancelled'].includes(t.status)),
  };

  return (
    <div className="h-full overflow-y-auto">
      {/* Header */}
      <div className="sticky top-0 bg-gray-950 border-b border-gray-800 z-10">
        <div className="h-16 flex items-center justify-between px-6">
          <div>
            <h1 className="text-lg font-semibold text-white">Tasks</h1>
            <p className="text-sm text-gray-400">{currentProject?.name}</p>
          </div>
          <div className="flex items-center gap-4">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as TaskStatus | 'all')}
              className="px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm text-gray-100 focus:outline-none focus:border-primary-500"
            >
              <option value="all">All Status</option>
              {Object.entries(statusConfig).map(([status, { label }]) => (
                <option key={status} value={status}>{label}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-8">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500"></div>
          </div>
        ) : tasks.length === 0 ? (
          <div className="text-center py-12">
            <ListTodo className="w-12 h-12 text-gray-600 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-white mb-2">No tasks yet</h3>
            <p className="text-gray-400">Tasks will appear here when you start conversations or create plans</p>
          </div>
        ) : (
          <>
            {/* Active Tasks */}
            {groupedTasks.active.length > 0 && (
              <TaskGroup title="Active" tasks={groupedTasks.active} expandedTasks={expandedTasks} toggleExpanded={toggleExpanded} onApprove={handleApprove} onCancel={handleCancel} onExecute={handleExecute} />
            )}

            {/* Pending Tasks */}
            {groupedTasks.pending.length > 0 && (
              <TaskGroup title="Pending" tasks={groupedTasks.pending} expandedTasks={expandedTasks} toggleExpanded={toggleExpanded} onApprove={handleApprove} onCancel={handleCancel} onExecute={handleExecute} />
            )}

            {/* Completed Tasks */}
            {groupedTasks.completed.length > 0 && (
              <TaskGroup title="Completed" tasks={groupedTasks.completed} expandedTasks={expandedTasks} toggleExpanded={toggleExpanded} onApprove={handleApprove} onCancel={handleCancel} onExecute={handleExecute} defaultCollapsed />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function TaskGroup({
  title,
  tasks,
  expandedTasks,
  toggleExpanded,
  onApprove,
  onCancel,
  onExecute,
  defaultCollapsed = false,
}: {
  title: string;
  tasks: Task[];
  expandedTasks: Set<string>;
  toggleExpanded: (id: string) => void;
  onApprove: (id: string, approved: boolean) => void;
  onCancel: (id: string) => void;
  onExecute: (id: string) => void;
  defaultCollapsed?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  return (
    <div>
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="flex items-center gap-2 mb-4 text-gray-400 hover:text-white transition-colors"
      >
        {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        <span className="font-medium">{title}</span>
        <span className="text-sm">({tasks.length})</span>
      </button>
      {!collapsed && (
        <div className="space-y-3">
          {tasks.map(task => (
            <TaskCard
              key={task.id}
              task={task}
              expanded={expandedTasks.has(task.id)}
              onToggle={() => toggleExpanded(task.id)}
              onApprove={onApprove}
              onCancel={onCancel}
              onExecute={onExecute}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TaskCard({
  task,
  expanded,
  onToggle,
  onApprove,
  onCancel,
  onExecute,
}: {
  task: Task;
  expanded: boolean;
  onToggle: () => void;
  onApprove: (id: string, approved: boolean) => void;
  onCancel: (id: string) => void;
  onExecute: (id: string) => void;
}) {
  const status = statusConfig[task.status];
  const StatusIcon = status.icon;

  return (
    <div className="card">
      <div className="flex items-start gap-4">
        <button
          onClick={onToggle}
          className="p-1 text-gray-400 hover:text-white transition-colors mt-1"
        >
          {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-2">
            <StatusIcon className={`w-4 h-4 ${status.color}`} />
            <h3 className="font-medium text-white truncate">{task.title}</h3>
            <span className="badge-gray">{typeLabels[task.type]}</span>
          </div>
          {task.description && !expanded && (
            <p className="text-sm text-gray-400 truncate">{task.description}</p>
          )}
          {expanded && (
            <div className="mt-4 space-y-4">
              {task.description && (
                <p className="text-sm text-gray-300">{task.description}</p>
              )}
              {task.filesAffected && task.filesAffected.length > 0 && (
                <div>
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-2">Files Affected</h4>
                  <div className="flex flex-wrap gap-2">
                    {task.filesAffected.map(file => (
                      <span key={file} className="px-2 py-1 text-xs bg-gray-800 text-gray-300 rounded font-mono">
                        {file}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {task.output && (
                <div>
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-2">Output</h4>
                  <pre className="text-sm text-gray-300 bg-gray-800 rounded-lg p-4 overflow-x-auto">
                    {typeof task.output === 'string' ? task.output : JSON.stringify(task.output, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {task.status === 'pending_approval' && (
            <>
              <button
                onClick={() => onApprove(task.id, true)}
                className="btn-primary text-sm py-1 px-3"
              >
                Approve
              </button>
              <button
                onClick={() => onApprove(task.id, false)}
                className="btn-secondary text-sm py-1 px-3"
              >
                Reject
              </button>
            </>
          )}
          {task.status === 'queued' && (
            <button
              onClick={() => onExecute(task.id)}
              className="btn-primary text-sm py-1 px-3 flex items-center gap-1"
            >
              <Play className="w-3 h-3" />
              Execute
            </button>
          )}
          {['queued', 'pending_approval'].includes(task.status) && (
            <button
              onClick={() => onCancel(task.id)}
              className="btn-ghost text-sm py-1 px-3"
            >
              Cancel
            </button>
          )}
          {task.status === 'failed' && (
            <button
              onClick={() => onExecute(task.id)}
              className="btn-secondary text-sm py-1 px-3 flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
