import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

function getSupabaseBrowserConfig(): { url: string; key: string } {
  const customUrl = typeof window !== 'undefined' ? localStorage.getItem('acquire_hms_supabase_url') || '' : '';
  const customKey = typeof window !== 'undefined' ? localStorage.getItem('acquire_hms_supabase_anon_key') || '' : '';

  const url = (
    customUrl ||
    import.meta.env.VITE_SUPABASE_URL ||
    import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
    'https://ukkyoxsogixnjmijmgtt.supabase.co'
  ).trim();

  const key = (
    customKey ||
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  return { url, key };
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
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });

  return cachedClient;
}
