import type { NotificationLevel } from '@sunnymart/shared';
import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import { ApiFailure, api } from './api';
import { fetchShared, readCache, subscribeCache, writeCache } from './apiCache';

/** Fired when the app learns an order changed (a live heads-up): order lists refresh right away. */
export const ORDERS_CHANGED = 'sm:orders-changed';
export const announceOrdersChanged = () => window.dispatchEvent(new Event(ORDERS_CHANGED));

/** A screen opening on data younger than this uses it as is (another screen just fetched it). */
const FRESH_ON_OPEN_MS = 1_000;
/** Coming back to the app refreshes anything older than this at once, not at the next poll. */
const FRESH_ON_RETURN_MS = 2_000;

const load = <T,>(p: string) => api<T>(p);

/**
 * Data hook: load on mount / when path changes, optional polling, manual reload.
 * Backed by a shared cache (see apiCache): a screen opened again shows its last data at once and
 * refreshes behind it, and screens on the same path share requests and results.
 */
/** Last time each path told the user it failed to load, so a polling screen does not repeat it every tick. */
const loadErrorToldAt = new Map<string, number>();

/**
 * `quiet`: this screen shows `error` itself, or it is a background count (badges): no toast.
 * Otherwise, when a load fails and there is nothing on screen for this path, the user gets a toast
 * instead of an endless spinner or an empty list that looks like "nothing here".
 */
export function useApi<T>(path: string | null, opts: { pollMs?: number; quiet?: boolean } = {}) {
  const quietRef = useRef(opts.quiet);
  quietRef.current = opts.quiet;
  const [data, setDataState] = useState<T | null>(() => (path ? readCache<T>(path)?.data ?? null : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !!path && !readCache(path));
  const pathRef = useRef(path);
  pathRef.current = path;
  const dataRef = useRef(data);
  dataRef.current = data;

  /** `skipIfYoungerMs`: leave it if the cache is that fresh. `notBefore`: do not reuse a request started earlier. */
  const fetchNow = useCallback(async (skipIfYoungerMs: number, notBefore?: number) => {
    const p = pathRef.current;
    if (!p) return;
    const cached = readCache(p);
    if (cached && Date.now() - cached.at < skipIfYoungerMs) {
      setLoading(false);
      return;
    }
    try {
      await fetchShared<T>(p, load, notBefore); // the result arrives through the subscription below
    } catch (e) {
      const message = e instanceof ApiFailure ? e.message : 'โหลดข้อมูลไม่สำเร็จ';
      if (pathRef.current === p) setError(message);
      if (pathRef.current === p && !quietRef.current && !readCache(p) && Date.now() - (loadErrorToldAt.get(p) ?? 0) > 30_000) {
        loadErrorToldAt.set(p, Date.now());
        toast(e instanceof ApiFailure && e.status !== 500 ? e.message : 'โหลดข้อมูลไม่สำเร็จ ลองเปิดหน้านี้ใหม่อีกครั้ง', 'error');
      }
    } finally {
      if (pathRef.current === p) setLoading(false);
    }
  }, []);

  /** Always asks the server again, e.g. after an action changed this data. */
  const reload = useCallback(() => fetchNow(0, Date.now()), [fetchNow]);

  /** Local update (an action's response): shown here and on every other screen with this path. */
  const setData = useCallback((v: SetStateAction<T | null>) => {
    const next = typeof v === 'function' ? (v as (prev: T | null) => T | null)(dataRef.current) : v;
    const p = pathRef.current;
    if (p && next !== null) writeCache(p, next);
    else setDataState(next);
  }, []);

  useEffect(() => {
    if (!path) return;
    return subscribeCache(path, (d) => {
      if (pathRef.current !== path) return;
      setDataState(d as T);
      setError(null);
      setLoading(false);
    });
  }, [path]);

  // Order screens follow the same news as the heads-up, so a banner never says an older step.
  useEffect(() => {
    if (!path?.startsWith('/orders')) return;
    const h = () => void reload();
    window.addEventListener(ORDERS_CHANGED, h);
    return () => window.removeEventListener(ORDERS_CHANGED, h);
  }, [path, reload]);

  useEffect(() => {
    const cached = path ? readCache<T>(path) : undefined;
    // Show what this path had last time; with nothing cached keep the old screen until data arrives.
    if (cached) setDataState(cached.data);
    setLoading(!!path && !cached);
    void fetchNow(FRESH_ON_OPEN_MS);
    if (!path || !opts.pollMs) return;
    const every = opts.pollMs;
    // Another screen polling the same path may have just fetched it: skip a tick that would repeat it.
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchNow(every / 2);
    }, every);
    const back = () => {
      if (document.visibilityState === 'visible') void fetchNow(FRESH_ON_RETURN_MS);
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [path, opts.pollMs, fetchNow]);

  return { data, error, loading, reload, setData };
}

/** Run an action with busy + error state; errors become a toast. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <R,>(fn: () => Promise<R>, okMessage?: string): Promise<R | undefined> => {
    setBusy(true);
    try {
      const r = await fn();
      if (okMessage) toast(okMessage);
      return r;
    } catch (e) {
      toast(e instanceof ApiFailure ? e.message : 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง', 'error');
      throw e;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, run };
}

type ToastFn = (msg: string, kind?: 'ok' | 'error') => void;
let toastImpl: ToastFn = () => {};
export const toast: ToastFn = (m, k) => toastImpl(m, k);
export const setToastImpl = (fn: ToastFn) => {
  toastImpl = fn;
};

/** A tappable heads-up for something that changed while the app was open (order steps, payments, notifications). */
export type Notice = { title: string; body?: string; href?: string; onOpen?: () => void; level?: NotificationLevel };
type NoticeFn = (n: Notice) => void;
let noticeImpl: NoticeFn = () => {};
export const notice: NoticeFn = (n) => noticeImpl(n);
export const setNoticeImpl = (fn: NoticeFn) => {
  noticeImpl = fn;
};

/** Re-render every `ms` (countdowns). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** True once every image in `urls` has downloaded and decoded (or `timeoutMs` passed), so a list can
 * swap its skeleton for real cards with pictures and text appearing together. `urls` null = data not
 * here yet. Latches: after the first reveal it stays true, so polling and filtering never re-blank. */
export function useImagesReady(urls: string[] | null, timeoutMs = 2500) {
  const key = urls === null ? null : urls.join('\n');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready || key === null) return;
    let live = true;
    const finish = () => { if (live) setReady(true); };
    const list = key ? key.split('\n') : [];
    const timer = setTimeout(finish, timeoutMs);
    void Promise.all(list.map((src) => {
      const img = new Image();
      img.src = src;
      return img.decode().catch(() => undefined);
    })).then(finish);
    return () => { live = false; clearTimeout(timer); };
  }, [key, ready, timeoutMs]);
  return ready;
}

