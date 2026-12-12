import { ZONE_LABELS, formatThaiTime, type ListingDto, type OrderDto, type Paged, type ShopCardDto } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../components/Logo';
import { Empty, ErrorBox, Img, Loading, Money, Segmented, StatusPill } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';

type Tab = 'now' | 'round' | 'used';

export function HomePage() {
  const { me } = useAuth();
  const [tab, setTab] = useState<Tab>('now');
  const [q, setQ] = useState('');
  const query = q.trim() ? `&q=${encodeURIComponent(q.trim())}` : '';
  const shops = useApi<ShopCardDto[]>(tab === 'used' ? null : `/shops?mode=${tab}${query}`, { pollMs: 60_000 });
  const listings = useApi<ListingDto[]>(tab === 'used' ? `/listings?${query.slice(1)}` : null);
  const active = useApi<Paged<OrderDto>>('/orders?scope=buyer&tab=active&pageSize=3', { pollMs: 20_000 });

  return (
    <main className="page">
      <header className="home-head">
        <Logo />
        <Link to="/me" className="bld-chip" aria-label="เปลี่ยนตึกที่รับของ">
          📍 รับที่ตึก {me?.building}
        </Link>
      </header>
      <div className="home-search">
        <input type="search" placeholder="อยากกินอะไร ค้นหาร้านหรือเมนู" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" />
      </div>

      {active.data?.items.map((o) => (
        <Link key={o.id} to={`/order/${o.id}`} className="active-order">
          <span>
            <b>{o.shop?.name ?? o.listing?.title}</b> · #{o.number}
          </span>
          <StatusPill order={o} />
        </Link>
      ))}

      <div className="pad">
        <Segmented
          label="ประเภท"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'now', label: '⚡ สั่งได้เลย' },
            { value: 'round', label: '🛵 พรีออเดอร์' },
            { value: 'used', label: '🛍 ของมือสอง' },
          ]}
        />
      </div>

      {tab !== 'used' && (
        <section className="list">
          {shops.loading && !shops.data && <Loading />}
          {shops.error && <ErrorBox message={shops.error} onRetry={shops.reload} />}
          {shops.data?.length === 0 && (
            <Empty icon="🍳" title={q ? 'ไม่พบร้านที่ค้นหา' : 'ยังไม่มีร้านในหมวดนี้'}>
              ชวนเพื่อนบ้านมาเปิดร้านได้ที่แท็บ "ร้านของฉัน"
            </Empty>
          )}
          {shops.data?.map((s) => <ShopCard key={s.id} shop={s} />)}
        </section>
      )}

      {tab === 'used' && (
        <section className="list">
          <Link to="/sell/new" className="btn btn-outline">
            + ลงขายของ
          </Link>
          {listings.loading && !listings.data && <Loading />}
          {listings.data?.length === 0 && <Empty icon="🛍" title="ยังไม่มีของลงขาย" />}
          <div className="grid2">
            {listings.data?.map((l) => (
              <Link key={l.id} to={`/listing/${l.id}`} className="listing-card">
                <Img src={l.photoUrls[0] ?? null} alt={l.title} className="listing-img" />
                <div className="listing-body">
                  <div className="clamp2">{l.title}</div>
                  <b>
                    <Money satang={l.priceSatang} />
                  </b>
                  <div className="note">
                    {l.kind === 'preorder' ? `พรีออเดอร์ · ปิด ${l.closeAt ? formatThaiTime(l.closeAt) : ''}` : `ห้อง ${l.seller.room}`}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function ShopCard({ shop }: { shop: ShopCardDto }) {
  const closedText = shop.mode === 'round' ? 'ยังไม่เปิดรอบ' : shop.status === 'paused' ? 'ร้านพักอยู่' : 'นอกเวลาเปิด';
  return (
    <Link to={`/shop/${shop.id}`} className={`shop-card ${shop.orderable ? '' : 'dim'}`}>
      <Img src={shop.photoUrl} alt="" className="shop-img" />
      <div className="shop-body">
        <b>{shop.name}</b>
        <div className="note">
          {shop.category} · ห้อง {shop.ownerRoom}
          {shop.rating && (
            <>
              {' '}
              · <span className="star">★</span> {shop.rating.avg} ({shop.rating.count})
            </>
          )}
        </div>
        <div className="note">
          {shop.openRound
            ? `🛵 ${shop.openRound.name} ปิดรับ ${formatThaiTime(shop.openRound.cutAt)} · ส่ง ${formatThaiTime(shop.openRound.deliverAt)}`
            : shop.zones.map((z) => ZONE_LABELS[z]).join(' / ')}
        </div>
        {!shop.orderable && <span className="pill pill-bad">{closedText}</span>}
        {shop.orderable && shop.status === 'busy' && <span className="pill pill-wait">ร้านยุ่ง รอนานขึ้นนิด</span>}
      </div>
    </Link>
  );
}
