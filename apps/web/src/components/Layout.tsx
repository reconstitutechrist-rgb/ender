import { Outlet, Link, useLocation, useParams } from 'react-router-dom';
import { useEffect } from 'react';
import {
  Home,
  MessageSquare,
  ListTodo,
  GitBranch,
  Settings,
  LogOut,
  Plus,
  ChevronDown,
} from 'lucide-react';
import { useAuthStore } from '../stores/auth';
import { useProjectStore } from '../stores/project';
import { wsService } from '../services/websocket';

export function Layout() {
  const location = useLocation();
  const { projectId } = useParams();
  const { user, logout } = useAuthStore();
  const { projects, currentProject, fetchProjects, fetchProject } = useProjectStore();

  useEffect(() => {
    fetchProjects();
    wsService.connect();

    return () => {
      wsService.disconnect();
    };
  }, [fetchProjects]);

  useEffect(() => {
    if (projectId) {
      fetchProject(projectId);
      wsService.subscribe(projectId);

      return () => {
        wsService.unsubscribe(projectId);
      };
    }
  }, [projectId, fetchProject]);

  const isProjectRoute = location.pathname.includes('/projects/');

  const projectNavItems = [
    { path: 'chat', label: 'Chat', icon: MessageSquare },
    { path: 'tasks', label: 'Tasks', icon: ListTodo },
    { path: 'plans', label: 'Plans', icon: GitBranch },
    { path: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="flex h-screen bg-gray-950">
      {/* Sidebar */}
      <aside className="w-64 bg-gray-900 border-r border-gray-800 flex flex-col">
        {/* Logo */}
        <div className="h-16 flex items-center px-6 border-b border-gray-800">
          <Link to="/" className="flex items-center gap-2 text-xl font-bold text-white">
            <span className="text-primary-500">⚡</span>
            Ender
          </Link>
        </div>

        {/* Project selector */}
        <div className="p-4 border-b border-gray-800">
          <button className="w-full flex items-center justify-between px-3 py-2 bg-gray-800 rounded-lg hover:bg-gray-700 transition-colors">
            <span className="text-sm font-medium truncate">
              {currentProject?.name || 'Select Project'}
            </span>
            <ChevronDown className="w-4 h-4 text-gray-400" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {isProjectRoute && currentProject ? (
            <>
              {projectNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname.includes(`/${item.path}`);
                return (
                  <Link
                    key={item.path}
                    to={`/projects/${projectId}/${item.path}`}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-primary-500/20 text-primary-400'
                        : 'text-gray-400 hover:bg-gray-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="font-medium">{item.label}</span>
                  </Link>
                );
              })}
            </>
          ) : (
            <>
              <Link
                to="/"
                className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
                  location.pathname === '/'
                    ? 'bg-primary-500/20 text-primary-400'
                    : 'text-gray-400 hover:bg-gray-800 hover:text-white'
                }`}
              >
                <Home className="w-5 h-5" />
                <span className="font-medium">Dashboard</span>
              </Link>
              
              <div className="pt-4 pb-2">
                <h3 className="px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Projects
                </h3>
              </div>
              
              {projects.map((project) => (
                <Link
                  key={project.id}
                  to={`/projects/${project.id}`}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white transition-colors"
                >
                  <span className="w-2 h-2 rounded-full bg-primary-500" />
                  <span className="font-medium truncate">{project.name}</span>
                </Link>
              ))}
              
              <Link
                to="/new-project"
                className="flex items-center gap-3 px-3 py-2 rounded-lg text-gray-500 hover:bg-gray-800 hover:text-white transition-colors"
              >
                <Plus className="w-5 h-5" />
                <span className="font-medium">New Project</span>
              </Link>
            </>
          )}
        </nav>

        {/* User section */}
        <div className="p-4 border-t border-gray-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-primary-500/20 flex items-center justify-center">
                <span className="text-sm font-medium text-primary-400">
                  {user?.email?.[0]?.toUpperCase()}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">
                  {user?.email}
                </p>
              </div>
            </div>
            <button
              onClick={() => logout()}
              className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
