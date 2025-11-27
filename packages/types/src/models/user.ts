// User types
export interface User {
  id: string;
  email: string;
  fullName?: string;
  avatarUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserApiKey {
  id: string;
  userId: string;
  provider: 'anthropic';
  keyHint: string;
  createdAt: Date;
  updatedAt: Date;
}

// Auth types
export interface AuthSession {
  user: User;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}

export type AuthProvider = 'email' | 'github' | 'google';
