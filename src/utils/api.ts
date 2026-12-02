let inMemoryAuthToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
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

  const response = await fetch(input, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  if (
    response.status === 401 &&
    typeof input === 'string' &&
    !input.startsWith('/api/auth/login') &&
    !input.startsWith('/api/auth/bootstrap') &&
    !input.startsWith('/api/auth/status') &&
    !input.startsWith('/api/auth/me')
  ) {
    inMemoryAuthToken = null;
    if (onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
  }

  return response;
}
