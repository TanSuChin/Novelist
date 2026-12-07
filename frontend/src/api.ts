export const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').trim().replace(/\/+$/, '');

export function getIoTWebSocketUrl(clientType: 'web' | 'mobile' = 'web'): string {
  const wsBase = API_BASE.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:').replace(/\/+$/, '');
  return `${wsBase}/api/iot/ws?client_type=${clientType}`;
}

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
    const rawText = await res.text().catch(() => '');
    let message = `HTTP ${res.status}`;
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText);
        if (typeof parsed?.detail === 'string') {
          message = parsed.detail;
        } else if (Array.isArray(parsed?.detail) && parsed.detail.length > 0) {
          message = parsed.detail.map((d: any) => d?.msg || JSON.stringify(d)).join('; ');
        }
      } catch {
        const snippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
        message = snippet ? `HTTP ${res.status}: ${snippet}` : `HTTP ${res.status}`;
      }
    }
    throw new Error(message);
  }
  return res.json();
}
