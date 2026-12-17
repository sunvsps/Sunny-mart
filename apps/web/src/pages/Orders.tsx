import { formatBaht, formatThaiTime, type OrderDto, type Paged } from '@sunnymart/shared';
import { Link } from 'react-router-dom';
import { EmptyOrders } from '../components/EmptyOrders';
import { DeliveryPhotoButton, ErrorBox, Loading, StatusPill, TopBar } from '../components/ui';
import { useApi } from '../lib/hooks';

/** Food orders bought by the current user. */
export function OrdersPage() {
  const active = useApi<Paged<OrderDto>>('/orders?scope=buyer&kind=food&tab=active&pageSize=50', { pollMs: 15_000 });
  const past = useApi<Paged<OrderDto>>('/orders?scope=buyer&kind=food&tab=past&pageSize=30');
  const row = (o: OrderDto) => {
    const w = o.seller;
    return (
      <div key={o.id} className="oc oc-wrap">
        <Link className="ocmain" to={`/order/${o.id}`}>
          <b>{o.shop?.name ?? o.listing?.title}</b>
          <div className="meta">{o.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</div>
          <div className="meta">
            จาก {w.nickname} · {formatBaht(o.totalSatang)} · {formatThaiTime(o.placedAt)}
          </div>
          <StatusPill order={o} />
        </Link>
        {o.status === 'completed' && o.shop && (
          <Link className="qa" to={`/shop/${o.shop.id}`} aria-label={`สั่งอีกครั้งจาก ${o.shop.name}`}>
            สั่งอีกครั้ง
          </Link>
        )}
        {o.status === 'completed' && o.deliveryPhotoUrl && <div className="order-evidence"><DeliveryPhotoButton path={o.deliveryPhotoUrl} /></div>}
      </div>
    );
  };
  return (
    <>
      <TopBar title="ออเดอร์ของฉัน" back={false} />
      <div className="sec">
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
        {active.data && past.data && !active.data.items.length && !past.data.items.length && (
          <EmptyOrders hint="เมื่อคุณสั่งอาหาร ออเดอร์ของคุณจะแสดงที่นี่" action={<Link className="btn g empty-orders-go" to="/food">ดูร้านอาหาร</Link>} />
        )}
      </div>
    </>
  );
}
