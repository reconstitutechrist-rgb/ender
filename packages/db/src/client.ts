import { createClient as createSupabaseClient, SupabaseClient as SupabaseClientType } from '@supabase/supabase-js';

export type SupabaseClient = SupabaseClientType;

let clientInstance: SupabaseClient | null = null;

interface ClientOptions {
  supabaseUrl: string;
  supabaseKey: string;
  options?: {
    auth?: {
      persistSession?: boolean;
      autoRefreshToken?: boolean;
    };
  };
}

/**
 * Create a new Supabase client instance
 */
export function createClient(config: ClientOptions): SupabaseClient {
  const { supabaseUrl, supabaseKey, options } = config;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Supabase URL and key are required');
  }

  const client = createSupabaseClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: options?.auth?.persistSession ?? true,
      autoRefreshToken: options?.auth?.autoRefreshToken ?? true,
    },
  });

  clientInstance = client;
  return client;
}

/**
 * Get the existing Supabase client instance
 * Throws if no client has been created
 */
export function getClient(): SupabaseClient {
  if (!clientInstance) {
    throw new Error('Supabase client not initialized. Call createClient() first.');
  }
  return clientInstance;
}

/**
 * Create a Supabase client for server-side operations
 * Uses the service role key for elevated permissions
 */
export function createServiceClient(config: {
  supabaseUrl: string;
  serviceRoleKey: string;
}): SupabaseClient {
  const { supabaseUrl, serviceRoleKey } = config;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase URL and service role key are required');
  }

  return createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
