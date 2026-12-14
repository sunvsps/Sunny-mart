import { formatBaht, type BookingDto, type OrderDto, type Paged } from '@sunnymart/shared';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { orderHeadline } from '../components/ui';
import { useApi } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { TileArt } from './icons';
import { Footer, Ix, MAIN_NAV } from './kit';

type Cat = 'food' | 'market' | 'svc';
type Row = { key: string; cat: Cat; to: string; num: number; title: string; status: string; tone: string; when: string; total: number; open: boolean; at: number };

const fmtWhen = (iso: string, lang: string) =>
  new Date(iso).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });

/** Booking status in both languages. */
export const BOOKING_ST: Record<BookingDto['status'], [string, string]> = {
  pending: ['รอยืนยันคิว', 'Waiting to confirm'],
  confirmed: ['ยืนยันคิวแล้ว', 'Booked'],
  done: ['ใช้บริการแล้ว', 'Completed'],
  cancelled: ['ยกเลิกแล้ว', 'Cancelled'],
  declined: ['ผู้ให้บริการปฏิเสธ', 'Declined'],
};

/** "รายการ": everything I bought or booked, every category, buyer side only. */
export function MainOrdersPage() {
  const { L, lang } = useLang();
  const [search] = useSearchParams();
  const historyOnly = search.get('view') === 'history';
  const [f, setF] = useState<'all' | Cat>('all');
  const active = useApi<Paged<OrderDto>>('/orders?scope=buyer&tab=active&pageSize=50', { pollMs: 20_000 });
  const past = useApi<Paged<OrderDto>>('/orders?scope=buyer&tab=past&pageSize=50');
  const bookings = useApi<BookingDto[]>('/my/bookings?scope=buyer', { pollMs: 30_000 });

  const tone = (t: string) => ({ ok: 'ok', bad: 'no', wait: '', act: 'b' })[t] ?? '';
  const rows: Row[] = [
    ...[...(active.data?.items ?? []), ...(past.data?.items ?? [])].map((o): Row => {
      const h = orderHeadline(o);
      return {
        key: o.id,
        cat: o.shop ? 'food' : 'market',
        to: `/order/${o.id}`,
        num: o.number,
        title: o.shop?.name ?? o.listing?.title ?? '',
        status: h.text,
        tone: tone(h.tone),
        when: fmtWhen(o.placedAt, lang),
        total: o.totalSatang,
        open: ['pending', 'accepted', 'dropped'].includes(o.status),
        at: new Date(o.placedAt).getTime(),
      };
    }),
    ...(bookings.data ?? []).map(
      (b): Row => ({
        key: b.id,
        cat: 'svc',
        to: `/svc/booking/${b.id}`,
        num: b.number,
        title: b.provider.name,
        status: L(...BOOKING_ST[b.status]),
        tone: b.status === 'done' ? 'ok' : b.status === 'pending' ? '' : b.status === 'confirmed' ? 'b' : 'no',
        when: fmtWhen(b.startAt, lang),
        total: b.priceSatang,
        open: b.status === 'pending' || b.status === 'confirmed',
        at: new Date(b.createdAt).getTime(),
      }),
    ),
  ]
    .filter((r) => f === 'all' || r.cat === f)
    .sort((a, b) => b.at - a.at);
  const on = rows.filter((r) => r.open);
  const done = rows.filter((r) => !r.open);
  const CATN: Record<Cat, [string, string]> = { food: ['อาหาร', 'Food'], market: ['ซื้อขาย', 'Market'], svc: ['บริการ', 'Service'] };
  const row = (r: Row) => (
    <Link key={r.key} className="row" to={r.to}>
      <div className="av" style={{ background: r.cat === 'food' ? 'var(--sun)' : r.cat === 'market' ? 'var(--blue)' : '#eee', borderRadius: 12 }}>
        <TileArt k={r.cat} />
      </div>
      <div className="b">
        <div className="meta">
          <span>{L(...CATN[r.cat])}</span>
          <span>#{r.num}</span>
        </div>
        <h3>{r.title}</h3>
        <div className="meta">
          <span className={`pill ${r.tone}`}>{r.status}</span>
          <span>{r.when}</span>
        </div>
      </div>
      <b className="price">{formatBaht(r.total)}</b>
    </Link>
  );
  return (
    <Ix>
      <div className="bar">
        <h2 style={{ paddingLeft: 8 }}>
          {historyOnly ? L('ประวัติรายการ', 'Order history') : L('รายการของฉัน', 'My orders')}
          <small>{L('ทุกอย่างที่ซื้อและจองไว้ รวมไว้ที่เดียว', 'Everything you bought or booked')}</small>
        </h2>
        <Link className="ib t" to={historyOnly ? '/orders' : '/orders?view=history'}>{historyOnly ? L('รายการทั้งหมด', 'All orders') : L('ประวัติรายการ', 'Order history')}</Link>
      </div>
      <div className="chips">
        {(
          [
            ['all', 'ทั้งหมด', 'All'],
            ['food', 'อาหาร', 'Food'],
            ['market', 'ซื้อขาย', 'Market'],
            ['svc', 'บริการ', 'Services'],
          ] as const
        ).map(([k, t, e]) => (
          <button key={k} className={`chip ${f === k ? 'on' : ''}`} onClick={() => setF(k)}>
            {L(t, e)}
          </button>
        ))}
      </div>
      <div className="sec">
        {!historyOnly && <>
        <h2>{L('กำลังดำเนินการ', 'In progress')}</h2>
        {on.map(row)}
        {!on.length && <p className="hint">{L('ไม่มีรายการค้าง', 'Nothing in progress')}</p>}
        </>}
        {!historyOnly && <h2>{L('ประวัติ', 'History')}</h2>}
        {done.map(row)}
        {!done.length && <p className="hint">{L('ยังไม่มีประวัติ', 'No history yet')}</p>}
        <p className="hint">{L('หน้านี้แสดงเฉพาะฝั่งที่คุณเป็นผู้ซื้อ ยอดขายของร้านดูในร้านของแต่ละหมวด', "Only purchases show here. Your sales live in each category's shop page.")}</p>
      </div>
      <Footer items={MAIN_NAV} />
    </Ix>
  );
}
