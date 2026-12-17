import { formatThaiDateTime } from '@sunnymart/shared';
import { AdminOrderDetail } from './AdminOrderDetail';
import { useState } from 'react';
import { useApi } from '../lib/hooks';

type Order = { id: string; number: number; placedAt: string; totalSatang: number; status: string;
  shop: { name: string } | null; listing: { title: string } | null; payment: { status: string } | null; buyer: { nickname: string } };
type Shop = { id: string; name: string; category: string; status: string; owner: { nickname: string }; _count: { orders: number; reviews: number } };
const labels: Record<string, string> = {
  pending: 'รอรับรายการ', accepted: 'รับแล้ว', dropped: 'ส่งแล้ว', completed: 'สำเร็จ', cancelled: 'ยกเลิก', rejected: 'ปฏิเสธ',
  awaiting_slip: 'รอสลิป', slip_uploaded: 'รอตรวจสลิป', confirmed: 'ยืนยันแล้ว', not_received: 'แจ้งว่าไม่ได้เงิน',
  open: 'เปิด', busy: 'คิวเต็ม', paused: 'พักร้าน',
};

export function AdminDirectory({ shops = false, initialQueue = 'all' }: { shops?: boolean; initialQueue?: string }) {
  const [orderId, setOrderId] = useState('');
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [queue, setQueue] = useState(initialQueue);
  const params = new URLSearchParams({ page: String(page), q, queue });
  const { data, loading, error, reload } = useApi<{ items: (Order | Shop)[]; total: number }>(
    '/admin/' + (shops ? 'shops' : 'orders') + '?' + params);
  const headers = shops ? ['ร้านค้า', 'หมวด', 'เจ้าของร้าน', 'สถานะ', 'ออเดอร์สะสม', 'รีวิว'] :
    ['ออเดอร์', 'เวลา', 'ร้าน / ประกาศ', 'ผู้ซื้อ', 'ยอดรวม', 'สถานะ', 'การชำระเงิน'];
  return <section className="admin-panel">
    {orderId && <AdminOrderDetail key={orderId} id={orderId} close={() => setOrderId('')} />}
    <div className="admin-tools"><input type="search" value={q} maxLength={80} aria-label="ค้นหา"
      placeholder={shops ? 'ค้นหาชื่อร้าน' : 'ค้นหาเลขออเดอร์ ชื่อร้าน หรือประกาศ'}
      onChange={e => { setQ(e.target.value); setPage(1); }} />
      {!shops && <select aria-label="กรองออเดอร์" value={queue} onChange={e => { setQueue(e.target.value); setPage(1); }}>
        <option value="all">ทุกออเดอร์</option><option value="pending">รอรับรายการ</option>
        <option value="accepted">รับรายการแล้ว</option><option value="dropped">ส่งแล้ว</option><option value="completed">สำเร็จ</option><option value="cancelled">ยกเลิก / ปฏิเสธ</option><option value="slips">รอตรวจสลิป</option><option value="disputed">แจ้งว่าไม่ได้เงิน</option>
      </select>}</div>
    {error ? <p role="alert">{error} <button onClick={reload}>ลองอีกครั้ง</button></p> : loading ? <p>กำลังโหลด…</p> : data && <>
      <div className="admin-table-wrap"><table><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{data.items.map(row => {
          const cells = 'number' in row ? ['#' + row.number, formatThaiDateTime(row.placedAt), row.shop?.name ?? row.listing?.title,
            row.buyer.nickname, (row.totalSatang / 100).toLocaleString('th-TH', {style:'currency',currency:'THB'}),
            labels[row.status] ?? row.status, row.payment && (labels[row.payment.status] ?? row.payment.status)] :
            [row.name, row.category, row.owner.nickname, labels[row.status] ?? row.status, row._count.orders, row._count.reviews];
          return <tr key={row.id}>{cells.map((cell, i) => <td key={i}>{i === 0 && 'number' in row ? <button className="order-ref" onClick={() => {setOrderId(row.id); window.scrollTo(0,0);}}>{cell}</button> : cell ?? '—'}</td>)}</tr>;
        })}</tbody></table></div>
      {!data.items.length && <p>ไม่พบรายการตามเงื่อนไขนี้</p>}
      <footer className="admin-tools"><span>{data.total} รายการ · หน้า {page}</span>
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>ก่อนหน้า</button>
        <button disabled={page * 25 >= data.total} onClick={() => setPage(page + 1)}>ถัดไป</button></footer>
    </>}
  </section>;
}
