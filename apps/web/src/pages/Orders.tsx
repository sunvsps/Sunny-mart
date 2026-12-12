import { formatThaiDateTime, type OrderDto, type Paged } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Empty, ErrorBox, Loading, Money, Segmented, StatusPill, TopBar } from '../components/ui';
import { useApi } from '../lib/hooks';

export function OrdersPage() {
  const [tab, setTab] = useState<'active' | 'past'>('active');
  const { data, error, reload } = useApi<Paged<OrderDto>>(`/orders?scope=buyer&tab=${tab}`, { pollMs: 15_000 });
  return (
    <main className="page">
      <TopBar title="ออเดอร์ของฉัน" back={false} />
      <div className="pad">
        <Segmented label="สถานะ" value={tab} onChange={setTab} options={[{ value: 'active', label: 'กำลังดำเนินการ' }, { value: 'past', label: 'ประวัติ' }]} />
      </div>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data?.items.length === 0 && <Empty icon="🧾" title={tab === 'active' ? 'ยังไม่มีออเดอร์ที่กำลังทำ' : 'ยังไม่มีประวัติ'} />}
      <section className="list">
        {data?.items.map((o) => (
          <Link key={o.id} to={`/order/${o.id}`} className="order-card">
            <div className="row-between">
              <b>{o.shop?.name ?? o.listing?.title}</b>
              <StatusPill order={o} />
            </div>
            <div className="note">
              #{o.number} · {formatThaiDateTime(o.placedAt)} · {o.items.map((i) => `${i.name} x${i.qty}`).join(', ')}
            </div>
            <b>
              <Money satang={o.totalSatang} />
            </b>
          </Link>
        ))}
      </section>
    </main>
  );
}
