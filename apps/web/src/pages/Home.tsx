import { type ListingDto, type OrderDto, type Paged, type ShopCardDto } from '@sunnymart/shared';
import { Link, useNavigate } from 'react-router-dom';
import { ListingCard, ModeList, isSnack, shortDate } from '../components/cards';
import { IconBag, Tile } from '../components/icons';
import { ErrorBox, HomeTop, Img, Loading, orderHeadline } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { formatBaht } from '@sunnymart/shared';

const TILES = [
  ['food', 'ร้านอาหาร'],
  ['snack', 'ขนม\nเบเกอรี่'],
  ['used', 'เฟอร์นิเจอร์\nของใช้'],
  ['pre', 'ฝากหิ้ว\nพรีออเดอร์'],
] as const;

export function HomePage() {
  const { me } = useAuth();
  const nav = useNavigate();
  const shops = useApi<ShopCardDto[]>('/shops', { pollMs: 60_000 });
  const pre = useApi<ListingDto[]>('/listings?kind=preorder');
  const used = useApi<ListingDto[]>('/listings?kind=used');
  const active = useApi<Paged<OrderDto>>('/orders?scope=buyer&tab=active&pageSize=10', { pollMs: 20_000 });

  return (
    <>
      <HomeTop room={me?.room ?? ''} onSearch={() => nav('/search')} />
      <ActiveBanner orders={active.data?.items ?? []} />
      <div className="tiles">
        {TILES.map(([k, label]) => (
          <Link key={k} className="tile" to={`/browse/${k}`}>
            <Tile k={k} />
            {label.split('\n').map((t, i) => (
              <span key={i}>{t}</span>
            ))}
          </Link>
        ))}
      </div>

      <div className="sec">
        <h2>ร้านอาหารในคอนโด</h2>
        {shops.error && <ErrorBox message={shops.error} onRetry={shops.reload} />}
        {shops.loading && !shops.data ? <Loading /> : <ModeList shops={(shops.data ?? []).filter((s) => !isSnack(s))} />}
      </div>

      {!!pre.data?.length && (
        <div className="sec">
          <h2>พรีออเดอร์ใกล้ปิดรับ</h2>
          <div className="strip">
            {pre.data.map((l) => (
              <Link key={l.id} className="card" to={`/listing/${l.id}`}>
                <Img src={l.photoUrls[0] ?? null} alt={l.title} className="art" />
                <div className="b">
                  {l.closeAt && <span className="tag">ปิดรับ {shortDate(l.closeAt)}</span>}
                  <h3 style={{ minHeight: 0 }}>{l.title}</h3>
                  <div className="price">{formatBaht(l.priceSatang)}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="sec">
        <h2>เฟอร์นิเจอร์ & ของใช้ มาใหม่</h2>
        {used.data?.length ? (
          <div className="grid">
            {used.data.slice(0, 4).map((l) => (
              <ListingCard key={l.id} l={l} />
            ))}
          </div>
        ) : (
          <p className="meta">ยังไม่มีของลงขาย</p>
        )}
        <div style={{ height: 12 }} />
        <Link className="btn g" to="/browse/used">
          ดูทั้งหมด
        </Link>
        <div style={{ height: 8 }} />
        <Link className="btn g" to="/sell/new">
          + ลงขายของใช้ / พรีออเดอร์
        </Link>
      </div>
    </>
  );
}

/** Blue banner for the most urgent order in progress (prototype `activeBanner`). */
function ActiveBanner({ orders }: { orders: OrderDto[] }) {
  if (!orders.length) return null;
  const rank = (o: OrderDto) => (o.payRequestedAt && o.payment?.status !== 'confirmed' ? 0 : o.status === 'dropped' ? 1 : o.status === 'accepted' ? 2 : 3);
  const sorted = [...orders].sort((a, b) => rank(a) - rank(b));
  const o = sorted[0]!;
  const msg =
    rank(o) === 0
      ? o.payment?.status === 'slip_uploaded'
        ? 'รอร้านยืนยันรับเงิน'
        : 'ของวางแล้ว ไปรับและจ่ายเงินได้เลย'
      : o.status === 'accepted'
        ? 'ร้านกำลังเตรียมของ'
        : o.status === 'pending'
          ? 'รอร้านยืนยัน'
          : orderHeadline(o).text;
  return (
    <Link className="ab" to={`/order/${o.id}`}>
      <IconBag />
      <span>
        <b>{msg}</b>
        <small>
          {o.shop?.name ?? o.listing?.title}
          {o.status === 'dropped' && o.zone !== 'door' ? ` · ตึก ${o.zone}${o.slot ? ` ช่อง ${o.slot}` : ''}` : ''}
          {sorted.length > 1 ? ` · และอีก ${sorted.length - 1} ออเดอร์` : ''}
        </small>
      </span>
      <span className="go">›</span>
    </Link>
  );
}
