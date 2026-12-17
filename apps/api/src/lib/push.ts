import { notificationLevel, type NotificationLevel, type PushPayload } from '@sunnymart/shared';
import type { FastifyBaseLogger } from 'fastify';
import { WebPushError, sendNotification } from 'web-push';
import type { Db } from '../db.js';

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushResult = 'sent' | 'gone' | 'failed';

/** Delivers one message to one browser. Swapped for a fake in tests. */
export interface PushSender {
  /** VAPID public key for browsers to subscribe with; null when push is turned off. */
  readonly publicKey: string | null;
  send(target: PushTarget, payload: PushPayload): Promise<PushResult>;
}

/** How long a push service keeps trying, and how hard it may wake the phone. */
const DELIVERY: Record<NotificationLevel, { TTL: number; urgency: 'high' | 'normal' | 'low' }> = {
  urgent: { TTL: 6 * 3600, urgency: 'high' },
  normal: { TTL: 24 * 3600, urgency: 'normal' },
  silent: { TTL: 3 * 24 * 3600, urgency: 'low' },
};

export class WebPushSender implements PushSender {
  constructor(private readonly vapid: { subject: string; publicKey: string; privateKey: string }) {}
  get publicKey() {
    return this.vapid.publicKey;
  }
  async send(target: PushTarget, payload: PushPayload): Promise<PushResult> {
    try {
      await sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(payload),
        { ...DELIVERY[payload.level], vapidDetails: this.vapid, timeout: 10_000 },
      );
      return 'sent';
    } catch (err) {
      // 404/410: the browser dropped this subscription (app uninstalled, permission revoked).
      if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) return 'gone';
      return 'failed';
    }
  }
}

export class DisabledPush implements PushSender {
  readonly publicKey = null;
  async send(): Promise<PushResult> {
    return 'failed';
  }
}

/**
 * Push services the browsers we support use. Subscriptions pointing anywhere else are refused,
 * so nobody can make the API send requests to a host of their choosing.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^(updates\.)?push\.services\.mozilla\.com$/, /^([\w-]+\.)*push\.apple\.com$/, /^([\w-]+\.)*notify\.windows\.com$/];

export function isPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function payloadFor(row: { id: string; kind: string; title: string; body: string; href: string | null }, renotify = true): PushPayload {
  const href = row.href ?? '/notifications';
  return {
    id: row.id,
    kind: row.kind,
    level: notificationLevel(row.kind),
    title: clip(row.title, 120),
    body: clip(row.body, 300),
    href,
    // One notification per order or chat on the lock screen; later steps replace earlier ones.
    tag: row.href ?? row.kind,
    renotify,
  };
}

/** Sends to every device of a user and forgets devices the push service says are gone. */
export class Pusher {
  constructor(
    private readonly db: Db,
    private readonly sender: PushSender,
    private readonly log: FastifyBaseLogger,
  ) {}

  get enabled() {
    return this.sender.publicKey !== null;
  }

  async toUser(userId: string, payload: PushPayload): Promise<number> {
    if (!this.enabled) return 0;
    const targets = await this.db.pushSubscription.findMany({ where: { userId } });
    const results = await Promise.all(targets.map(async (t) => [t, await this.sender.send(t, payload)] as const));
    const gone = results.filter(([, r]) => r === 'gone').map(([t]) => t.id);
    if (gone.length) await this.db.pushSubscription.deleteMany({ where: { id: { in: gone } } });
    const failed = results.filter(([, r]) => r === 'failed').length;
    if (failed) this.log.warn({ userId, failed, kind: payload.kind }, 'push delivery failed');
    return results.filter(([, r]) => r === 'sent').length;
  }
}
