import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAnonKeyStorage, getSupabaseUrlStorage } from './api';

let cachedClient: SupabaseClient | null = null;

function getSupabaseBrowserConfig(): { url: string; key: string } {
  const url = getSupabaseUrlStorage() || 'https://ukkyoxsogixnjmijmgtt.supabase.co';
  const key = getSupabaseAnonKeyStorage();
  return { url, key };
}

export function getSupabaseBrowserUrl(): string {
  return getSupabaseBrowserConfig().url;
}

export function isSupabaseConfigured(): boolean {
  const { url, key } = getSupabaseBrowserConfig();
  return Boolean(url && key);
}

export function resetSupabaseClient(): void {
  cachedClient = null;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) {
    return cachedClient;
  }

  const { url, key } = getSupabaseBrowserConfig();
  if (!url || !key) {
    return null;
  }

  cachedClient = createClient(url, key, {
    db: { schema: 'public' },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });

  return cachedClient;
}
