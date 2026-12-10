let inMemoryAuthToken: string | null = null;
let inMemorySupabaseUrl: string = '';
let inMemorySupabaseAnonKey: string = '';
let onUnauthorizedHandler: (() => void) | null = null;

function cleanConfigValue(value: string | undefined | null): string {
  return String(value || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function getSupabaseAnonKeyStorage(): string {
  if (inMemorySupabaseAnonKey) {
    return inMemorySupabaseAnonKey;
  }
  try {
    const stored =
      typeof window !== 'undefined'
        ? cleanConfigValue(localStorage.getItem('acquire_hms_supabase_anon_key'))
        : '';
    if (stored) {
      inMemorySupabaseAnonKey = stored;
      return stored;
    }
  } catch {
    // Ignore storage read restrictions
  }
  const candidates = [
    cleanConfigValue(import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    cleanConfigValue(import.meta.env.VITE_SUPABASE_ANON_KEY),
    cleanConfigValue(import.meta.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY),
    cleanConfigValue(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY),
    cleanConfigValue(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
    cleanConfigValue(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    cleanConfigValue(import.meta.env.VITE_SUPABASE_KEY),
    cleanConfigValue(import.meta.env.NEXT_PUBLIC_SUPABASE_KEY),
    typeof __BUILD_PUBLIC_SUPABASE_ANON_KEY__ !== 'undefined'
      ? cleanConfigValue(__BUILD_PUBLIC_SUPABASE_ANON_KEY__)
      : '',
  ].filter(Boolean);

  const jwtAnonKey = candidates.find((k) => k.startsWith('eyJ'));
  return (
    jwtAnonKey ||
    candidates[0] ||
    'sb_publishable_B_tDPRCnhQoBw02EaKkjOw_9W1e7Pj0'
  );
}

export function setSupabaseAnonKeyStorage(key: string) {
  const cleaned = cleanConfigValue(key);
  inMemorySupabaseAnonKey = cleaned;
  try {
    if (typeof window !== 'undefined') {
      if (cleaned) {
        localStorage.setItem('acquire_hms_supabase_anon_key', cleaned);
      } else {
        localStorage.removeItem('acquire_hms_supabase_anon_key');
      }
    }
  } catch {
    // Ignore storage write restrictions
  }
}

export function getSupabaseUrlStorage(): string {
  if (inMemorySupabaseUrl) {
    return inMemorySupabaseUrl;
  }
  try {
    const stored =
      typeof window !== 'undefined'
        ? cleanConfigValue(localStorage.getItem('acquire_hms_supabase_url'))
        : '';
    if (stored) {
      inMemorySupabaseUrl = stored;
      return stored;
    }
  } catch {
    // Ignore storage read restrictions
  }
  const envUrl =
    cleanConfigValue(import.meta.env.VITE_SUPABASE_URL) ||
    cleanConfigValue(import.meta.env.NEXT_PUBLIC_SUPABASE_URL) ||
    (typeof __BUILD_PUBLIC_SUPABASE_URL__ !== 'undefined'
      ? cleanConfigValue(__BUILD_PUBLIC_SUPABASE_URL__)
      : '');
  return envUrl;
}

export function setSupabaseUrlStorage(url: string) {
  const cleaned = cleanConfigValue(url);
  inMemorySupabaseUrl = cleaned;
  try {
    if (typeof window !== 'undefined') {
      if (cleaned) {
        localStorage.setItem('acquire_hms_supabase_url', cleaned);
      } else {
        localStorage.removeItem('acquire_hms_supabase_url');
      }
    }
  } catch {
    // Ignore storage write restrictions
  }
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorizedHandler = handler;
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'MedFlowHMS');
  }
  if (inMemoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  const customUrl = getSupabaseUrlStorage();
  if (customUrl && !headers.has('X-Supabase-Url')) {
    headers.set('X-Supabase-Url', customUrl);
  }
  const customAnonKey = getSupabaseAnonKeyStorage();
  if (customAnonKey && !headers.has('X-Supabase-Anon-Key')) {
    headers.set('X-Supabase-Anon-Key', customAnonKey);
  }

  const response = await fetch(input, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  if (
    response.status === 401 &&
    typeof input === 'string' &&
    !input.startsWith('/api/auth/login') &&
    !input.startsWith('/api/auth/status') &&
    !input.startsWith('/api/auth/me')
  ) {
    setAuthToken(null);
    if (onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
  }

  return response;
}
