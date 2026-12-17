import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiFailure, api } from './api';

/** Tiny data hook: load on mount / when path changes, optional polling, manual reload. */
/** Fired when the app learns an order changed (a live heads-up): order lists refresh right away. */
export const ORDERS_CHANGED = 'sm:orders-changed';
export const announceOrdersChanged = () => window.dispatchEvent(new Event(ORDERS_CHANGED));

export function useApi<T>(path: string | null, opts: { pollMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const pathRef = useRef(path);
  pathRef.current = path;

  const reload = useCallback(async () => {
    const p = pathRef.current;
    if (!p) return;
    try {
      const d = await api<T>(p);
      if (pathRef.current === p) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      setError(e instanceof ApiFailure ? e.message : 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  // Order screens follow the same news as the heads-up, so a banner never says an older step.
  useEffect(() => {
    if (!path?.startsWith('/orders')) return;
    const h = () => void reload();
    window.addEventListener(ORDERS_CHANGED, h);
    return () => window.removeEventListener(ORDERS_CHANGED, h);
  }, [path, reload]);

  useEffect(() => {
    setLoading(!!path);
    void reload();
    if (!path || !opts.pollMs) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, opts.pollMs);
    return () => clearInterval(t);
  }, [path, opts.pollMs, reload]);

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
export type Notice = { title: string; body?: string; href?: string; onOpen?: () => void };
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
