import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAction } from '../lib/hooks';
import { markAllNotificationsRead, markNotificationRead, reloadNotifications, useNotifications, type NotificationRow } from '../lib/inbox';
import { useLang } from '../lib/lang';
import { Ic, type IcName } from './icons';
import { Bar, Ix, MainFooter } from './kit';
import { PushPrompt } from './NotificationSettings';

const TZ = 'Asia/Bangkok';
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });

/** Icon and colour for each kind of notification. */
function kindIcon(kind: string): { n: IcName; color: string } {
  if (kind === 'order_rejected' || kind === 'order_cancelled') return { n: 'x', color: 'var(--acc)' };
  if (kind === 'payment_not_received') return { n: 'x', color: 'var(--acc)' };
  if (kind === 'payment_confirmed') return { n: 'check', color: 'var(--brand-deep)' };
  if (kind.startsWith('payment_')) return { n: 'bank', color: 'var(--brand-deep)' };
  if (kind.startsWith('order_')) return { n: 'bag', color: 'var(--brand-deep)' };
  if (kind.startsWith('booking_')) return { n: 'cal', color: 'var(--brand-deep)' };
  if (kind === 'post_comment' || kind === 'comment_reply') return { n: 'cmt', color: 'var(--ink)' };
  if (kind.startsWith('report_')) return { n: 'mega', color: 'var(--ink)' };
  return { n: 'bell', color: 'var(--ink)' };
}

/** Rows grouped under วันนี้ / เมื่อวาน / a date, newest first. */
export function groupByDay(rows: NotificationRow[], now: Date, L: (th: string, en: string) => string, locale: string) {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000));
  const groups: { label: string; rows: NotificationRow[] }[] = [];
  for (const n of rows) {
    const d = new Date(n.createdAt);
    const k = dayKey(d);
    const label = k === today ? L('วันนี้', 'Today') : k === yesterday ? L('เมื่อวาน', 'Yesterday') : d.toLocaleDateString(locale, { dateStyle: 'medium', timeZone: TZ });
    const last = groups.at(-1);
    if (last?.label === label) last.rows.push(n);
    else groups.push({ label, rows: [n] });
  }
  return groups;
}

export function NotificationsPage() {
  const { L, lang } = useLang();
  const locale = lang === 'th' ? 'th-TH' : 'en-GB';
  const { busy, run } = useAction();
  const data = useNotifications();
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  useEffect(() => {
    // The app polls these every 30 s; fetch now so the page opens up to date.
    void reloadNotifications().catch(() => setError(L('โหลดการแจ้งเตือนไม่สำเร็จ', 'Could not load notifications')));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = data ?? [];
  const unread = rows.filter((n) => !n.readAt).length;
  const shown = tab === 'unread' ? rows.filter((n) => !n.readAt) : rows;

  const markAllRead = () => void run(markAllNotificationsRead, L('อ่านการแจ้งเตือนทั้งหมดแล้ว', 'All notifications marked as read')).catch(() => undefined);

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
      <PushPrompt />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>
          {L('ทั้งหมด', 'All')}
        </button>
        <button role="tab" aria-selected={tab === 'unread'} className={tab === 'unread' ? 'on' : ''} onClick={() => setTab('unread')}>
          {L('ยังไม่อ่าน', 'Unread')}
          <span className={'n' + (unread ? '' : ' z')}>{unread}</span>
        </button>
      </div>
      {!data && !error && <p className="hint" style={{ padding: 16 }}>{L('กำลังโหลด…', 'Loading…')}</p>}
      {error && !data && <p className="hint" style={{ padding: 16 }}>{error}</p>}
      {data && shown.length === 0 && (
        <div className="empty">
          <Ic n="bell" />
          <p>{tab === 'unread' ? L('อ่านครบทุกรายการแล้ว', "You're all caught up") : L('ยังไม่มีการแจ้งเตือน', 'No notifications yet')}</p>
        </div>
      )}
      {groupByDay(shown, new Date(), L, locale).map((g) => (
        <section key={g.label}>
          <h4 className="ntf-day">{g.label}</h4>
          <div className="lst">
            {g.rows.map((n) => {
              const icon = kindIcon(n.kind);
              return (
                <Link
                  key={n.id}
                  className={'li ntf' + (n.readAt ? ' read' : '')}
                  to={n.href ?? '/notifications'}
                  onClick={() => markNotificationRead(n.id)}
                >
                  <span className="ntf-ic" style={{ color: icon.color }}><Ic n={icon.n} /></span>
                  <div className="b">
                    <b>{n.title}</b>
                    <small>{n.body}</small>
                    <small>{new Date(n.createdAt).toLocaleTimeString(locale, { timeStyle: 'short', timeZone: TZ })}</small>
                  </div>
                  {!n.readAt && <span className="ntf-dot" aria-label={L('ยังไม่อ่าน', 'Unread')} />}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      <MainFooter />
    </Ix>
  );
}
