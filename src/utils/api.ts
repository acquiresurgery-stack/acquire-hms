let inMemoryAuthToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function getSupabaseAnonKeyStorage(): string {
  try {
    return typeof window !== 'undefined' ? localStorage.getItem('acquire_hms_supabase_anon_key') || '' : '';
  } catch {
    return '';
  }
}

export function setSupabaseAnonKeyStorage(key: string) {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem('acquire_hms_supabase_anon_key', key.trim());
    }
  } catch {}
}

export function getSupabaseUrlStorage(): string {
  try {
    return typeof window !== 'undefined' ? localStorage.getItem('acquire_hms_supabase_url') || '' : '';
  } catch {
    return '';
  }
}

export function setSupabaseUrlStorage(url: string) {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem('acquire_hms_supabase_url', url.trim());
    }
  } catch {}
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
