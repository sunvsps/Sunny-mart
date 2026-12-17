/// <reference lib="webworker" />
import type { PushPayload } from '@sunnymart/shared';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

// ───── app shell (same behaviour as the generated worker this replaces) ─────

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
// Never answer API calls from the cache; only the app shell. Short share links (/s/…, /m/…) go to the server, which redirects them.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//, /^\/[sm]\//, /^\/go\/?$/i] }));
registerRoute(
  ({ url }) => /\/assets\/.*\.js$/.test(url.pathname),
  new CacheFirst({ cacheName: 'page-javascript', plugins: [new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 30 * 24 * 60 * 60 })] }),
);

// ───── Web Push ─────

const VIBRATE = { urgent: [300, 120, 300, 120, 300], normal: [200, 100, 200] } as const;

/** Safari revokes push permission when a push shows nothing, so on Apple devices always show it. */
const mustAlwaysShow = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(navigator.userAgent);

/** In-app route → URL of the app (it uses a hash router), marking the notification read on arrival. */
const appUrl = (p: Pick<PushPayload, 'href' | 'id'>) => {
  const sep = p.href.includes('?') ? '&' : '?';
  return new URL(`./#${p.href}${p.id ? `${sep}pushRead=${p.id}` : ''}`, self.registration.scope).href;
};

self.addEventListener('push', (event) => {
  let p: PushPayload;
  try {
    p = event.data!.json() as PushPayload;
  } catch {
    return;
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((w) => w.visibilityState === 'visible');
    // The app is on screen: it refreshes at once and plays its own sound and heads-up.
    open?.postMessage({ type: 'push', payload: p });
    if (open && !mustAlwaysShow && p.kind !== 'test') return;
    const quiet = p.level === 'silent' || !p.renotify;
    const options: NotificationOptions & { renotify?: boolean; vibrate?: readonly number[]; timestamp?: number } = {
      body: p.body,
      tag: p.tag,
      renotify: !quiet,
      silent: quiet,
      requireInteraction: p.level === 'urgent',
      // Browsers refuse a vibration pattern on a silent notification.
      ...(quiet || p.level === 'silent' ? {} : { vibrate: VIBRATE[p.level] }),
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      lang: 'th',
      timestamp: Date.now(),
      data: { href: p.href, id: p.id },
    };
    await self.registration.showNotification(p.title, options);
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification.data ?? {}) as Pick<PushPayload, 'href' | 'id'>;
  const href = data.href || '/notifications';
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = windows[0];
    if (app) {
      await app.focus();
      app.postMessage({ type: 'open', href, id: data.id ?? null });
      return;
    }
    await self.clients.openWindow(appUrl({ href, id: data.id ?? null }));
  })());
});
