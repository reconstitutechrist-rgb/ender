import { Outlet } from 'react-router-dom';
import { useProjectStore } from '../stores/project';

export function ProjectPage() {
  const { currentProject, isLoading } = useProjectStore();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  if (!currentProject) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-gray-400">Project not found</p>
      </div>
    );
  }

  return <Outlet />;
}