/** `v` once it has stopped changing for `ms`, trimmed: for search boxes that ask the server. */
export function useDebounced(v: string, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d.trim();
}

/** An in-app, on-theme replacement for window.confirm. Resolves true only when the action button is tapped. */
export type ConfirmOptions = { title: string; message?: string; confirmText: string; cancelText?: string; danger?: boolean };
type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>;
let confirmImpl: ConfirmFn | null = null;
export const confirmDialog: ConfirmFn = (o) =>
  confirmImpl ? confirmImpl(o) : Promise.resolve(window.confirm(o.message ? `${o.title}\n${o.message}` : o.title));
export const setConfirmImpl = (fn: ConfirmFn | null) => {
  confirmImpl = fn;
};

/** Seconds left from `until` (ms since epoch), never below 0. */
export const secondsLeft = (until: number, now = Date.now()) => Math.max(0, Math.ceil((until - now) / 1000));

/**
 * The OTP resend wait, per target (a phone or email), so the button can count down instead of
 * letting the resident hit the server's "try again in N seconds". A different target is not held back.
 */
export function useResendTimer() {
  const [wait, setWait] = useState<{ target: string; until: number } | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const timer = setInterval(() => (Date.now() >= wait.until ? setWait(null) : tick((n) => n + 1)), 1000);
    return () => clearInterval(timer);
  }, [wait]);
  return {
    left: (target: string) => (wait && wait.target === target ? secondsLeft(wait.until) : 0),
    start: (target: string, seconds: number) => setWait({ target, until: Date.now() + seconds * 1000 }),
  };
}
