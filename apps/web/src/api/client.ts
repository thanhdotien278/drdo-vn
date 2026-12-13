const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL ?? '/api';

/**
 * Access token lives in memory only; persistent login across reloads is
 * restored via the `HttpOnly` refresh cookie (`POST /api/auth/refresh`).
 */
let authEpoch = 0;
let accessToken: string | null = null;
let refreshInFlight: Promise<{ token: string; user: unknown } | null> | null = null;
const sessionLostListeners = new Set<() => void>();

export function onAuthSessionLost(listener: () => void): () => void {
  sessionLostListeners.add(listener);
  return () => {
    sessionLostListeners.delete(listener);
  };
}

function notifySessionLost(): void {
  for (const listener of sessionLostListeners) {
    listener();
  }
}

export function getAuthToken(): string | null {
  return accessToken;
}

export function getAuthEpoch(): number {
  return authEpoch;
}

export function invalidateRefresh(): void {
  authEpoch++;
  refreshInFlight = null;
}

export function setAuthToken(token: string): void {
  invalidateRefresh();
  accessToken = token;
}

export function clearAuthToken(): void {
  invalidateRefresh();
  accessToken = null;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface ApiEnvelope<T> {
  data: T;
  meta?: unknown;
  error?: { code: string; message: string };
}

interface ApiRequestOptions {
  idempotencyKey?: string;
  params?: Record<string, string | number | undefined>;
  body?: unknown;
}

const SKIP_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

/**
 * Deduplicated refresh call shared between AuthProvider startup (including
 * React StrictMode double-mount) and automatic 401 retry.
 */
export async function refreshSessionRequest<TUser = unknown>(): Promise<{
  token: string;
  user: TUser;
} | null> {
  if (refreshInFlight) {
    return refreshInFlight as Promise<{ token: string; user: TUser } | null>;
  }
  const epoch = authEpoch;
  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const noSession = response.status === 204;
      if (noSession || !response.ok) {
        if (epoch === authEpoch && (noSession || response.status === 401 || response.status === 403)) {
          clearAuthToken();
          notifySessionLost();
        }
        return null;
      }
      const payload = (await response.json().catch(() => null)) as ApiEnvelope<{
        token: string;
        user: TUser;
      }> | null;
      const nextToken = payload?.data?.token ?? null;
      const user = payload?.data?.user;
      if (epoch !== authEpoch || !nextToken || !user) {
        return null;
      }
      accessToken = nextToken;
      return { token: nextToken, user };
    } catch {
      return null;
    } finally {
      if (epoch === authEpoch) refreshInFlight = null;
    }
  })();

  return refreshInFlight as Promise<{ token: string; user: TUser } | null>;
}

async function sendWithRefresh(path: string, send: (token: string | null) => Promise<Response>) {
  const epoch = authEpoch;
  const sentToken = getAuthToken();
  const response = await send(sentToken);
  if (response.status !== 401 || SKIP_REFRESH_PATHS.has(path)) return response;
  if (path === '/auth/password') {
    const payload = await response.clone().json().catch(() => null);
    if (payload?.error?.code !== 'INVALID_TOKEN') return response;
  }
  // Never replay an old account's request under a different identity.
  if (epoch !== authEpoch) return response;
  const current = getAuthToken();
  const token = current && current !== sentToken ? current : (await refreshSessionRequest())?.token;
  return token && epoch === authEpoch ? send(token) : response;
}

export async function apiRequest<T>(
  method: string,
  path: string,
  options?: ApiRequestOptions,
): Promise<{ data: T; meta?: unknown }> {
  const url = new URL(`${API_BASE_URL}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(options?.params ?? {})) {
    if (value !== undefined && value !== '') {
      url.searchParams.set(key, String(value));
    }
  }

  const send = (token: string | null) =>
    fetch(url.toString(), {
      method,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(options?.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
        ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

  const response = await sendWithRefresh(path, send);

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;

  if (!response.ok) {
    throw new ApiRequestError(
      response.status,
      payload?.error?.message ?? 'Không thể kết nối tới máy chủ. Vui lòng thử lại.',
      payload?.error?.code,
    );
  }

  if (!payload) {
    throw new ApiRequestError(response.status, 'Phản hồi từ máy chủ không hợp lệ.');
  }

  return { data: payload.data, meta: payload.meta };
}

export function apiGet<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
): Promise<{ data: T; meta?: unknown }> {
  return apiRequest<T>('GET', path, { params });
}

/**
 * Multipart upload — the browser sets the Content-Type boundary itself.
 */
export async function apiUpload<T>(
  method: 'POST' | 'PATCH',
  path: string,
  formData: FormData,
): Promise<{ data: T }> {
  const send = (token: string | null) =>
    fetch(`${API_BASE_URL}${path}`, {
      method,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    });

  const response = await sendWithRefresh(path, send);

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;

  if (!response.ok) {
    throw new ApiRequestError(
      response.status,
      payload?.error?.message ?? 'Không thể kết nối tới máy chủ. Vui lòng thử lại.',
      payload?.error?.code,
    );
  }
  if (!payload) {
    throw new ApiRequestError(response.status, 'Phản hồi từ máy chủ không hợp lệ.');
  }
  return { data: payload.data };
}
