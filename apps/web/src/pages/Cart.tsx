import { ZONE_LABELS, type CheckoutBody, type OrderDto, type Zone } from '@sunnymart/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Empty, Img, Money, TopBar } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCart } from '../lib/cart';
import { useAction } from '../lib/hooks';

export function CartPage() {
  const cart = useCart();
  const { me } = useAuth();
  const nav = useNavigate();
  const [zone, setZone] = useState<Zone>(me?.building ?? 'A');
  const { busy, run } = useAction();

  if (!cart.shops.length)
    return (
      <main className="page">
        <TopBar title="ตะกร้า" back={false} />
        <Empty icon="🧺" title="ตะกร้ายังว่าง">
          <Link to="/">ไปเลือกร้านกันเลย</Link>
        </Empty>
      </main>
    );

  const place = () =>
    run(async () => {
      const body: CheckoutBody = {
        zone,
        shops: cart.shops.map((s) => ({
          shopId: s.shopId,
          roundId: s.roundId,
          note: s.note || null,
          lines: s.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, optionIds: l.optionIds, note: l.note || null })),
        })),
      };
      const res = await api<{ orders: OrderDto[] }>('/checkout', { body });
      cart.clear();
      nav(res.orders.length === 1 ? `/order/${res.orders[0]!.id}` : '/orders', { replace: true });
    }, 'สั่งแล้ว รอร้านยืนยัน ยังไม่ต้องจ่ายเงิน').catch(() => undefined);

  return (
    <main className="page">
      <TopBar title="ตะกร้า" back={false} />
      <section className="pad">
        <label>รับของที่</label>
        <div className="chips">
          {(['A', 'B', 'door'] as const).map((z) => (
            <button key={z} type="button" className={`chip ${zone === z ? 'on' : ''}`} onClick={() => setZone(z)}>
              {ZONE_LABELS[z]}
            </button>
          ))}
        </div>
        <p className="note">ร้านวางของที่ช่องส่งอาหาร ถ่ายรูปถุงและบอกเลขช่องให้</p>
      </section>

      {cart.shops.map((s) => {
        const sub = s.lines.reduce((n, l) => n + l.qty * l.unitSatang, 0);
        return (
          <section key={s.shopId} className="card-block">
            <div className="row-between">
              <b>
                {s.shopName}
                {s.roundName && <span className="pill pill-blue">{s.roundName}</span>}
              </b>
              <button className="btn-link" onClick={() => cart.removeShop(s.shopId)}>
                ลบร้านนี้
              </button>
            </div>
            {s.lines.map((l) => (
              <div key={l.key} className="cart-line">
                <Img src={l.photoUrl} alt="" className="cart-img" />
                <div className="grow">
                  <div>{l.name}</div>
                  {(l.optionLabels.length > 0 || l.note) && <div className="note">{[...l.optionLabels, l.note].filter(Boolean).join(', ')}</div>}
                  <Money satang={l.unitSatang * l.qty} />
                </div>
                <div className="qty-row small">
                  <button className="qty-btn" aria-label="ลด" onClick={() => cart.setQty(s.shopId, l.key, l.qty - 1)}>
                    −
                  </button>
                  <b>{l.qty}</b>
                  <button className="qty-btn" aria-label="เพิ่ม" onClick={() => cart.setQty(s.shopId, l.key, l.qty + 1)}>
                    +
                  </button>
                </div>
              </div>
            ))}
            <input placeholder="ฝากบอกร้าน (ไม่บังคับ)" maxLength={200} value={s.note} onChange={(e) => cart.setNote(s.shopId, e.target.value)} aria-label={`หมายเหตุถึง ${s.shopName}`} />
            <div className="row-between total-row">
              <span>รวม</span>
              <b>
                <Money satang={sub} />
              </b>
            </div>
          </section>
        );
      })}

      <div className="sticky-cta">
        <div className="row-between">
          <span>
            ทั้งหมด {cart.shops.length} ร้าน
            {cart.shops.length > 1 && <span className="note"> · แยกจ่ายแต่ละร้าน</span>}
          </span>
          <b>
            <Money satang={cart.totalSatang} />
          </b>
        </div>
        <button className="btn btn-primary" disabled={busy} onClick={place}>
          {busy ? 'กำลังสั่ง…' : 'สั่งเลย (จ่ายตอนได้ของ)'}
        </button>
        <p className="note center">ไม่มีค่าส่ง · แอปไม่เก็บเงิน โอนเข้า PromptPay ร้านโดยตรง</p>
      </div>
    </main>
  );
}
