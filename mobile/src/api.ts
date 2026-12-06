import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Default Android emulator localhost is 10.0.2.2; override via EXPO_PUBLIC_API_URL for physical devices.
export const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:8000';

const TOKEN_KEY = 'novelist_session_token';
const USER_KEY = 'novelist_session_user';
const OFFLINE_QUEUE_KEY = 'novelist_offline_incidents';
const LAST_MSG_KEY = 'novelist_last_daily_msg_idx';

export async function getLastDailyMessageIndex(): Promise<number | null> {
  const raw = await SecureStore.getItemAsync(LAST_MSG_KEY);
  if (raw === null) return null;
  const parsed = Number(raw);
  return Number.isNaN(parsed) ? null : parsed;
}

export async function setLastDailyMessageIndex(idx: number): Promise<void> {
  await SecureStore.setItemAsync(LAST_MSG_KEY, String(idx));
}

export interface UserSession {
  user_id: number;
  name: string;
  username: string;
}

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getSavedUser(): Promise<UserSession | null> {
  const raw = await SecureStore.getItemAsync(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function saveUser(user: UserSession): Promise<void> {
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(USER_KEY);
}

export async function queueOfflineIncident(payload: Record<string, unknown>): Promise<void> {
  const raw = await SecureStore.getItemAsync(OFFLINE_QUEUE_KEY);
  const list = raw ? JSON.parse(raw) : [];
  list.push({ ...payload, queued_at: new Date().toISOString() });
  await SecureStore.setItemAsync(OFFLINE_QUEUE_KEY, JSON.stringify(list));
}

export async function syncOfflineIncidents(): Promise<number> {
  const raw = await SecureStore.getItemAsync(OFFLINE_QUEUE_KEY);
  if (!raw) return 0;
  const list: Record<string, unknown>[] = JSON.parse(raw);
  if (list.length === 0) return 0;

  let synced = 0;
  const remaining: Record<string, unknown>[] = [];
  for (const item of list) {
    try {
      await apiFetch('/api/incidents', { method: 'POST', body: JSON.stringify(item) });
      synced++;
    } catch {
      remaining.push(item);
    }
  }
  await SecureStore.setItemAsync(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
  return synced;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 25000, ...fetchOptions } = options;
  const token = await getToken();
  const isFormData = fetchOptions.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(fetchOptions.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...fetchOptions,
      headers,
      signal: fetchOptions.signal ?? controller.signal,
    });
  } catch (err: any) {
    console.error('[apiFetch] fetch failed:', path, err?.name, err?.message);
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out. Please check your connection and try again.');
    }
    const detail = err?.message ? ` (${err.message})` : '';
    throw new Error(`Network error: unable to reach Novelist server (${API_BASE})${detail}.`);
  } finally {
    clearTimeout(timeoutId);
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Request failed' }));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

/**
 * Upload multipart FormData (including native file URIs) cleanly on both
 * Expo SDK 58 native (via React Native's XMLHttpRequest/OkHttp) and Web.
 * Expo SDK 58's global `expo/fetch` rejects RN `{ uri, name, type }` parts
 * with "Unsupported FormDataPart implementation".
 */
export async function apiUpload<T>(
  path: string,
  formData: FormData,
  timeoutMs = 60000
): Promise<T> {
  if (Platform.OS === 'web') {
    return apiFetch<T>(path, { method: 'POST', body: formData, timeoutMs });
  }

  const token = await getToken();
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${path}`);
    xhr.timeout = timeoutMs;
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.onload = () => {
      const text = xhr.responseText || '';
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(text) as T);
        } catch {
          reject(new Error('Invalid JSON response from server.'));
        }
      } else {
        let detail = `HTTP ${xhr.status}`;
        try {
          const parsed = JSON.parse(text);
          if (parsed?.detail) detail = parsed.detail;
        } catch {}
        reject(new Error(detail));
      }
    };
    xhr.onerror = () => {
      reject(new Error(`Network error: unable to reach Novelist server (${API_BASE}).`));
    };
    xhr.ontimeout = () => {
      reject(new Error('Upload timed out. Please check your connection and try again.'));
    };
    xhr.send(formData as any);
  });
}
