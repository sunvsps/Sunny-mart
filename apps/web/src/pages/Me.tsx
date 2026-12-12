import { type Building, type ListingDto, type Me } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Money, TopBar } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAction, useApi } from '../lib/hooks';

export function MePage() {
  const { me, signOut, setMe } = useAuth();
  const listings = useApi<ListingDto[]>('/my/listings');
  const [pp, setPp] = useState('');
  const { busy, run } = useAction();
  if (!me) return null;
  const setBuilding = (building: Building) => run(async () => setMe(await api<Me>('/me', { method: 'PATCH', body: { building } })), `รับของที่ตึก ${building}`).catch(() => undefined);

  return (
    <main className="page">
      <TopBar title="ฉัน" back={false} />
      <section className="pad hello">
        <span className="avatar">{me.nickname.slice(0, 1)}</span>
        <div>
          <b>{me.nickname}</b>
          <div className="note">ห้อง {me.room} · {me.phoneMasked}</div>
          <div className="note">{me.condoName}</div>
        </div>
      </section>
      <section className="card-block">
        <b>รับของที่ตึกไหนเป็นประจำ</b>
        <div className="chips">
          {(['A', 'B'] as const).map((b) => (
            <button key={b} className={`chip ${me.building === b ? 'on' : ''}`} disabled={busy} onClick={() => me.building !== b && setBuilding(b)}>ตึก {b}</button>
          ))}
        </div>
        <p className="note">ระบบเลือกตึกนี้ไว้ให้ก่อนตอนสั่ง เปลี่ยนได้ในหน้าตะกร้า</p>
      </section>
      <section className="card-block">
        <b>PromptPay สำหรับขายของมือสอง</b>
        <div className="row">
          <input inputMode="numeric" placeholder="เบอร์โทรหรือเลขบัตรประชาชน" value={pp} onChange={(e) => setPp(e.target.value)} aria-label="PromptPay" />
          <button className="btn btn-primary small" disabled={busy || !pp} onClick={() => run(() => api('/me/promptpay', { method: 'PUT', body: { promptpayId: pp } }), 'บันทึก PromptPay แล้ว').then(() => setPp('')).catch(() => undefined)}>บันทึก</button>
        </div>
        <p className="note">ร้านอาหารตั้ง PromptPay แยกในหน้าตั้งค่าร้าน</p>
      </section>
      <section className="card-block">
        <div className="row-between">
          <b>ของที่ฉันลงขาย</b>
          <Link to="/sell/new" className="btn-link">+ ลงขาย</Link>
        </div>
        {listings.data?.length === 0 && <p className="note">ยังไม่มี</p>}
        {listings.data?.map((l) => (
          <Link key={l.id} to={`/listing/${l.id}`} className="row-between line">
            <span>{l.title}</span>
            <span><Money satang={l.priceSatang} /> · {l.status === 'active' ? `เหลือ ${l.qty}` : l.status === 'sold' ? 'ขายแล้ว' : 'ปิดแล้ว'}</span>
          </Link>
        ))}
      </section>
      {me.role === 'admin' && (
        <section className="pad">
          <Link to="/admin" className="btn btn-outline">🛡 หน้าแอดมิน</Link>
        </section>
      )}
      <section className="pad">
        <details className="privacy">
          <summary>ความเป็นส่วนตัวของข้อมูล</summary>
          <p>เราเก็บเบอร์โทรเต็มและสลิปโอนเงินแบบเข้ารหัส 1 ปีหลังออเดอร์จบ เพื่อใช้ตรวจสอบเมื่อมีข้อพิพาทหรือการโกง เฉพาะแอดมินเปิดดูได้ และทุกครั้งที่เปิดดูจะถูกบันทึกไว้ คนอื่นเห็นแค่ชื่อเล่นและเลขห้อง แชทในออเดอร์ลบอัตโนมัติ 12 ชั่วโมงหลังออเดอร์จบ</p>
        </details>
        <button className="btn btn-ghost" onClick={() => void signOut()}>ออกจากระบบ</button>
      </section>
    </main>
  );
}
