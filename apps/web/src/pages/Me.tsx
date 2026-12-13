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
    <>
      <div className="top">
        <div className="row">
          <div className="seller">
            <span className="av" style={{ background: '#1d1a10', color: 'var(--sun)', width: 56, height: 56, fontSize: 22 }}>
              {me.nickname.slice(0, 1)}
            </span>
            <div>
              <b style={{ fontSize: 20, fontFamily: 'Prompt' }}>{me.nickname}</b>
              <div>
                ห้อง {me.room} · รับของที่ตึก {me.building}
              </div>
              <div style={{ fontSize: 14, opacity: 0.8 }}>
                {me.phoneMasked} · {me.condoName}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="pad">
        <Link className="btn g" to="/seller">
          ดูร้านของฉัน
        </Link>
        <label>จุดวางของประจำ</label>
        <div className="chips2">
          {(['A', 'B'] as const).map((b) => (
            <button key={b} className={`chip ${me.building === b ? 'on' : ''}`} disabled={busy} onClick={() => me.building !== b && setBuilding(b)}>
              ตึก {b}
            </button>
          ))}
        </div>
        <p className="note">ตอนสั่งจะเลือกตึกนี้ไว้ให้ก่อน เปลี่ยนได้ในหน้าสั่ง</p>
        <label htmlFor="pp">PromptPay สำหรับรับเงิน (ขายของมือสอง)</label>
        <div className="two" style={{ gridTemplateColumns: '1fr auto' }}>
          <input id="pp" inputMode="numeric" placeholder="เบอร์โทรหรือเลขบัตรประชาชน" value={pp} onChange={(e) => setPp(e.target.value)} />
          <button className="btn" style={{ width: 'auto', padding: '0 18px' }} disabled={busy || !pp} onClick={() => run(() => api('/me/promptpay', { method: 'PUT', body: { promptpayId: pp } }), 'บันทึก PromptPay แล้ว').then(() => setPp('')).catch(() => undefined)}>
            บันทึก
          </button>
        </div>
        <p className="note">ร้านอาหารตั้ง PromptPay แยกในหน้าตั้งค่าร้าน</p>
      </div>
      <section className="box" style={{ margin: '12px 16px' }}>
        <div className="kv">
          <b>ของที่ฉันลงขาย</b>
          <Link to="/sell/new" className="lnk">+ ลงขาย</Link>
        </div>
        {listings.data?.length === 0 && <p className="note">ยังไม่มี</p>}
        {listings.data?.map((l) => (
          <Link key={l.id} to={`/listing/${l.id}`} className="kv posrow">
            <span>{l.title}</span>
            <span><Money satang={l.priceSatang} /> · {l.status === 'active' ? `เหลือ ${l.qty}` : l.status === 'sold' ? 'ขายแล้ว' : 'ปิดแล้ว'}</span>
          </Link>
        ))}
      </section>
      {me.role === 'admin' && (
        <section className="pad">
          <Link to="/admin" className="btn g">🛡 หน้าแอดมิน</Link>
        </section>
      )}
      <section className="pad">
        <details className="box">
          <summary>ความเป็นส่วนตัวของข้อมูล</summary>
          <p>เราเก็บเบอร์โทรเต็มและสลิปโอนเงินแบบเข้ารหัส 1 ปีหลังออเดอร์จบ เพื่อใช้ตรวจสอบเมื่อมีข้อพิพาทหรือการโกง เฉพาะแอดมินเปิดดูได้ และทุกครั้งที่เปิดดูจะถูกบันทึกไว้ คนอื่นเห็นแค่ชื่อเล่นและเลขห้อง แชทในออเดอร์ลบอัตโนมัติ 12 ชั่วโมงหลังออเดอร์จบ</p>
        </details>
        <button className="btn g" onClick={() => void signOut()}>ออกจากระบบ</button>
      </section>
    </>
  );
}
