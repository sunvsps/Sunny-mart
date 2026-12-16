import { formatBaht, formatThaiTime, type CheckoutBody, type OrderDto, type ShopDetailDto, type Zone } from '@sunnymart/shared';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Img, SendCountdown, TopBar } from '../components/ui';
import { NavIcon } from '../components/navIcons';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCart } from '../lib/cart';
import { useLoginGate } from '../lib/login-gate';
import { toast, useAction, useApi } from '../lib/hooks';

function EmptyCartFooter() {
  return (
    <div className="foot">
      <Link className="btn y" to="/food">ดูร้าน ตลาดลูกบ้าน</Link>
    </div>
  );
}

/** All baskets, one card per shop (prototype `vCarts`). */
export function CartsPage() {
  const cart = useCart();
  if (!cart.shops.length)
    return (
      <>
        <TopBar title="รถเข็นของฉัน" back={false} />
        {/* Inline, not a fixed bar: this page has the food footer under it. */}
        <div className="empty-state">
          <span className="empty-state-ic"><NavIcon n="cart" /></span>
          <b>ยังไม่มีของในรถเข็น</b>
          <span className="meta">เลือกเมนูจากร้านในคอนโด แล้วกดเพิ่มลงรถเข็น</span>
          <Link className="btn y" to="/food">ดูร้านอาหาร</Link>
        </div>
      </>
    );
  return (
    <>
      <TopBar title="รถเข็นของฉัน" back={false} />
      <div className="pad" style={{ paddingTop: 8 }}>
        <p className="meta" style={{ marginTop: 0 }}>
          แยกตะกร้าตามร้าน แต่ละร้านสั่งและจ่ายแยกกัน {cart.shops.length} ร้าน · {cart.count} รายการ
        </p>
        {cart.shops.map((s) => {
          const n = s.lines.reduce((a, l) => a + l.qty, 0);
          const t = s.lines.reduce((a, l) => a + l.qty * l.unitSatang, 0);
          return (
            <div className="bcard" key={s.shopId}>
              <div className="bh">
                <span className="logoimg">
                  <Img src={s.lines[0]?.photoUrl ?? null} alt="" />
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b>{s.shopName}</b>
                  <span className="meta">{s.roundName ? `🛵 ${s.roundName}` : '⚡ สั่งได้เลย'}</span>
                </span>
                <button className="xb" onClick={() => cart.removeShop(s.shopId)} aria-label={`ลบตะกร้า ${s.shopName}`}>
                  🗑
                </button>
              </div>
              <div className="bi">
                {s.lines.map((l) => (
                  <div className="kv" style={{ padding: '3px 0' }} key={l.key}>
                    <span>
                      {l.qty}× {l.name}
                      {l.optionLabels.length > 0 && <span className="meta"> ({l.optionLabels.join(', ')})</span>}
                    </span>
                    <span>{formatBaht(l.unitSatang * l.qty)}</span>
                  </div>
                ))}
              </div>
              <div className="bf">
                <span>
                  <span className="meta">{n} รายการ</span>
                  <br />
                  <b style={{ fontSize: 18 }}>{formatBaht(t)}</b>
                </span>
                <Link className="btn g" style={{ width: 'auto', padding: '10px 14px' }} to={`/shop/${s.shopId}`}>
                  เพิ่มเมนู
                </Link>
                <Link className="btn y" style={{ width: 'auto', padding: '10px 16px' }} to={`/cart/${s.shopId}`}>
                  ดูตะกร้า
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** One shop's basket and checkout (prototype `vCart`). */
export function CartPage() {
  const requireLogin = useLoginGate();
  const { shopId = '' } = useParams();
  const cart = useCart();
  const { me } = useAuth();
  const nav = useNavigate();
  const { busy, run } = useAction();
  const shop = useApi<ShopDetailDto>(`/shops/${shopId}`).data;
  const c = cart.cart[shopId];
  const [cd, setCd] = useState(false);
  const [zone, setZone] = useState<Zone>(me?.building ?? 'A');
  useEffect(() => {
    if (shop && !shop.zones.includes(zone)) setZone(shop.zones.includes(me?.building ?? 'A') ? (me?.building ?? 'A') : shop.zones[0]!);
  }, [shop, zone, me]);

  if (!c?.lines.length)
    return (
      <>
        <TopBar title="ตะกร้า" />
        <div className="empty">ตะกร้าว่าง</div>
        <EmptyCartFooter />
      </>
    );
  const n = c.lines.reduce((a, l) => a + l.qty, 0);
  const total = c.lines.reduce((a, l) => a + l.qty * l.unitSatang, 0);
  const round = shop?.openRound;
  const zones: Zone[] = shop?.zones ?? ['A', 'B', 'door'];

  const place = () =>
    run(async () => {
      setCd(false);
      const body: CheckoutBody = {
        zone,
        shops: [{ shopId, roundId: c.roundId, note: c.note || null, lines: c.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, optionIds: l.optionIds, note: l.note || null })) }],
      };
      const res = await api<{ orders: OrderDto[] }>('/checkout', { body });
      cart.removeShop(shopId);
      nav(`/order/${res.orders[0]!.id}`, { replace: true });
    }, 'สั่งแล้ว รอร้านยืนยัน ยังไม่ต้องจ่ายเงิน').catch(() => undefined);

  const zoneRadio = (z: Zone, label: string) => {
    const ok = zones.includes(z);
    return (
      <label key={z} className={`radio ${ok ? '' : 'dis'}`}>
        <input type="radio" name="zone" checked={zone === z} disabled={!ok} onChange={() => setZone(z)} />
        {label}
        {z === me?.building ? ' · ประจำ' : ''}
        {ok ? '' : ' · ร้านไม่รับ'}
      </label>
    );
  };

  return (
    <>
      <TopBar title={`ตะกร้า · ${c.shopName}`} />
      <div className="pad">
        {c.lines.map((l) => (
          <div className="ci" key={l.key}>
            <div className="tx">
              <b>{l.name}</b>
              {l.optionLabels.length > 0 && <div className="meta">{l.optionLabels.join(', ')}</div>}
              {l.note && <div className="meta">โน้ต: {l.note}</div>}
              <div>{formatBaht(l.unitSatang * l.qty)}</div>
            </div>
            <div className="qty">
              <button aria-label="ลด" onClick={() => cart.setQty(shopId, l.key, l.qty - 1)}>
                −
              </button>
              <b>{l.qty}</b>
              <button aria-label="เพิ่ม" onClick={() => cart.setQty(shopId, l.key, l.qty + 1)}>
                +
              </button>
            </div>
          </div>
        ))}
        <Link className="btn g" style={{ marginTop: 12 }} to={`/shop/${shopId}`}>
          + สั่งเมนูอื่นเพิ่ม
        </Link>

        {round && (
          <div className="rb" style={{ margin: '14px 0 0' }}>
            <div className="rb1">🛵 {round.name}</div>
            <div className="rb2">
              ส่ง <b>{formatThaiTime(round.deliverAt)}</b> · ปิดรับ {formatThaiTime(round.cutAt)}
            </div>
          </div>
        )}
        <label>{round ? 'ส่งที่โซนไหน' : 'รับของยังไง'}</label>
        {zoneRadio('A', 'รับที่จุดวางของ ตึก A')}
        {zoneRadio('B', 'รับที่จุดวางของ ตึก B')}
        {zoneRadio('door', 'นัดรับที่ล็อบบี้')}

        <label htmlFor="cnote">โน้ตถึงร้าน</label>
        <input id="cnote" placeholder="เช่น ขอช้อนส้อมด้วย" maxLength={200} value={c.note} onChange={(e) => cart.setNote(shopId, e.target.value)} />

        <div className="box">
          <div className="kv">
            <span>อาหาร {n} รายการ</span>
            <span>{formatBaht(total)}</span>
          </div>
          <div className="kv">
            <span>ค่าส่งในคอนโด</span>
            <span>ฟรี</span>
          </div>
          <div className="kv t">
            <span>ยอดชำระ</span>
            <span>{formatBaht(total)}</span>
          </div>
        </div>
        <p className="note">
          {round
            ? shop?.payFirst
              ? 'ร้านนี้เก็บเงินก่อน หลังสั่งจะเห็น QR PromptPay ของร้านในออเดอร์'
              : 'ยังไม่ต้องจ่ายตอนนี้ พอร้านส่งของ ระบบจะแจ้ง QR PromptPay และยอดของคุณในออเดอร์'
            : 'จ่ายผ่าน QR PromptPay ของร้านหลังร้านวางของ · แอปไม่เก็บเงิน โอนเข้าร้านโดยตรง'}
        </p>
      </div>
      <div style={{ height: 70 }} />
      <div className="foot">
        <button className="btn y" disabled={busy || cd || (shop ? !shop.orderable : false)} onClick={() => { if (requireLogin()) setCd(true); }}>
          {busy ? 'กำลังสั่ง…' : shop && !shop.orderable ? 'ร้านยังไม่เปิดรับออเดอร์' : `${round ? `จองรอบส่ง ${formatThaiTime(round.deliverAt)}` : 'สั่งอาหาร'} · ${formatBaht(total)}`}
        </button>
      </div>
      <SendCountdown
        key={String(cd)}
        open={cd}
        onCancel={() => {
          setCd(false);
          toast('ยกเลิกแล้ว ของยังอยู่ในตะกร้า');
        }}
        onSend={() => void place()}
      />
    </>
  );
}
