import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;
let cachedPublicServerClient: SupabaseClient | null = null;

function resolveSupabaseUrl(): string {
  return (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    'https://ukkyoxsogixnjmijmgtt.supabase.co'
  ).trim();
}

function resolveSupabaseServiceKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
}

function resolveSupabaseAnonKey(): string {
  return (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (cachedAdminClient) {
    return cachedAdminClient;
  }

  const url = resolveSupabaseUrl();
  const serviceKey = resolveSupabaseServiceKey();
  if (!url || !serviceKey) {
    return null;
  }

  cachedAdminClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedAdminClient;
}

export function getSupabasePublicServerClient(): SupabaseClient | null {
  if (cachedPublicServerClient) {
    return cachedPublicServerClient;
  }

  const url = resolveSupabaseUrl();
  const anonKey = resolveSupabaseAnonKey();
  if (!url || !anonKey) {
    return null;
  }

  cachedPublicServerClient = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedPublicServerClient;
}

export function resolveSupabaseClientFromHeaders(reqHeaders?: any): SupabaseClient | null {
  const urlHeader = reqHeaders?.['x-supabase-url'] || reqHeaders?.['X-Supabase-Url'];
  const keyHeader = reqHeaders?.['x-supabase-anon-key'] || reqHeaders?.['X-Supabase-Anon-Key'];

  const url = (
    (Array.isArray(urlHeader) ? urlHeader[0] : urlHeader) ||
    resolveSupabaseUrl()
  ).trim();

  const key = (
    (Array.isArray(keyHeader) ? keyHeader[0] : keyHeader) ||
    resolveSupabaseServiceKey() ||
    resolveSupabaseAnonKey() ||
    ''
  ).trim();

  if (!url || !key) {
    return getSupabaseAdminClient() || getSupabasePublicServerClient();
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createStatelessSupabaseAuthClient(preferServiceKey = false): SupabaseClient | null {
  const url = resolveSupabaseUrl();
  const key = preferServiceKey
    ? resolveSupabaseServiceKey() || resolveSupabaseAnonKey()
    : resolveSupabaseAnonKey() || resolveSupabaseServiceKey();
  if (!url || !key) {
    return null;
  }
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseUserScopedClient(accessToken: string): SupabaseClient | null {
  const url = resolveSupabaseUrl();
  const anonKey = resolveSupabaseAnonKey();
  if (!url || !anonKey || !accessToken) {
    return null;
  }
  return createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function getPostgresConnectionString(options?: { pooling?: boolean }): string {
  const usePooling = options?.pooling !== false;
  if (usePooling) {
    return (
      process.env.POSTGRES_URL ||
      process.env.POSTGRES_PRISMA_URL ||
      process.env.POSTGRES_URL_NON_POOLING ||
      ''
    ).trim();
  }
  return (
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    ''
  ).trim();
}

export function getSupabaseJwtSecret(): string {
  return (process.env.SUPABASE_JWT_SECRET || '').trim();
}
