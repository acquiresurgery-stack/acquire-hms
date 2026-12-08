import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

function cleanBrowserValue(value: string | undefined): string {
  return String(value || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

function getSupabaseBrowserConfig(): { url: string; key: string } {
  const customUrl = typeof window !== 'undefined' ? cleanBrowserValue(localStorage.getItem('acquire_hms_supabase_url') || '') : '';
  const customKey = typeof window !== 'undefined' ? cleanBrowserValue(localStorage.getItem('acquire_hms_supabase_anon_key') || '') : '';

  const url =
    customUrl ||
    cleanBrowserValue(import.meta.env.VITE_SUPABASE_URL) ||
    cleanBrowserValue(import.meta.env.NEXT_PUBLIC_SUPABASE_URL) ||
    'https://ukkyoxsogixnjmijmgtt.supabase.co';

  const key =
    customKey ||
    cleanBrowserValue(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    cleanBrowserValue(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    cleanBrowserValue(import.meta.env.VITE_SUPABASE_ANON_KEY) ||
    cleanBrowserValue(import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    '';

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
