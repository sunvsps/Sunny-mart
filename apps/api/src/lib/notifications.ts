import type { Db, Notification, Prisma } from '../db.js';
import { payloadFor, type Pusher } from './push.js';

type Tx = Pick<Db, 'notification'> | Prisma.TransactionClient;

let pusher: Pusher | null = null;
const inFlight = new Set<Promise<unknown>>();

/** Set once by buildApp; every notification row then also goes out as a Web Push. */
export function setPusher(next: Pusher | null) {
  pusher = next;
}

/** Waits for pushes started so far (tests, graceful shutdown). */
export async function pushesSettled() {
  while (inFlight.size) await Promise.allSettled([...inFlight]);
}

/**
 * Sends a stored notification to the user's devices without holding up the request.
 * Call it only once the row is committed: inside $transaction use it after the transaction.
 */
export function sendPush(row: Pick<Notification, 'id' | 'userId' | 'kind' | 'title' | 'body' | 'href'>, opts: { renotify?: boolean } = {}) {
  if (!pusher?.enabled) return;
  const p = pusher.toUser(row.userId, payloadFor(row, opts.renotify ?? true)).catch(() => undefined);
  inFlight.add(p);
  void p.finally(() => inFlight.delete(p));
}

/** The root client can $connect; an interactive transaction client cannot (Prisma strips it). */
const isRootClient = (tx: Tx) => typeof (tx as { $connect?: unknown }).$connect === 'function';

/**
 * Stores an in-app notification and pushes it to the user's devices.
 * Inside a transaction the push is not sent (the row may still roll back): call sendPush(row) after commit.
 */
export async function notify(tx: Tx, input: { userId: string; kind: string; title: string; body: string; href?: string | null }) {
  const row = await tx.notification.create({ data: input });
  if (isRootClient(tx)) sendPush(row);
  return row;
}
