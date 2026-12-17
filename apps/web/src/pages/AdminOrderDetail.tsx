import { formatThaiDateTime, REPORT_REASONS } from '@sunnymart/shared';
import { useApi } from '../lib/hooks';

const steps = { placedAt:'สั่งซื้อ', acceptedAt:'ร้านรับรายการ', droppedAt:'ส่งมอบ', payRequestedAt:'แจ้งชำระเงิน', slipAt:'ส่งสลิป', completedAt:'สำเร็จ', cancelledAt:'ยกเลิก' };
type Detail = Record<keyof typeof steps, string | null> & {
  number: number; status: string; endedAt: string | null; cancelReason: string | null; totalSatang: number;
  shop: {name:string} | null; listing: {title:string} | null; buyer:{nickname:string};
  items: { name:string; qty:number; unitPriceSatang:number }[];
  reports: { id:string; reason:keyof typeof REPORT_REASONS; status:string }[];
};
export function AdminOrderDetail({ id, close }: { id:string; close:()=>void }) {
  const { data, error, reload } = useApi<Detail>('/admin/orders/' + id);
  const events = data ? (Object.keys(steps) as (keyof typeof steps)[]).flatMap(key => data[key] ? [{ time:data[key], label:steps[key] }] : []) : [];
  if (data?.status === 'rejected' && data.endedAt) events.push({time:data.endedAt,label:'ร้านปฏิเสธรายการ'});
  return <section className="admin-panel order-inspector" aria-label="รายละเอียดออเดอร์"><header className="admin-tools">
    <h2>รายละเอียดออเดอร์ {data && '#' + data.number}</h2><button onClick={close}>ปิดรายละเอียด</button></header>
    {error ? <p role="alert">{error} <button onClick={reload}>ลองอีกครั้ง</button></p> : !data ? <p>กำลังโหลด…</p> : <>
      <p>{data.shop?.name ?? data.listing?.title} · ผู้ซื้อ {data.buyer.nickname}</p>
      <div className="order-columns"><div><h3>รายการสั่งซื้อ</h3>{data.items.map((item,i) => <p key={i}>{item.qty} × {item.name} · ฿{(item.unitPriceSatang / 100).toLocaleString()} / ชิ้น</p>)}
      <strong>รวม ฿{(data.totalSatang/100).toLocaleString()}</strong>
      {data.cancelReason && <p>เหตุผลที่ยกเลิก · {data.cancelReason}</p>}
      <h3>เรื่องร้องเรียน ({data.reports.length})</h3>{data.reports.map(r => <p key={r.id}>{REPORT_REASONS[r.reason] ?? r.reason} · {r.status}</p>)}</div>
      <div><h3>ลำดับเหตุการณ์</h3><ol>{events.sort((a,b) => a.time.localeCompare(b.time)).map(e => <li key={e.label}><b>{e.label}</b> · {formatThaiDateTime(e.time)}</li>)}</ol></div></div></>}
  </section>;
}
