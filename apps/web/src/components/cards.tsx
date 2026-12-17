import { useLang } from '../lib/lang';
import { ZONE_LABELS, formatBaht, formatThaiTime, type ListingDto, type ShopCardDto } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useNow } from '../lib/hooks';
import { IconPlus } from './icons';
import { Img } from './ui';

/** "วันนี้" / "พรุ่งนี้" / date, in Bangkok time. */
export function dayLabel(iso: string) {
  const d = (x: Date) => new Date(x.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
  const t = new Date(iso);
  const now = new Date();
  if (d(t) === d(now)) return 'วันนี้';
  if (d(t) === d(new Date(now.getTime() + 864e5))) return 'พรุ่งนี้';
  return t.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
}

export function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
}

export const isSnack = (s: { category: string }) => /ขนม|เบเกอรี่/.test(s.category);

function OpenText({ shop }: { shop: ShopCardDto }) {
  const open = shop.orderable;
  return <span className={open ? 'open' : 'closed'}>{open ? 'เปิดอยู่' : shop.status === 'paused' ? 'พักร้าน' : 'ปิดแล้ว'}</span>;
}

/** Marks the signed-in owner's own shop in the lists: they can open its page to see what buyers see, but not order. */
function OwnTag() {
  return <span className="owntag">🏪 ร้านของคุณ</span>;
}

/** Shop card with 3 dish previews (prototype `shopCard`). */
export function ShopCard({ shop }: { shop: ShopCardDto }) {
  const { me } = useAuth();
  return (
    <Link className="sc" to={`/shop/${shop.id}`}>
      <div className="hd">
        <span className="logoimg">
          <Img src={shop.photoUrl ?? shop.topItems[0]?.photoUrl ?? null} alt="" className="d" />
        </span>
        <div style={{ flex: 1 }}>
          <b style={{ fontFamily: 'Prompt', fontSize: 17 }}>{shop.name}</b>
          {shop.ownerId === me?.id && <OwnTag />}
          <div className="meta">
            {shop.rating && (
              <>
                <span className="stars">★</span> {shop.rating.avg} ({shop.rating.count}) ·{' '}
              </>
            )}
            {shop.ownerNickname}
          </div>
          <div className="meta">
            <OpenText shop={shop} /> · {shop.category} · {shop.menuCount} เมนู
          </div>
          {shop.mode === 'round' ? (
            <span className="rtag2">🛵 {shop.openRound ? `รอบส่ง ${formatThaiTime(shop.openRound.deliverAt)} · ปิดรับ ${formatThaiTime(shop.openRound.cutAt)}` : 'ยังไม่เปิดรอบส่ง'}</span>
          ) : (
            <span className="ntag">
              ⚡ สั่งได้เลย · {shop.zones.map((z) => ZONE_LABELS[z]).join(' / ')}
              {shop.status === 'busy' ? ' (+15 ร้านยุ่ง)' : ''}
            </span>
          )}
        </div>
      </div>
      {shop.topItems.length > 0 && (
        <div className="mini">
          {shop.topItems.map((i) => (
            <div key={i.id}>
              <Img src={i.photoUrl} alt={i.name} className="d" />
              <b className="mini-price">{formatBaht(i.priceSatang)}</b>
              <div className="mini-name">{i.name}</div>
            </div>
          ))}
        </div>
      )}
    </Link>
  );
}

/** Countdown pill to a cut-off (prototype `.cdpill`). */
export function CountdownPill({ to }: { to: string }) {
  const now = useNow(30_000);
  const ms = new Date(to).getTime() - now;
  if (ms <= 0) return <span className="cdpill late">ปิดรับแล้ว</span>;
  const m = Math.round(ms / 60000);
  return <span className="cdpill">ปิดใน {m >= 60 ? `${Math.floor(m / 60)} ชม. ${m % 60} น.` : `${m} นาที`}</span>;
}

/** Pre-order round card (prototype `roundCard`). */
export function RoundCard({ shop }: { shop: ShopCardDto }) {
  const { me } = useAuth();
  const r = shop.openRound;
  return (
    <Link className="rcard" to={`/shop/${shop.id}`}>
      <span className="logoimg">
        <Img src={shop.photoUrl ?? shop.topItems[0]?.photoUrl ?? null} alt="" className="d" />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>{shop.name}</b>
        {shop.ownerId === me?.id && <OwnTag />}
        <div className="meta">
          {shop.ownerNickname}
        </div>
        {r && (
          <div className="meta">
            ส่ง{dayLabel(r.deliverAt)} <b style={{ color: 'var(--brand-deep)' }}>{formatThaiTime(r.deliverAt)}</b> · ปิดรับ {formatThaiTime(r.cutAt)} · {r.name}
          </div>
        )}
      </div>
      {r && <CountdownPill to={r.cutAt} />}
    </Link>
  );
}

