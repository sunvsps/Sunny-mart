import { useState } from 'react';
import { useApi } from '../lib/hooks';

type Day = { day: string; orders: number; completed: number; lost: number; sales: number; gp: number };
const money = (satang: number) => (satang / 100).toLocaleString('th-TH', {style: 'currency', currency: 'THB'});
const columns = ['วันที่', 'ออเดอร์', 'สำเร็จ', 'ยกเลิก / ปฏิเสธ', 'ยอดขาย (บาท)', 'GP (บาท)'];
function download(rows: Day[], channel: string) {
  const csv = [columns, ...rows.map(r => [r.day, r.orders, r.completed, r.lost, r.sales / 100, r.gp / 100])];
  const url = URL.createObjectURL(new Blob(['\ufeff', csv.map(row => row.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'SunnyMart-' + channel + '-' + rows[0]?.day + '-' + rows.at(-1)?.day + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function AdminPerformance() {
  const [days, setDays] = useState(7);
  const [channel, setChannel] = useState('all');
  return <section><div className="admin-tools performance-tools">
    <label>ช่วงเวลา <select value={days} onChange={e => setDays(Number(e.target.value))}>{[7,30,90].map(n => <option key={n} value={n}>{n} วันล่าสุด</option>)}</select></label>
    <label>ช่องทาง <select value={channel} onChange={e => setChannel(e.target.value)}><option value="all">ทุกช่องทาง</option><option value="shop">ร้านอาหาร</option><option value="listing">ประกาศซื้อขาย</option></select></label>
  </div><Results key={days + channel} days={days} channel={channel}/></section>;
}
function Results({ days, channel }: { days: number; channel: string }) {
  const { data, error, reload } = useApi<Day[]>('/admin/performance?days=' + days + '&channel=' + channel);
  if (error) return <p role="alert">{error} <button onClick={reload}>ลองอีกครั้ง</button></p>;
  if (!data) return <p>กำลังโหลดรายงาน…</p>;
  const total = data.reduce((t, d) => ({ sales:t.sales+d.sales, orders:t.orders+d.orders, completed:t.completed+d.completed, lost:t.lost+d.lost }), {sales:0, orders:0, completed:0, lost:0});
  const peak = Math.max(1, ...data.map(d => d.sales));
  return <><div className="admin-kpis performance-kpis">{[
    ['ยอดออเดอร์สำเร็จ', money(total.sales)], ['ออเดอร์ทั้งหมด', total.orders],
    ['เฉลี่ยต่อออเดอร์สำเร็จ', total.completed ? money(total.sales / total.completed) : '—'], ['ยกเลิก / ปฏิเสธ', total.lost],
  ].map(([label,value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    <article className="admin-panel"><h2>ยอดขายรายวัน</h2><p>รวมออเดอร์ที่สำเร็จ แยกตามวันที่สั่งซื้อในเวลาไทย</p>
      <div className="sales-bars" aria-hidden="true">{data.map(d => <div key={d.day} title={d.day + ' · ' + money(d.sales)} style={{height:(d.sales / peak * 100) + '%'}}/>)}</div>
      <div className="sales-axis"><span>{data[0]?.day}</span><span>{data.at(-1)?.day}</span></div>
    </article><article className="admin-panel"><header className="admin-tools"><h2>รายงานตามวันสั่งซื้อ</h2><button onClick={() => download(data, channel)}>ดาวน์โหลด CSV</button></header>
      <div className="admin-table-wrap"><table><thead><tr>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{[...data].reverse().map(d => <tr key={d.day}><td>{d.day}</td><td>{d.orders}</td><td>{d.completed}</td><td>{d.lost}</td><td>{money(d.sales)}</td><td>{money(d.gp)}</td></tr>)}</tbody></table></div>
    </article></>;
}
