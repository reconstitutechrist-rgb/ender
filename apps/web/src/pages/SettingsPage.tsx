import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Save, Users, Trash2, AlertCircle } from 'lucide-react';
import { useProjectStore } from '../stores/project';
import { api } from '../services/api';
import type { ProjectSettings, ProjectMember } from '@ender/types';

export function SettingsPage() {
  const { projectId } = useParams();
  const { currentProject, updateProject, deleteProject } = useProjectStore();
  const [settings, setSettings] = useState<ProjectSettings | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'editor' | 'viewer'>('editor');
  const [isInviting, setIsInviting] = useState(false);

  useEffect(() => {
    if (currentProject) {
      setSettings(currentProject.settings);
      loadMembers();
    }
  }, [currentProject]);

  const loadMembers = async () => {
    if (!projectId) return;
    try {
      const data = await api.get<ProjectMember[]>(`/api/projects/${projectId}/members`);
      setMembers(data);
    } catch (error) {
      console.error('Failed to load members:', error);
    }
  };

  const handleSave = async () => {
    if (!projectId || !settings) return;
    setIsSaving(true);
    try {
      await updateProject(projectId, { settings });
    } catch (error) {
      console.error('Failed to save settings:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !inviteEmail) return;
    setIsInviting(true);
    try {
      await api.post(`/api/projects/${projectId}/invitations`, {
        email: inviteEmail,
        role: inviteRole,
      });
      setInviteEmail('');
      loadMembers();
    } catch (error) {
      console.error('Failed to invite member:', error);
    } finally {
      setIsInviting(false);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!projectId) return;
    try {
      await api.delete(`/api/projects/${projectId}/members/${userId}`);
      loadMembers();
    } catch (error) {
      console.error('Failed to remove member:', error);
    }
  };

  const handleDelete = async () => {
    if (!projectId) return;
    try {
      await deleteProject(projectId);
      window.location.href = '/';
    } catch (error) {
      console.error('Failed to delete project:', error);
    }
  };

  if (!currentProject) return null;

  const canManage = currentProject.userRole === 'owner' || currentProject.userRole === 'admin';

  return (
    <div className="h-full overflow-y-auto">
      {/* Header */}
      <div className="sticky top-0 bg-gray-950 border-b border-gray-800 z-10">
        <div className="h-16 flex items-center justify-between px-6">
          <div>
            <h1 className="text-lg font-semibold text-white">Settings</h1>
            <p className="text-sm text-gray-400">{currentProject.name}</p>
          </div>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="btn-primary flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      <div className="p-6 max-w-4xl space-y-8">
        {/* General Settings */}
        <section className="card">
          <h2 className="text-lg font-semibold text-white mb-6">General</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Project Name
              </label>
              <input
                type="text"
                defaultValue={currentProject.name}
                className="input"
                disabled={!canManage}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Description
              </label>
              <textarea
                defaultValue={currentProject.description || ''}
                className="input h-24 resize-none"
                disabled={!canManage}
              />
            </div>
          </div>
        </section>

        {/* Behavior Settings */}
        <section className="card">
          <h2 className="text-lg font-semibold text-white mb-6">AI Behavior</h2>
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Verbosity
              </label>
              <select
                value={settings?.behavior?.verbosity || 'balanced'}
                onChange={(e) => setSettings(prev => prev ? ({
                  ...prev,
                  behavior: { ...prev.behavior, verbosity: e.target.value as 'concise' | 'balanced' | 'detailed' }
                }) : prev)}
                className="input"
              >
                <option value="concise">Concise - Short, concise responses</option>
                <option value="balanced">Balanced - Standard detail level</option>
                <option value="detailed">Detailed - Comprehensive explanations</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Review Strictness
              </label>
              <select
                value={settings?.behavior?.reviewStrictness || 'moderate'}
                onChange={(e) => setSettings(prev => prev ? ({
                  ...prev,
                  behavior: { ...prev.behavior, reviewStrictness: e.target.value as 'lenient' | 'moderate' | 'strict' }
                }) : prev)}
                className="input"
              >
                <option value="lenient">Lenient - Only critical issues</option>
                <option value="moderate">Moderate - Standard checks</option>
                <option value="strict">Strict - Comprehensive validation</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Coding Style
              </label>
              <select
                value={settings?.behavior?.codingStyle || 'mixed'}
                onChange={(e) => setSettings(prev => prev ? ({
                  ...prev,
                  behavior: { ...prev.behavior, codingStyle: e.target.value as 'functional' | 'mixed' | 'oop' }
                }) : prev)}
                className="input"
              >
                <option value="functional">Functional - Functional programming style</option>
                <option value="mixed">Mixed - Balanced approach</option>
                <option value="oop">OOP - Object-oriented style</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Test Generation
              </label>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setSettings(prev => prev ? ({
                    ...prev,
                    behavior: { ...prev.behavior, testGeneration: !prev.behavior.testGeneration }
                  }) : prev)}
                  className={`relative w-12 h-6 rounded-full transition-colors ${
                    settings?.behavior?.testGeneration ? 'bg-primary-500' : 'bg-gray-700'
                  }`}
                >
                  <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                    settings?.behavior?.testGeneration ? 'left-7' : 'left-1'
                  }`} />
                </button>
                <span className="text-sm text-gray-400">
                  {settings?.behavior?.testGeneration ? 'Enabled' : 'Disabled'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Context Budget */}
        <section className="card">
          <h2 className="text-lg font-semibold text-white mb-6">Context Budget</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Max Files
              </label>
              <input
                type="number"
                value={settings?.contextBudget?.maxFiles || 20}
                onChange={(e) => setSettings(prev => prev ? ({
                  ...prev,
                  contextBudget: { ...prev.contextBudget, maxFiles: parseInt(e.target.value) }
                }) : prev)}
                className="input"
                min={1}
                max={50}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Max Tokens
              </label>
              <input
                type="number"
                value={settings?.contextBudget?.maxTokens || 50000}
                onChange={(e) => setSettings(prev => prev ? ({
                  ...prev,
                  contextBudget: { ...prev.contextBudget, maxTokens: parseInt(e.target.value) }
                }) : prev)}
                className="input"
                min={1000}
                max={100000}
                step={1000}
              />
            </div>
          </div>
        </section>

        {/* Custom Rules */}
        <section className="card">
          <h2 className="text-lg font-semibold text-white mb-6">Custom Rules</h2>
          <p className="text-sm text-gray-400 mb-4">
            Add custom rules that Ender should follow when generating code for this project.
          </p>
          <textarea
            value={settings?.customRules?.join('\n') || ''}
            onChange={(e) => setSettings(prev => prev ? ({
              ...prev,
              customRules: e.target.value.split('\n').filter(Boolean)
            }) : prev)}
            className="input h-40 resize-none font-mono text-sm"
            placeholder="One rule per line, e.g.:
Always use TypeScript strict mode
Prefer functional components over class components
Use Tailwind CSS for styling"
          />
        </section>

        {/* Team Members */}
        {canManage && (
          <section className="card">
            <h2 className="text-lg font-semibold text-white mb-6 flex items-center gap-2">
              <Users className="w-5 h-5" />
              Team Members
            </h2>
            
            {/* Invite form */}
            <form onSubmit={handleInvite} className="flex gap-3 mb-6">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Email address"
                className="input flex-1"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as any)}
                className="input w-32"
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="submit"
                disabled={isInviting || !inviteEmail}
                className="btn-primary"
              >
                {isInviting ? 'Inviting...' : 'Invite'}
              </button>
            </form>

            {/* Members list */}
            <div className="space-y-3">
              {members.map((member) => (
                <div key={member.userId} className="flex items-center justify-between p-3 bg-gray-800 rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary-500/20 flex items-center justify-center">
                      <span className="text-sm font-medium text-primary-400">
                        {member.userId[0]?.toUpperCase()}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white">{member.userId}</p>
                      <p className="text-xs text-gray-500 capitalize">{member.role}</p>
                    </div>
                  </div>
                  {member.role !== 'owner' && currentProject.userRole === 'owner' && (
                    <button
                      onClick={() => handleRemoveMember(member.userId)}
                      className="p-2 text-gray-400 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Danger Zone */}
        {currentProject.userRole === 'owner' && (
          <section className="card border-red-500/30">
            <h2 className="text-lg font-semibold text-red-400 mb-6 flex items-center gap-2">
              <AlertCircle className="w-5 h-5" />
              Danger Zone
            </h2>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-white">Delete Project</p>
                <p className="text-sm text-gray-400">
                  Permanently delete this project and all associated data
                </p>
              </div>
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="btn-danger"
              >
                Delete Project
              </button>
            </div>
          </section>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="card w-full max-w-md mx-4">
            <h2 className="text-xl font-semibold text-white mb-4">Delete Project?</h2>
            <p className="text-gray-400 mb-6">
              This action cannot be undone. All tasks, plans, conversations, and memory will be permanently deleted.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                className="btn-danger flex-1"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
