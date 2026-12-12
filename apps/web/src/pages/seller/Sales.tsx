import { formatThaiDateTime, type SalesSummaryDto } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loading, Money, PAY_STATUS_TH, Segmented, StatusPill, TopBar } from '../../components/ui';
import { fetchBlob } from '../../lib/api';
import { toast, useApi } from '../../lib/hooks';

/** UC-16 POS-style summary: today / 7 days / all, paid vs outstanding, chase list, CSV. */
export function SalesPage() {
  const [range, setRange] = useState<'today' | '7d' | 'all'>('today');
  const [page, setPage] = useState(1);
  const { data } = useApi<SalesSummaryDto>(`/my/sales?range=${range}&page=${page}&pageSize=20`, { pollMs: 30_000 });
  const pages = data ? Math.max(1, Math.ceil(data.orders.total / data.orders.pageSize)) : 1;

  const downloadCsv = async () => {
    try {
      const blob = await fetchBlob(`/my/sales.csv?range=${range}`);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `sunnymart-sales-${range}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      toast('ดาวน์โหลดไม่สำเร็จ', 'error');
    }
  };

  return (
    <main className="page">
      <TopBar title="สรุปยอดขาย" right={<button className="btn-link" onClick={downloadCsv}>CSV</button>} />
      <div className="pad">
        <Segmented label="ช่วงเวลา" value={range} onChange={(r) => { setRange(r); setPage(1); }} options={[{ value: 'today', label: 'วันนี้' }, { value: '7d', label: '7 วัน' }, { value: 'all', label: 'ทั้งหมด' }]} />
      </div>
      {!data && <Loading />}
      {data && (
        <>
          <section className="pos">
            <div className="pos-main">
              <span>ได้เงินแล้ว</span>
              <b><Money satang={data.totals.paidSatang} /></b>
            </div>
            <div className="pos-grid">
              <div><span>ค้างรับ</span><b className={data.totals.outstandingSatang ? 'late' : ''}><Money satang={data.totals.outstandingSatang} /></b></div>
              <div><span>ออเดอร์</span><b>{data.totals.orders}</b></div>
              <div><span>GP</span><b><Money satang={data.totals.gpSatang} /></b></div>
              <div><span>สุทธิ</span><b><Money satang={data.totals.netSatang} /></b></div>
            </div>
          </section>

          {data.chase.length > 0 && (
            <section className="card-block warn">
              <b>💸 ต้องตามเงิน ({data.chase.length})</b>
              {data.chase.map((c) => (
                <Link key={c.orderId} to={`/order/${c.orderId}`} className="row-between line">
                  <span>#{c.number} {c.buyer} ห้อง {c.room}<br /><span className="note">{PAY_STATUS_TH[c.paymentStatus as keyof typeof PAY_STATUS_TH] ?? c.paymentStatus}</span></span>
                  <b><Money satang={c.totalSatang} /></b>
                </Link>
              ))}
            </section>
          )}

          {data.topItems.length > 0 && (
            <section className="card-block">
              <b>🏆 ขายดี</b>
              {data.topItems.map((t, i) => (
                <div key={t.name} className="row-between line">
                  <span>{i + 1}. {t.name}</span>
                  <span>{t.qty} ที่ · <Money satang={t.salesSatang} /></span>
                </div>
              ))}
            </section>
          )}

          <section className="card-block">
            <b>รายการออเดอร์ ({data.orders.total})</b>
            {data.orders.items.map((o) => (
              <Link key={o.id} to={`/order/${o.id}`} className="row-between line">
                <span>#{o.number} {o.buyer.nickname}<br /><span className="note">{formatThaiDateTime(o.placedAt)}</span></span>
                <span className="right"><Money satang={o.totalSatang} /><br /><StatusPill order={o} /></span>
              </Link>
            ))}
            {pages > 1 && (
              <div className="pager">
                <button className="btn btn-ghost small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹ ก่อนหน้า</button>
                <span>หน้า {page}/{pages}</span>
                <button className="btn btn-ghost small" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>ถัดไป ›</button>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
