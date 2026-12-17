import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAction, useApi } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { Ic } from './icons';
import { Bar, Ix, MainFooter } from './kit';

type NotificationRow = {
  id: string;
  kind?: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

/** Icon by topic, so money, orders and posts are told apart at a glance. */
function iconFor(kind = ''): 'bank' | 'bag' | 'cmt' | 'info' | 'cal' | 'bell' {
  if (kind.startsWith('payment_') || kind === 'order_pay_requested') return 'bank';
  if (kind.startsWith('order_')) return 'bag';
  if (kind.startsWith('post_')) return 'cmt';
  if (kind.startsWith('report_')) return 'info';
  if (kind.startsWith('booking_')) return 'cal';
  return 'bell';
}
const bkkDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

export function NotificationsPage() {
  const { L, lang } = useLang();
  const { busy, run } = useAction();
  const notifications = useApi<NotificationRow[]>('/notifications', { pollMs: 30_000 });
  const rows = notifications.data ?? [];
  const unread = rows.filter((n) => !n.readAt).length;

  const markRead = (id: string) => {
    notifications.setData((current) => current?.map((n) => n.id === id ? { ...n, readAt: new Date().toISOString() } : n) ?? null);
    void api('/notifications/read', { body: { id } }).catch(() => void notifications.reload());
  };

  const markAllRead = () =>
    void run(async () => {
      await api('/notifications/read', { body: {} });
      await notifications.reload();
    }, L('อ่านการแจ้งเตือนทั้งหมดแล้ว', 'All notifications marked as read')).catch(() => undefined);

  return (
    <Ix>
      <Bar
        title={L('การแจ้งเตือน', 'Notifications')}
        back="/"
        sub={unread ? L(`ยังไม่อ่าน ${unread} รายการ`, `${unread} unread`) : L('อัปเดตและความเคลื่อนไหวของคุณ', 'Updates and activity for you')}
        right={unread > 0 ? (
          <button className="ib" aria-label={L('อ่านทั้งหมด', 'Mark all as read')} title={L('อ่านทั้งหมด', 'Mark all as read')} disabled={busy} onClick={markAllRead}>
            <Ic n="check" />
          </button>
        ) : undefined}
      />
      {notifications.loading && !notifications.data && <p className="hint" style={{ padding: 16 }}>{L('กำลังโหลด…', 'Loading…')}</p>}
      {notifications.error && <p className="hint" style={{ padding: 16 }}>{notifications.error}</p>}
      {!notifications.loading && rows.length === 0 && (
        <div className="empty">
          <Ic n="bell" />
          <p>{L('ยังไม่มีการแจ้งเตือน', 'No notifications yet')}</p>
        </div>
      )}
      {rows.length > 0 && (() => {
        const today = bkkDay(new Date().toISOString());
        const groups: [string, NotificationRow[]][] = [
          [L('วันนี้', 'Today'), rows.filter((n) => bkkDay(n.createdAt) === today)],
          [L('ก่อนหน้านี้', 'Earlier'), rows.filter((n) => bkkDay(n.createdAt) !== today)],
        ];
        return groups.filter(([, list]) => list.length).map(([label, list]) => (
          <section key={label} className="ntf-group">
            <h3 className="ntf-h">{label}</h3>
            <div className="lst">
              {list.map((n) => (
                <Link
                  key={n.id}
                  className={`li ntf ${n.readAt ? 'read' : ''}`}
                  to={n.href ?? '/'}
                  onClick={() => { if (!n.readAt) markRead(n.id); }}
                >
                  <span className="ntf-ic"><Ic n={iconFor(n.kind)} /></span>
                  <div className="b">
                    <b>{n.title}</b>
                    <small>{n.body}</small>
                    <small>{new Date(n.createdAt).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', label === L('วันนี้', 'Today') ? { timeStyle: 'short', timeZone: 'Asia/Bangkok' } : { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })}</small>
                  </div>
                  {!n.readAt && <span className="ntf-dot" aria-label={L('ยังไม่อ่าน', 'Unread')} />}
                </Link>
              ))}
            </div>
          </section>
        ));
      })()}
      <MainFooter />
    </Ix>
  );
}
