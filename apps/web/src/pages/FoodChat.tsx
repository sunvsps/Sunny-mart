import type { OrderDto, Paged } from '@sunnymart/shared';
import { Link } from 'react-router-dom';
import { Loading, TopBar } from '../components/ui';
import { useApi } from '../lib/hooks';

export function FoodChatPage() {
  const orders = useApi<Paged<OrderDto>>('/orders?scope=buyer&kind=food&tab=active&pageSize=50');
  return (
    <>
      <TopBar title="แชท" back={false} />
      <div className="pad">
        {!orders.data && <Loading />}
        {orders.data?.items.map((o) => (
          <Link className="box" style={{ display: 'block' }} key={o.id} to={`/order/${o.id}/chat`}>
            <b>{o.shop?.name ?? o.seller.nickname}</b>
            <div className="meta">ออเดอร์ #{o.number} · เปิดแชท</div>
          </Link>
        ))}
        {orders.data?.items.length === 0 && <div className="empty">ยังไม่มีแชทออเดอร์</div>}
      </div>
    </>
  );
}
