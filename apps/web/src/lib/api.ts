import type { ApiError, TokenPair } from '@sunnymart/shared';

const BASE = (import.meta.env.VITE_API_URL as string | undefined) || '/api';
const STORE_KEY = 'sm.tokens';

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
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as TokenPair) : null;
  },
  set(pair: TokenPair | null) {
    if (pair) localStorage.setItem(STORE_KEY, JSON.stringify(pair));
    else localStorage.removeItem(STORE_KEY);
  },
};

let refreshing: Promise<boolean> | null = null;

async function refresh(): Promise<boolean> {
  const current = tokenStore.get();
  if (!current) return false;
  refreshing ??= (async () => {
    const res = await fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: current.refreshToken }),
    });
    if (!res.ok) {
      tokenStore.set(null);
      return false;
    }
    tokenStore.set((await res.json()) as TokenPair);
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  const tokens = tokenStore.get();
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (tokens) headers.authorization = `Bearer ${tokens.accessToken}`;

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiFailure(0, 'offline', 'เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }

  if (res.status === 401 && retry && tokens && (await refresh())) return api<T>(path, init, false);
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    throw new ApiFailure(res.status, err?.code ?? 'unknown', err?.message ?? 'ระบบขัดข้อง ลองใหม่อีกครั้ง');
  }
  return data as T;
}

/** Absolute URL for an API path (images, downloads). */
export const apiUrl = (path: string) => (path.startsWith('http') ? path : `${BASE}${path}`);

/** multipart upload with one image under "photo" plus text fields. */
export async function upload<T>(path: string, file: Blob, fields: Record<string, string> = {}, retry = true): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('photo', file, 'photo.jpg');
  const tokens = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(apiUrl(path), { method: 'POST', body: form, headers: tokens ? { authorization: `Bearer ${tokens.accessToken}` } : {} });
  } catch {
    throw new ApiFailure(0, 'offline', 'อัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }
  if (res.status === 401 && retry && tokens && (await refresh())) return upload<T>(path, file, fields, false);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    throw new ApiFailure(res.status, err?.code ?? 'unknown', err?.message ?? 'อัปโหลดไม่สำเร็จ');
  }
  return data as T;
}

/** Authenticated binary GET (private photos, slips, CSV). */
export async function fetchBlob(path: string, retry = true): Promise<Blob> {
  const tokens = tokenStore.get();
  const res = await fetch(apiUrl(path), { headers: tokens ? { authorization: `Bearer ${tokens.accessToken}` } : {} });
  if (res.status === 401 && retry && tokens && (await refresh())) return fetchBlob(path, false);
  if (!res.ok) throw new ApiFailure(res.status, 'download_failed', 'โหลดไฟล์ไม่สำเร็จ');
  return res.blob();
}
