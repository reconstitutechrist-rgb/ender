import { create } from 'zustand';
import type { Project, ProjectRole } from '@ender/types';
import { api } from '../services/api';

interface ProjectWithRole extends Project {
  userRole: ProjectRole;
}

interface ProjectState {
  projects: ProjectWithRole[];
  currentProject: ProjectWithRole | null;
  isLoading: boolean;
  error: string | null;

  fetchProjects: () => Promise<void>;
  fetchProject: (id: string) => Promise<void>;
  createProject: (data: {
    name: string;
    description?: string;
    techStack: string[];
    rootPath?: string;
  }) => Promise<Project>;
  updateProject: (id: string, data: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  setCurrentProject: (project: ProjectWithRole | null) => void;
}

export const useProjectStore = create<ProjectState>((set) => ({
  projects: [],
  currentProject: null,
  isLoading: false,
  error: null,

  fetchProjects: async () => {
    set({ isLoading: true, error: null });
    try {
      const projects = await api.get<ProjectWithRole[]>('/api/projects');
      set({ projects, isLoading: false });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to fetch projects',
        isLoading: false,
      });
    }
  },

  fetchProject: async (id: string) => {
    set({ isLoading: true, error: null });
    try {
      const project = await api.get<ProjectWithRole>(`/api/projects/${id}`);
      set({ currentProject: project, isLoading: false });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to fetch project',
        isLoading: false,
      });
    }
  },

  createProject: async (data) => {
    const project = await api.post<Project>('/api/projects', data);

    set((state) => ({
      projects: [...state.projects, { ...project, userRole: 'owner' as ProjectRole }],
    }));

    return project;
  },

  updateProject: async (id, data) => {
    const updated = await api.put<Project>(`/api/projects/${id}`, data);

    set((state) => ({
      projects: state.projects.map((p) =>
        p.id === id ? { ...p, ...updated } : p
      ),
      currentProject:
        state.currentProject?.id === id
          ? { ...state.currentProject, ...updated }
          : state.currentProject,
    }));
  },

  deleteProject: async (id) => {
    await api.delete(`/api/projects/${id}`);
    
    set((state) => ({
      projects: state.projects.filter((p) => p.id !== id),
      currentProject:
        state.currentProject?.id === id ? null : state.currentProject,
    }));
  },

  setCurrentProject: (project) => {
    set({ currentProject: project });
  },
}));
