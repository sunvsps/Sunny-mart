import type { BookingDto, OrderDto, Paged, UnreadChatsDto } from '@sunnymart/shared';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { NavIcon, type NavIconName } from './navIcons';

export type Tab = { to: string; icon: NavIconName; label: string; badge?: number };

/** Tabs whose badge is a plain red dot: you only need to know there is something there.
 * Chat and shop tabs show the number, because how many messages or orders wait matters. */
const DOT_ONLY: NavIconName[] = ['cart', 'orders'];

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** The bottom nav used by every section. Tapping the tab you are on scrolls back to the top. */
export function TabBar({ tabs, label }: { tabs: Tab[]; label: string }) {
  const here = useLocation().pathname;
  const nav = useNavigate();
  return (
    <nav className="nav tabbar" aria-label={label} style={{ gridTemplateColumns: `repeat(${tabs.length},minmax(0,1fr))` }}>
      {tabs.map((t) => {
        const on = here === t.to;
        return (
          <button
            key={t.to}
            type="button"
            className={on ? 'on' : ''}
            aria-current={on ? 'page' : undefined}
            aria-label={!t.badge ? t.label : t.icon === 'cart' ? `${t.label} (มีของในรถเข็น)` : t.icon === 'orders' ? `${t.label} (มีรายการรอจ่ายเงิน)` : `${t.label} (${t.badge})`}
            onClick={() => {
              navigator.vibrate?.(8);
              if (on) window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
              else nav(t.to);
            }}
          >
            <span className="tb-i">
              <NavIcon n={t.icon} on={on} />
              <Badge id={t.to + ':' + t.icon} n={t.badge ?? 0} dot={DOT_ONLY.includes(t.icon)} />
            </span>
            <span className="tb-l">{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Red badge on a tab: a count, or a plain dot (`dot`). It bumps when the number goes up,
 * also across page changes (the last number seen is kept for the session). */
function Badge({ id, n, dot = false }: { id: string; n: number; dot?: boolean }) {
  const key = 'sm.tab.' + id;
  const seen = useRef<number>(Number(sessionStorage.getItem(key) ?? n));
  const [bump, setBump] = useState(false);
  useEffect(() => {
    if (n > seen.current) {
      setBump(true);
      const t = setTimeout(() => setBump(false), 450);
      seen.current = n;
      sessionStorage.setItem(key, String(n));
      return () => clearTimeout(t);
    }
    seen.current = n;
    sessionStorage.setItem(key, String(n));
  }, [key, n]);
  if (!n) return null;
  return (
    <span className={`tb-bdg${dot ? ' dot' : ''}${bump ? ' bump' : ''}`} aria-hidden="true">
      {dot ? null : n > 9 ? '9+' : n}
    </span>
  );
}

// ───── badge counts ─────

const waitingForPayment = (o: OrderDto) => !!o.payRequestedAt && o.payment?.status !== 'confirmed' && o.payment?.status !== 'slip_uploaded';

/** My purchases where the seller is waiting for my payment. */
export function useToPayCount(kind?: 'food' | 'market') {
  const { me } = useAuth();
  const r = useApi<Paged<OrderDto>>(me ? `/orders?scope=buyer&tab=active${kind ? `&kind=${kind}` : ''}&pageSize=50` : null, { pollMs: 30_000, quiet: true });
  return r.data?.items.filter(waitingForPayment).length ?? 0;
}

/** Orders the seller has to deal with: for food, new ones waiting to be accepted; for the market, every
 * order still in progress, the same count as the ต้องจัดการ tab in ร้านค้าของฉัน. */
export function useNewSalesCount(kind: 'food' | 'market') {
  const { me } = useAuth();
  const r = useApi<Paged<OrderDto>>(me ? `/orders?scope=seller&kind=${kind}&tab=${kind === 'market' ? 'active' : 'new'}&pageSize=1` : null, { pollMs: 30_000, quiet: true });
  return r.data?.total ?? 0;
}

/** Bookings waiting for me to confirm, as a service provider. */
export function useNewBookingsCount() {
  const { me } = useAuth();
  const r = useApi<BookingDto[]>(me ? '/my/bookings?scope=seller' : null, { pollMs: 30_000, quiet: true });
  return r.data?.filter((b) => b.status === 'pending').length ?? 0;
}

/** Chat messages I have not opened yet, per section. */
export function useUnreadChats(): UnreadChatsDto {
  const { me } = useAuth();
  const r = useApi<UnreadChatsDto>(me ? '/chats/unread' : null, { pollMs: 15_000, quiet: true });
  return r.data ?? { food: 0, market: 0, service: 0 };
}

/** Red count next to a chat in a chat list. */
export function UnreadDot({ n }: { n: number }) {
  if (!n) return null;
  return <span className="chat-unread" aria-label={`ยังไม่อ่าน ${n} ข้อความ`}>{n > 9 ? '9+' : n}</span>;
}

/** Items in the market or services basket (kept on the device, see `useBasket`). */
export function useBasketCount(section: 'market' | 'svc') {
  const { me } = useAuth();
  try {
    return (JSON.parse(localStorage.getItem(`sm.basket.${section}.${me?.id ?? 'guest'}`) ?? '[]') as unknown[]).length;
  } catch {
    return 0;
  }
}
