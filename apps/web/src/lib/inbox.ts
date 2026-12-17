import { useSyncExternalStore } from 'react';
import { api } from './api';

/**
 * One shared copy of the user's notifications, so the bells, the toasts and the
 * notifications page agree with each other as soon as anything changes.
 */

export type NotificationRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

type Listener = () => void;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

// ───── notifications ─────

let rows: NotificationRow[] | null = null;

export function setNotifications(next: NotificationRow[]) {
  rows = next;
  emit();
}

export function useNotifications(): NotificationRow[] | null {
  return useSyncExternalStore(subscribe, () => rows);
}

export function useUnreadCount(): number {
  return useSyncExternalStore(subscribe, () => rows?.filter((n) => !n.readAt).length ?? 0);
}

export async function reloadNotifications() {
  setNotifications(await api<NotificationRow[]>('/notifications'));
}

/** Marks one notification read here at once, then on the server. */
export function markNotificationRead(id: string) {
  if (!rows?.some((n) => n.id === id && !n.readAt)) return;
  const at = new Date().toISOString();
  setNotifications(rows.map((n) => (n.id === id ? { ...n, readAt: at } : n)));
  void api('/notifications/read', { body: { id } }).catch(() => void reloadNotifications().catch(() => undefined));
}

export async function markAllNotificationsRead() {
  await api('/notifications/read', { body: {} });
  await reloadNotifications();
}
