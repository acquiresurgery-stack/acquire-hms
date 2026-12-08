import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;
let cachedPublicServerClient: SupabaseClient | null = null;

function isAllowedSupabaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.supabase.co') ||
      host.endsWith('.supabase.in') ||
      host.endsWith('.supabase.net')
    );
  } catch {
    return false;
  }
}

function cleanEnv(value: string | undefined): string {
  return String(value || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

function getHeaderValue(reqHeaders: any, name: string): string {
  if (!reqHeaders || typeof reqHeaders !== 'object') return '';
  const raw = reqHeaders[name.toLowerCase()] ?? reqHeaders[name];
  const val = Array.isArray(raw) ? raw[0] : raw;
  return cleanEnv(typeof val === 'string' ? val : '');
}

function resolveSupabaseUrl(reqHeaders?: any): string {
  const headerUrl = getHeaderValue(reqHeaders, 'x-supabase-url');
  if (headerUrl && isAllowedSupabaseUrl(headerUrl)) {
    return headerUrl;
  }
  return (
    cleanEnv(process.env.SUPABASE_URL) ||
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    cleanEnv(process.env.VITE_SUPABASE_URL) ||
    'https://ukkyoxsogixnjmijmgtt.supabase.co'
  );
}

function resolveSupabaseServiceKey(): string {
  return (
    cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    cleanEnv(process.env.SUPABASE_SECRET_KEY) ||
    ''
  );
}

export function hasSupabaseServiceKey(): boolean {
  return Boolean(resolveSupabaseServiceKey());
}

function resolveSupabaseAnonKey(reqHeaders?: any): string {
  const headerKey = getHeaderValue(reqHeaders, 'x-supabase-anon-key');
  if (headerKey) {
    return headerKey;
  }
  return (
    cleanEnv(process.env.SUPABASE_ANON_KEY) ||
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    cleanEnv(process.env.VITE_SUPABASE_ANON_KEY) ||
    cleanEnv(process.env.SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnv(process.env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    ''
  );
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
  const headerUrl = getHeaderValue(reqHeaders, 'x-supabase-url');
  const headerKey = getHeaderValue(reqHeaders, 'x-supabase-anon-key');

  if (!headerUrl && !headerKey) {
    return getSupabaseAdminClient() || getSupabasePublicServerClient();
  }

  const url = resolveSupabaseUrl(reqHeaders);
  const key = (
    headerKey ||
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

export function resolveSupabaseStatusContext(reqHeaders?: any): {
  url: string;
  anonKey: string;
  hasCustomUrlHeader: boolean;
  hasCustomAnonKeyHeader: boolean;
  publicClient: SupabaseClient | null;
  adminClient: SupabaseClient | null;
} {
  const headerUrl = getHeaderValue(reqHeaders, 'x-supabase-url');
  const headerKey = getHeaderValue(reqHeaders, 'x-supabase-anon-key');
  const envUrl =
    cleanEnv(process.env.SUPABASE_URL) ||
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    cleanEnv(process.env.VITE_SUPABASE_URL) ||
    'https://ukkyoxsogixnjmijmgtt.supabase.co';
  const hasCustomUrlHeader = Boolean(
    headerUrl && isAllowedSupabaseUrl(headerUrl) && headerUrl.replace(/\/+$/, '') !== envUrl.replace(/\/+$/, '')
  );
  const url = headerUrl && isAllowedSupabaseUrl(headerUrl) ? headerUrl : envUrl;
  const anonKey = headerKey || resolveSupabaseAnonKey();
  const serviceKey = hasCustomUrlHeader ? '' : resolveSupabaseServiceKey();
  const connectivityKey = anonKey || serviceKey;

  const publicClient =
    url && connectivityKey
      ? createClient(url, connectivityKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        })
      : null;

  const adminClient =
    !hasCustomUrlHeader && url && serviceKey
      ? createClient(url, serviceKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        })
      : null;

  return {
    url,
    anonKey: connectivityKey,
    hasCustomUrlHeader,
    hasCustomAnonKeyHeader: Boolean(headerKey),
    publicClient,
    adminClient,
  };
}

export function createStatelessSupabaseAuthClient(
  preferServiceKey = false,
  reqHeaders?: any
): SupabaseClient | null {
  const url = resolveSupabaseUrl(reqHeaders);
  const key = preferServiceKey
    ? resolveSupabaseServiceKey() || resolveSupabaseAnonKey(reqHeaders)
    : resolveSupabaseAnonKey(reqHeaders) || resolveSupabaseServiceKey();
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

export function createSupabaseUserScopedClient(
  accessToken: string,
  reqHeaders?: any
): SupabaseClient | null {
  const url = resolveSupabaseUrl(reqHeaders);
  const anonKey = resolveSupabaseAnonKey(reqHeaders) || resolveSupabaseServiceKey();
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
