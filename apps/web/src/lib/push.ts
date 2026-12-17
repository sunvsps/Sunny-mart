import { api } from './api';

/**
 * Web Push on this device: whether it can work here, and turning it on or off.
 * The service worker (src/sw.ts) shows the notifications; the API decides when to send them.
 */

export type PushStatus =
  | 'on'
  | 'off'
  /** The person blocked notifications for this site in the browser settings. */
  | 'denied'
  /** iPhone or iPad: only works once the app is added to the Home Screen. */
  | 'needs-install'
  /** LINE, Facebook and similar in-app browsers cannot receive push. */
  | 'in-app-browser'
  | 'unsupported'
  /** The server has no push keys configured. */
  | 'server-off';

const ENABLED_KEY = 'sunnymart.push';

const isIos = () => /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isInAppBrowser = () => /Line\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(navigator.userAgent);

function wanted(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'on';
  } catch {
    return false;
  }
}
function setWanted(on: boolean) {
  try {
    if (on) localStorage.setItem(ENABLED_KEY, 'on');
    else localStorage.removeItem(ENABLED_KEY);
  } catch { /* status falls back to the browser's own subscription */ }
}

/** What stops push on this device before asking anything, or null when it can be turned on. */
function blocker(): PushStatus | null {
  if (isInAppBrowser()) return 'in-app-browser';
  if (isIos() && !isStandalone()) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return null;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  // The worker is only registered in a production build; give up rather than wait forever.
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.byteLength && new Uint8Array(a).every((v, i) => v === b[i]);

/** The server's key as last fetched: undefined until known, null when push is off on the server. */
let knownKey: string | null | undefined;
async function serverKey(): Promise<string | null> {
  knownKey = (await api<{ publicKey: string | null }>('/push/key')).publicKey;
  return knownKey;
}

/** Subscribes this browser (reusing a subscription made with the same key) and tells the API. */
async function subscribe(reg: ServiceWorkerRegistration, publicKey: string) {
  const key = keyBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const json = sub.toJSON();
  await api('/push/subscribe', { body: { endpoint: sub.endpoint, keys: json.keys } });
}

export async function pushStatus(): Promise<PushStatus> {
  const blocked = blocker();
  if (blocked) return blocked;
  // Known up front, so the switch is never offered (and iPhone never asks) when the server cannot send.
  if ((await serverKey().catch(() => undefined)) === null) return 'server-off';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registration();
  if (!reg) return 'unsupported';
  const sub = await reg.pushManager.getSubscription();
  return sub && wanted() && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Asks for permission and subscribes. Call it straight from a tap: iPhone only asks then. */
export async function enablePush(): Promise<PushStatus> {
  const blocked = blocker();
  if (blocked) return blocked;
  if (knownKey === null) return 'server-off';
  // Ask first, before any network wait, so the browser still counts it as part of the tap.
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'off';
  const reg = await registration();
  if (!reg) return 'unsupported';
  const publicKey = knownKey ?? (await serverKey());
  if (!publicKey) return 'server-off';
  await subscribe(reg, publicKey);
  setWanted(true);
  return 'on';
}

/** Stops push on this device for the signed-in account. */
export async function disablePush(): Promise<void> {
  setWanted(false);
  if (blocker()) return;
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api('/push/unsubscribe', { body: { endpoint: sub.endpoint } }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

/**
 * After signing in or opening the app: re-sends this device's subscription when push is on,
 * so a renewed subscription, a new server key or a different account all keep working.
 */
export async function syncPush(): Promise<void> {
  if (!wanted() || blocker() || Notification.permission !== 'granted') return;
  const reg = await registration();
  const publicKey = reg ? await serverKey() : null;
  if (reg && publicKey) await subscribe(reg, publicKey);
}

export async function testPush(): Promise<number> {
  return (await api<{ sent: number }>('/push/test', { method: 'POST' })).sent;
}

export type WorkerMessage =
  | { type: 'push'; payload: { id: string | null; kind: string; level: 'urgent' | 'normal' | 'silent'; href: string } }
  | { type: 'open'; href: string; id: string | null };

/** Messages from the service worker: a push arrived while the app is open, or a notification was tapped. */
export function onWorkerMessage(handler: (m: WorkerMessage) => void): () => void {
  if (!('serviceWorker' in navigator)) return () => undefined;
  const h = (e: MessageEvent) => {
    const m = e.data as WorkerMessage | undefined;
    if (m && (m.type === 'push' || m.type === 'open')) handler(m);
  };
  navigator.serviceWorker.addEventListener('message', h);
  return () => navigator.serviceWorker.removeEventListener('message', h);
}
