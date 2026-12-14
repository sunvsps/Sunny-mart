import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAction, useApi } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { Ic } from './icons';
import { Bar, Footer, Ix, MAIN_NAV } from './kit';

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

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
      {rows.length > 0 && (
        <div className="lst">
          {rows.map((n) => (
            <Link
              key={n.id}
              className="li"
              to={n.href ?? '/'}
              onClick={() => { if (!n.readAt) markRead(n.id); }}
              style={{ alignItems: 'flex-start', opacity: n.readAt ? .72 : 1, textDecoration: 'none' }}
            >
              <Ic n={n.readAt ? 'bell' : 'info'} style={{ marginTop: 3, color: n.readAt ? 'var(--mut)' : 'var(--blue)' }} />
              <div className="b">
                <b>{n.title}</b>
                <small>{n.body}</small>
                <small>{new Date(n.createdAt).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })}</small>
              </div>
              {!n.readAt && <span className="pill ok">{L('ใหม่', 'New')}</span>}
            </Link>
          ))}
        </div>
      )}
      <Footer items={MAIN_NAV} />
    </Ix>
  );
}
