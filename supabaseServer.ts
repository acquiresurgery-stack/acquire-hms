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

export function extractSupabaseProjectRef(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const firstLabel = host.split('.')[0] || '';
    return firstLabel;
  } catch {
    return '';
  }
}

export function inspectSupabaseUrlAlignment(reqHeaders?: any): {
  activeBackendUrl: string;
  activeProjectRef: string;
  serverEnvRef: string;
  nextPublicEnvRef: string;
  viteEnvRef: string;
  configuredProjectRef: string;
  frontendHeaderRef: string;
  mismatchedSources: string[];
  aligned: boolean;
} {
  const serverUrl = cleanEnv(process.env.SUPABASE_URL);
  const nextUrl = cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const viteUrl = cleanEnv(process.env.VITE_SUPABASE_URL);
  const configuredProjectRef = cleanEnv(process.env.SUPABASE_PROJECT_REF).toLowerCase();
  const headerUrl = getHeaderValue(reqHeaders, 'x-supabase-url');
  const frontendHeaderUrl = getHeaderValue(reqHeaders, 'x-frontend-supabase-url');

  const activeBackendUrl = resolveSupabaseUrl(reqHeaders);
  const activeProjectRef = extractSupabaseProjectRef(activeBackendUrl);
  const serverEnvRef = extractSupabaseProjectRef(serverUrl);
  const nextPublicEnvRef = extractSupabaseProjectRef(nextUrl);
  const viteEnvRef = extractSupabaseProjectRef(viteUrl);
  const frontendHeaderRef = extractSupabaseProjectRef(frontendHeaderUrl || headerUrl);

  const mismatchedSources: string[] = [];
  if (serverEnvRef && activeProjectRef && serverEnvRef !== activeProjectRef) {
    mismatchedSources.push(`SUPABASE_URL (${serverEnvRef})`);
  }
  if (nextPublicEnvRef && activeProjectRef && nextPublicEnvRef !== activeProjectRef) {
    mismatchedSources.push(`NEXT_PUBLIC_SUPABASE_URL (${nextPublicEnvRef})`);
  }
  if (viteEnvRef && activeProjectRef && viteEnvRef !== activeProjectRef) {
    mismatchedSources.push(`VITE_SUPABASE_URL (${viteEnvRef})`);
  }
  if (configuredProjectRef && activeProjectRef && configuredProjectRef !== activeProjectRef) {
    mismatchedSources.push(`SUPABASE_PROJECT_REF (${configuredProjectRef})`);
  }
  if (frontendHeaderRef && activeProjectRef && frontendHeaderRef !== activeProjectRef) {
    mismatchedSources.push(`Frontend browser client (${frontendHeaderRef})`);
  }

  return {
    activeBackendUrl,
    activeProjectRef,
    serverEnvRef,
    nextPublicEnvRef,
    viteEnvRef,
    configuredProjectRef,
    frontendHeaderRef,
    mismatchedSources,
    aligned: mismatchedSources.length === 0,
  };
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
    db: { schema: 'public' },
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
    db: { schema: 'public' },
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
    db: { schema: 'public' },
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
          db: { schema: 'public' },
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        })
      : null;

  const adminClient =
    !hasCustomUrlHeader && url && serviceKey
      ? createClient(url, serviceKey, {
          db: { schema: 'public' },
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

export function resolveSupabaseTargetClients(reqHeaders?: any): {
  url: string;
  hasCustomUrlHeader: boolean;
  dataClient: SupabaseClient | null;
  adminClient: SupabaseClient | null;
} {
  const ctx = resolveSupabaseStatusContext(reqHeaders);
  const dataClient = ctx.adminClient || resolveSupabaseClientFromHeaders(reqHeaders) || ctx.publicClient;
  return {
    url: ctx.url,
    hasCustomUrlHeader: ctx.hasCustomUrlHeader,
    dataClient,
    adminClient: ctx.adminClient,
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
    db: { schema: 'public' },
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
    db: { schema: 'public' },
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
