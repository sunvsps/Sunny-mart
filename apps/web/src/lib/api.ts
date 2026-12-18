import type { ApiError, TokenPair } from '@sunnymart/shared';
import { clearApiCache } from './apiCache';
import { askForPhone } from './phone-required';

const BASE = (import.meta.env.VITE_API_URL as string | undefined) || '/api';
let currentTokens: TokenPair | null = null;
let currentAdminToken: string | null = (() => { try { return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem('sunnymart.adminToken'); } catch { return null; } })();
const REFRESH_KEY = 'sunnymart.refreshToken';

function storedRefreshToken(): string | null {
  try { return localStorage.getItem(REFRESH_KEY); } catch { return null; }
}

function storeRefreshToken(token: string | null) {
  try {
    if (token) localStorage.setItem(REFRESH_KEY, token);
    else localStorage.removeItem(REFRESH_KEY);
  } catch { /* Cookie-based sessions still work when storage is unavailable. */ }
}

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const tokenStore = {
  get(): TokenPair | null {
    return currentTokens;
  },
  set(pair: TokenPair | null) {
    // Signed out or the session ended: drop cached screens so the next user never sees them.
    if (!pair) clearApiCache();
    currentTokens = pair;
    if (pair?.refreshToken) storeRefreshToken(pair.refreshToken);
    else if (!pair) storeRefreshToken(null);
  },
};

const adminListeners = new Set<(token: string | null) => void>();

/** Isolated, tab-scoped credential for the env-backed admin identity. */
export const adminTokenStore = {
  get() { return currentAdminToken; },
  set(token: string | null) {
    const had = currentAdminToken;
    currentAdminToken = token;
    try { if (token) sessionStorage.setItem('sunnymart.adminToken', token); else sessionStorage.removeItem('sunnymart.adminToken'); } catch { /* memory-only if storage is unavailable */ }
    // Signed out or expired: admin screens must not linger in the shared cache.
    if (!token && had) clearApiCache();
    for (const listener of adminListeners) listener(token);
  },
  /** The console listens so an expired session goes straight back to the login screen. */
  subscribe(listener: (token: string | null) => void) {
    adminListeners.add(listener);
    return () => { adminListeners.delete(listener); };
  },
};

let refreshing: Promise<boolean> | null = null;

/**
 * Several open tabs share one refresh token (localStorage), and each use of it replaces it.
 * Tabs therefore take turns (Web Locks, where the browser has them), and a tab whose token was
 * already replaced by another tab retries with the new one instead of signing everyone out.
 * Laptops with several tabs open hit this when the access token expires in all of them at once.
 */
async function rotateOnce(): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const sent = storedRefreshToken();
    const res = await fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(sent ? { refreshToken: sent } : {}),
    }).catch(() => null);
    // Offline or the API unreachable: keep the session; the request itself reports the problem.
    if (!res) return false;
    if (res.ok) {
      tokenStore.set((await res.json()) as TokenPair);
      return true;
    }
    // Another tab rotated the token while this request was in flight: try again with the new one.
    const now = storedRefreshToken();
    if (now && now !== sent) continue;
    tokenStore.set(null);
    return false;
  }
  return false;
}

export async function refreshSession(): Promise<boolean> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  refreshing ??= (locks ? locks.request('sunnymart-refresh', rotateOnce) : rotateOnce()).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  const adminRequest = path.startsWith('/admin/');
  const tokens = adminRequest ? (currentAdminToken ? { accessToken: currentAdminToken } : null) : tokenStore.get();
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (tokens) headers.authorization = `Bearer ${tokens.accessToken}`;

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers,
      credentials: 'include',
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiFailure(0, 'offline', 'เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }

  if (res.status === 401 && retry && adminRequest) adminTokenStore.set(null);
  else if (res.status === 401 && retry && (await refreshSession())) return api<T>(path, init, false);
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    // Selling, opening a shop and ordering food need a verified phone: open the OTP sheet (components/PhoneVerify).
    if (err?.code === 'phone_unverified') askForPhone();
    throw new ApiFailure(res.status, err?.code ?? 'unknown', err?.message ?? 'ระบบขัดข้อง ลองใหม่อีกครั้ง');
  }
  return data as T;
}

/** Absolute URL for an API path (images, downloads). */
export const apiUrl = (path: string) => ((path.startsWith('http') || path.startsWith('/demo-images/')) ? path : `${BASE}${path}`);

/** multipart upload with one image under "photo" plus text fields. */
export async function upload<T>(path: string, file: Blob | null, fields: Record<string, string> = {}, retry = true): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  if (file) form.append('photo', file, 'photo.jpg');
  const tokens = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(apiUrl(path), { method: 'POST', body: form, headers: tokens ? { authorization: `Bearer ${tokens.accessToken}` } : {}, credentials: 'include' });
  } catch {
    throw new ApiFailure(0, 'offline', 'อัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }
  if (res.status === 401 && retry && (await refreshSession())) return upload<T>(path, file, fields, false);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    throw new ApiFailure(res.status, err?.code ?? 'unknown', err?.message ?? 'อัปโหลดไม่สำเร็จ');
  }
  return data as T;
}

/** Authenticated binary GET (private photos, slips, CSV). */
export async function fetchBlob(path: string, retry = true): Promise<Blob> {
  const adminRequest = path.startsWith('/admin/');
  const tokens = adminRequest ? (currentAdminToken ? { accessToken: currentAdminToken } : null) : tokenStore.get();
  const res = await fetch(apiUrl(path), { headers: tokens ? { authorization: `Bearer ${tokens.accessToken}` } : {}, credentials: 'include' });
  if (res.status === 401 && retry && adminRequest) adminTokenStore.set(null);
  else if (res.status === 401 && retry && (await refreshSession())) return fetchBlob(path, false);
  if (!res.ok) throw new ApiFailure(res.status, 'download_failed', 'โหลดไฟล์ไม่สำเร็จ');
  return res.blob();
}
