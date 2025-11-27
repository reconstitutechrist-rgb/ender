import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import {
  GitBranch,
  Plus,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Clock,
  Play,
  XCircle,
  FileCode,
  Loader2,
} from 'lucide-react';
import { useProjectStore } from '../stores/project';
import { api } from '../services/api';
import type { ImplementationPlan, Phase, PlanStatus } from '@ender/types';

const statusConfig: Record<PlanStatus, { color: string; bgColor: string; label: string }> = {
  draft: { color: 'text-gray-400', bgColor: 'bg-gray-500/20', label: 'Draft' },
  pending_approval: { color: 'text-yellow-400', bgColor: 'bg-yellow-500/20', label: 'Pending Approval' },
  approved: { color: 'text-green-400', bgColor: 'bg-green-500/20', label: 'Approved' },
  in_progress: { color: 'text-blue-400', bgColor: 'bg-blue-500/20', label: 'In Progress' },
  completed: { color: 'text-green-400', bgColor: 'bg-green-500/20', label: 'Completed' },
  cancelled: { color: 'text-gray-400', bgColor: 'bg-gray-500/20', label: 'Cancelled' },
};

export function PlansPage() {
  const { projectId } = useParams();
  const { currentProject } = useProjectStore();
  const [plans, setPlans] = useState<ImplementationPlan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedPlans, setExpandedPlans] = useState<Set<string>>(new Set());
  const [showCreatePlan, setShowCreatePlan] = useState(false);
  const [newPlanRequest, setNewPlanRequest] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    if (projectId) {
      loadPlans();
    }
  }, [projectId]);

  const loadPlans = async () => {
    setIsLoading(true);
    try {
      const data = await api.get<ImplementationPlan[]>(`/api/plans?projectId=${projectId}`);
      setPlans(data);
    } catch (error) {
      console.error('Failed to load plans:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlanRequest.trim() || !projectId) return;

    setIsGenerating(true);
    try {
      const result = await api.post<{ plan: any }>('/api/agent/plan', {
        projectId,
        request: newPlanRequest,
      });

      // Create the plan from the generated result
      await api.post('/api/plans', {
        projectId,
        title: result.plan.title,
        description: result.plan.description,
        phases: result.plan.phases.map((p: any) => ({
          title: p.title,
          description: p.description,
          filesAffected: p.filesAffected || [],
        })),
      });

      setNewPlanRequest('');
      setShowCreatePlan(false);
      loadPlans();
    } catch (error) {
      console.error('Failed to generate plan:', error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApprove = async (planId: string) => {
    try {
      await api.post(`/api/plans/${planId}/approve`);
      loadPlans();
    } catch (error) {
      console.error('Failed to approve plan:', error);
    }
  };

  const handleReject = async (planId: string) => {
    try {
      await api.post(`/api/plans/${planId}/reject`);
      loadPlans();
    } catch (error) {
      console.error('Failed to reject plan:', error);
    }
  };

  const handleExecute = async (planId: string) => {
    try {
      await api.post(`/api/plans/${planId}/execute`);
      loadPlans();
    } catch (error) {
      console.error('Failed to execute plan:', error);
    }
  };

  const toggleExpanded = (planId: string) => {
    setExpandedPlans(prev => {
      const next = new Set(prev);
      if (next.has(planId)) {
        next.delete(planId);
      } else {
        next.add(planId);
      }
      return next;
    });
  };

  return (
    <div className="h-full overflow-y-auto">
      {/* Header */}
      <div className="sticky top-0 bg-gray-950 border-b border-gray-800 z-10">
        <div className="h-16 flex items-center justify-between px-6">
          <div>
            <h1 className="text-lg font-semibold text-white">Implementation Plans</h1>
            <p className="text-sm text-gray-400">{currentProject?.name}</p>
          </div>
          <button
            onClick={() => setShowCreatePlan(true)}
            className="btn-primary flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            New Plan
          </button>
        </div>
      </div>

      <div className="p-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500"></div>
          </div>
        ) : plans.length === 0 ? (
          <div className="text-center py-12">
            <GitBranch className="w-12 h-12 text-gray-600 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-white mb-2">No plans yet</h3>
            <p className="text-gray-400 mb-6">Create an implementation plan to break down complex features into phases</p>
            <button
              onClick={() => setShowCreatePlan(true)}
              className="btn-primary"
            >
              Create Plan
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {plans.map(plan => (
              <PlanCard
                key={plan.id}
                plan={plan}
                expanded={expandedPlans.has(plan.id)}
                onToggle={() => toggleExpanded(plan.id)}
                onApprove={() => handleApprove(plan.id)}
                onReject={() => handleReject(plan.id)}
                onExecute={() => handleExecute(plan.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Create Plan Modal */}
      {showCreatePlan && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="card w-full max-w-2xl mx-4">
            <h2 className="text-xl font-semibold text-white mb-2">Create Implementation Plan</h2>
            <p className="text-gray-400 mb-6">
              Describe what you want to build and Ender will create a phased implementation plan.
            </p>
            <form onSubmit={handleGeneratePlan}>
              <textarea
                value={newPlanRequest}
                onChange={(e) => setNewPlanRequest(e.target.value)}
                placeholder="Describe the feature or implementation you want to plan..."
                className="input h-40 resize-none mb-6"
                required
              />
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreatePlan(false)}
                  className="btn-secondary flex-1"
                  disabled={isGenerating}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isGenerating || !newPlanRequest.trim()}
                  className="btn-primary flex-1 flex items-center justify-center gap-2"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    'Generate Plan'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function PlanCard({
  plan,
  expanded,
  onToggle,
  onApprove,
  onReject,
  onExecute,
}: {
  plan: ImplementationPlan;
  expanded: boolean;
  onToggle: () => void;
  onApprove: () => void;
  onReject: () => void;
  onExecute: () => void;
}) {
  const status = statusConfig[plan.status];
  const completedPhases = plan.phases.filter((p: Phase) => p.status === 'completed').length;
  const progress = (completedPhases / plan.phases.length) * 100;

  return (
    <div className="card">
      <div className="flex items-start gap-4">
        <button
          onClick={onToggle}
          className="p-1 text-gray-400 hover:text-white transition-colors mt-1"
        >
          {expanded ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-2">
            <h3 className="font-semibold text-white">{plan.title}</h3>
            <span className={`badge ${status.bgColor} ${status.color}`}>
              {status.label}
            </span>
          </div>
          {plan.description && (
            <p className="text-sm text-gray-400 mb-3">{plan.description}</p>
          )}
          
          {/* Progress bar */}
          <div className="flex items-center gap-4">
            <div className="flex-1 h-2 bg-gray-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-primary-500 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="text-sm text-gray-400">
              {completedPhases}/{plan.phases.length} phases
            </span>
          </div>

          {/* Expanded content */}
          {expanded && (
            <div className="mt-6 space-y-4">
              {plan.phases.map((phase: Phase, index: number) => (
                <PhaseCard key={index} phase={phase} index={index} isCurrent={plan.currentPhase === phase.number} />
              ))}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {plan.status === 'pending_approval' && (
            <>
              <button onClick={onApprove} className="btn-primary text-sm py-1.5 px-4">
                Approve
              </button>
              <button onClick={onReject} className="btn-secondary text-sm py-1.5 px-4">
                Reject
              </button>
            </>
          )}
          {plan.status === 'approved' && (
            <button onClick={onExecute} className="btn-primary text-sm py-1.5 px-4 flex items-center gap-2">
              <Play className="w-4 h-4" />
              Execute
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function PhaseCard({ phase, index, isCurrent }: { phase: Phase; index: number; isCurrent: boolean }) {
  const getPhaseIcon = () => {
    switch (phase.status) {
      case 'completed':
        return <CheckCircle2 className="w-5 h-5 text-green-400" />;
      case 'in_progress':
        return <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />;
      case 'failed':
        return <XCircle className="w-5 h-5 text-red-400" />;
      default:
        return <Clock className="w-5 h-5 text-gray-500" />;
    }
  };

  return (
    <div className={`p-4 rounded-lg border ${
      isCurrent ? 'border-primary-500 bg-primary-500/10' : 'border-gray-800 bg-gray-900'
    }`}>
      <div className="flex items-start gap-3">
        {getPhaseIcon()}
        <div className="flex-1">
          <h4 className="font-medium text-white">
            Phase {index + 1}: {phase.title}
          </h4>
          <p className="text-sm text-gray-400 mt-1">{phase.description}</p>
          {phase.filesAffected && phase.filesAffected.length > 0 && (
            <div className="flex items-center gap-2 mt-3">
              <FileCode className="w-4 h-4 text-gray-500" />
              <span className="text-xs text-gray-500">
                {phase.filesAffected.length} file{phase.filesAffected.length !== 1 ? 's' : ''}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
