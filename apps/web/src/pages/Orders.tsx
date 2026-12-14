import { formatBaht, formatThaiTime, type OrderDto, type Paged } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBox, Loading, Segmented, StatusPill, TopBar } from '../components/ui';
import { useApi } from '../lib/hooks';

/** My orders, bought and sold (prototype `vOrders`). */
export function OrdersPage() {
  const [seg, setSeg] = useState<'buyer' | 'seller'>('buyer');
  const active = useApi<Paged<OrderDto>>(`/orders?scope=${seg}&kind=food&tab=active&pageSize=50`, { pollMs: 15_000 });
  const past = useApi<Paged<OrderDto>>(`/orders?scope=${seg}&kind=food&tab=past&pageSize=30`);
  const row = (o: OrderDto) => {
    const w = seg === 'buyer' ? o.seller : o.buyer;
    return (
      <div key={o.id} className="oc">
        <Link className="ocmain" to={`/order/${o.id}`}>
          <b>{o.shop?.name ?? o.listing?.title}</b>
          <div className="meta">{o.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</div>
          <div className="meta">
            {seg === 'buyer' ? 'จาก ' : 'ลูกค้า '}
            {w.nickname} · {formatBaht(o.totalSatang)} · {formatThaiTime(o.placedAt)}
          </div>
          <StatusPill order={o} />
        </Link>
        {seg === 'buyer' && o.status === 'completed' && o.shop && (
          <Link className="qa" to={`/shop/${o.shop.id}`} aria-label={`สั่งอีกครั้งจาก ${o.shop.name}`}>
            สั่งอีกครั้ง
          </Link>
        )}
      </div>
    );
  };
  return (
    <>
      <TopBar title="ออเดอร์ของฉัน" back={false} />
      <Segmented label="ที่ซื้อหรือที่ขาย" value={seg} onChange={setSeg} options={[{ value: 'buyer', label: 'ที่ซื้อ' }, { value: 'seller', label: 'ที่ขาย' }]} />
      <div className="sec">
        {seg === 'seller' && (
          <Link className="btn y" style={{ marginBottom: 12 }} to="/seller/sales">
            สรุปยอดขาย (POS)
          </Link>
        )}
        {active.error && <ErrorBox message={active.error} onRetry={active.reload} />}
        {!active.data && !active.error && <Loading />}
        {!!active.data?.items.length && (
          <>
            <div className="oh">กำลังดำเนินการ</div>
            {active.data.items.map(row)}
          </>
        )}
        {!!past.data?.items.length && (
          <>
            <div className="oh">ประวัติ</div>
            {past.data.items.map(row)}
          </>
        )}
        {active.data && past.data && !active.data.items.length && !past.data.items.length && <div className="empty">ยังไม่มีออเดอร์</div>}
      </div>
    </>
  );
}