/** "สั่งได้เลย" vs "พรีออเดอร์ รอบส่ง" switch with the matching list (prototype `modeList`). */
export function ModeList({ shops: all }: { shops: ShopCardDto[] }) {
  const { me } = useAuth();
  const { L } = useLang();
  const [m, setM] = useState<'now' | 'round'>('now');
  // Your own shop is listed first so you can open it and see your storefront as buyers do;
  // the shop page itself stops you ordering from it.
  const shops = [...all.filter((s) => s.ownerId === me?.id), ...all.filter((s) => s.ownerId !== me?.id)];
  const now = shops.filter((s) => s.mode === 'now');
  const rd = shops.filter((s) => s.mode === 'round' && s.openRound);
  return (
    <>
      <div className="mseg" role="tablist">
        <button role="tab" aria-selected={m === 'now'} className={m === 'now' ? 'on' : ''} onClick={() => setM('now')}>
          <b>⚡ {L('สั่งได้เลย', 'Order now')}</b>
          <span>{L('ทำทันที ได้ของใน 20–45 นาที', 'Ready in 20–45 min')}</span>
        </button>
        <button role="tab" aria-selected={m === 'round'} className={m === 'round' ? 'on r' : 'r'} onClick={() => setM('round')}>
          <b>🛵 {L('พรีออเดอร์ รอบส่ง', 'Pre-order')}</b>
          <span>{L('สั่งล่วงหน้า ส่งตามเวลา', 'Scheduled delivery')}</span>
        </button>
      </div>
      {m === 'now' ? (
        now.length ? (
          <div className="shop-list">{now.map((s) => <ShopCard key={s.id} shop={s} />)}</div>
        ) : (
          <div className="empty">{L('ตอนนี้ไม่มีร้านที่สั่งได้เลย', 'No shops available now')}</div>
        )
      ) : rd.length ? (
        <>
          <p className="meta" style={{ margin: '0 0 10px' }}>
            สั่งก่อนเวลาปิดรับ ร้านทำและส่งพร้อมกันตามรอบ จ่ายเงินหลังได้ของ
          </p>
          <div className="shop-list">{rd.map((s) => (
            <RoundCard key={s.id} shop={s} />
          ))}</div>
        </>
      ) : (
        <div className="empty">{L('ยังไม่มีรอบส่งที่เปิดรับ', 'No open rounds')}</div>
      )}
    </>
  );
}

/** Listing card for second-hand and pre-order items (prototype `card`). */
export function ListingCard({ l }: { l: ListingDto }) {
  return (
    <Link className="card" to={`/market/item/${l.id}`}>
      <Img src={l.photoUrls[0] ?? null} alt={l.title} className="art" />
      <div className="b">
        {l.kind === 'preorder' && l.closeAt && <span className="tag">ปิดรับ {shortDate(l.closeAt)}</span>}
        <h3>{l.title}</h3>
        <div className="price">{formatBaht(l.priceSatang)}</div>
        <div className="meta">
          {l.seller.nickname}
        </div>
      </div>
    </Link>
  );
}

/** Search results: shops with a strip of matching dishes (prototype `sres`). */
export function ShopResults({ q, shops }: { q: string; shops: ShopCardDto[] }) {
  if (!shops.length) return <div className="empty">ไม่พบ “{q}” ลองคำอื่น เช่น กะเพรา ส้มตำ ชาไทย</div>;
  return (
    <>
      <p className="meta" style={{ margin: '4px 0 12px' }}>พบ {shops.length} ร้าน</p>
      {shops.map((s) => (
        <div className="sr" key={s.id}>
          <Link className="srh" to={`/shop/${s.id}`}>
            <span className="logoimg">
              <Img src={s.photoUrl ?? s.topItems[0]?.photoUrl ?? null} alt="" className="d" />
            </span>
            <span style={{ flex: 1 }}>
              <b style={{ fontFamily: 'Prompt', fontSize: 17 }}>{s.name}</b>
              <span className="meta" style={{ display: 'block' }}>
                {s.rating && (
                  <>
                    <span className="stars">★</span> {s.rating.avg} ({s.rating.count}) ·{' '}
                  </>
                )}
                {s.ownerNickname}
              </span>
              <span className="meta" style={{ display: 'block' }}>
                <OpenText shop={s} /> · ส่งฟรีในคอนโด
              </span>
            </span>
          </Link>
          <div className="srs">
            {s.topItems.map((it) => (
              <Link className="srm" key={it.id} to={`/shop/${s.id}?item=${it.id}`}>
                <div className="im">
                  <Img src={it.photoUrl} alt={it.name} className="d" />
                  <span className="add">
                    <IconPlus />
                  </span>
                </div>
                <b>{formatBaht(it.priceSatang).replace('฿', '')}</b>
                <div>{it.name}</div>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
