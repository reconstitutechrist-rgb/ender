import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api } from '../services/api';

interface User {
  id: string;
  email: string;
}

interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface AuthState {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, name?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  setSession: (session: Session, user: User) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      session: null,
      isLoading: true,
      isAuthenticated: false,

      login: async (email: string, password: string) => {
        const response = await api.post<{ user: User; session: Session }>('/api/auth/login', { email, password });

        set({
          user: response.user,
          session: response.session,
          isAuthenticated: true,
          isLoading: false,
        });
      },

      signup: async (email: string, password: string, name?: string) => {
        await api.post('/api/auth/signup', { email, password, name });
      },

      logout: async () => {
        try {
          await api.post('/api/auth/logout');
        } catch {
          // Ignore errors
        }
        
        set({
          user: null,
          session: null,
          isAuthenticated: false,
        });
      },

      refreshSession: async () => {
        const { session } = get();
        if (!session?.refreshToken) {
          set({ isLoading: false });
          return;
        }

        try {
          const response = await api.post<{ session: Session }>('/api/auth/refresh', {
            refreshToken: session.refreshToken,
          });

          set({
            session: response.session,
            isAuthenticated: true,
            isLoading: false,
          });
        } catch {
          set({
            user: null,
            session: null,
            isAuthenticated: false,
            isLoading: false,
          });
        }
      },

      setSession: (session: Session, user: User) => {
        set({
          user,
          session,
          isAuthenticated: true,
          isLoading: false,
        });
      },
    }),
    {
      name: 'ender-auth',
      partialize: (state) => ({
        user: state.user,
        session: state.session,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.refreshSession();
        }
      },
    }
  )
);
