/**
 * How loudly each notification kind interrupts someone, shared by the API (Web Push options)
 * and the web app (in-app sound).
 *
 * - urgent: sound, longer vibration, stays on screen until tapped
 * - normal: the device's usual notification sound
 * - silent: lands in the notification centre without a sound
 */
export type NotificationLevel = 'urgent' | 'normal' | 'silent';

export const NOTIFICATION_LEVELS: Record<string, NotificationLevel> = {
  // Seller / shop / service provider
  order_new: 'urgent',
  booking_new: 'urgent',
  payment_slip: 'normal',
  order_cancelled: 'normal',
  // Buyer
  order_dropped: 'urgent',
  order_pay_requested: 'urgent',
  order_accepted: 'normal',
  order_rejected: 'normal',
  payment_not_received: 'normal',
  booking_update: 'normal',
  payment_confirmed: 'silent',
  // Everyone
  chat_message: 'normal',
  report_new: 'normal',
  post_comment: 'silent',
  comment_reply: 'silent',
  report_update: 'silent',
  // From the condo admin
  announcement: 'normal',
  shop_suspended: 'normal',
  listing_hidden: 'normal',
  shop_restored: 'silent',
  post_hidden: 'silent',
  account_restored: 'silent',
};

export function notificationLevel(kind: string): NotificationLevel {
  return NOTIFICATION_LEVELS[kind] ?? 'silent';
}

const RANK: Record<NotificationLevel, number> = { silent: 0, normal: 1, urgent: 2 };

/** The loudest of several levels, or null when there are none. */
export function loudest(levels: (NotificationLevel | undefined)[]): NotificationLevel | null {
  let best: NotificationLevel | null = null;
  for (const l of levels) if (l && (best === null || RANK[l] > RANK[best])) best = l;
  return best;
}

/** What the service worker receives in a push message. */
export type PushPayload = {
  /** Notification row id, or null for a test push. */
  id: string | null;
  kind: string;
  level: NotificationLevel;
  title: string;
  body: string;
  /** In-app route, e.g. /order/<id>. */
  href: string;
  /** Notifications with the same tag replace each other (one per order or chat). */
  tag: string;
  /** False when this only refreshes a notification that already rang moments ago. */
  renotify: boolean;
};
