const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export function getToken(): string | null {
  return localStorage.getItem('novelist_token');
}

export function setToken(token: string): void {
  localStorage.setItem('novelist_token', token);
}

export function clearSession(): void {
  localStorage.removeItem('novelist_token');
  localStorage.removeItem('novelist_user');
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    if (res.status === 401 && path !== '/api/auth/login') {
      clearSession();
      window.dispatchEvent(new CustomEvent('novelist:unauthorized'));
    }
    const err = await res.json().catch(() => ({ detail: 'Request failed' }));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}
