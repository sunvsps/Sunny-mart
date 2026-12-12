import { ZONE_LABELS, formatThaiTime, type MenuItemDto, type ShopDetailDto } from '@sunnymart/shared';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErrorBox, Img, Loading, Money, Sheet, TopBar } from '../components/ui';
import { useCart } from '../lib/cart';
import { toast, useApi } from '../lib/hooks';

export function ShopPage() {
  const { id } = useParams();
  const { data: shop, error, reload } = useApi<ShopDetailDto>(`/shops/${id}`, { pollMs: 60_000 });
  const cart = useCart();
  const [picked, setPicked] = useState<MenuItemDto | null>(null);

  const sections = useMemo(() => {
    const m = new Map<string, MenuItemDto[]>();
    const rec = shop?.menu.filter((i) => i.recommended) ?? [];
    if (rec.length) m.set('⭐ แนะนำ', rec);
    for (const i of shop?.menu ?? []) {
      const s = i.section || 'เมนู';
      m.set(s, [...(m.get(s) ?? []), i]);
    }
    return [...m];
  }, [shop]);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!shop) return <Loading />;
  const mine = cart.cart[shop.id];
  const mineCount = mine?.lines.reduce((n, l) => n + l.qty, 0) ?? 0;

  return (
    <main className="page">
      <TopBar title={shop.name} />
      <section className="shop-hero">
        <Img src={shop.photoUrl} alt="" className="shop-hero-img" />
        <div>
          <div className="note">
            {shop.category} · ห้อง {shop.ownerRoom} · <span className="ok">✓ ลูกบ้าน ยืนยันเบอร์แล้ว</span>
          </div>
          {shop.rating && (
            <div className="note">
              <span className="star">★</span> {shop.rating.avg} ({shop.rating.count} รีวิว)
            </div>
          )}
          <div className="note">ส่ง: {shop.zones.map((z) => ZONE_LABELS[z]).join(' / ')}</div>
        </div>
      </section>
      {shop.openRound && (
        <div className="banner banner-blue">
          🛵 {shop.openRound.name} · สั่งได้ถึง <b>{formatThaiTime(shop.openRound.cutAt)}</b> · ส่ง {formatThaiTime(shop.openRound.deliverAt)}
          {shop.payFirst && <div className="note">ร้านนี้เก็บเงินก่อน จ่ายได้ทันทีหลังสั่ง</div>}
        </div>
      )}
      {!shop.orderable && <div className="banner banner-bad">{shop.mode === 'round' ? 'ยังไม่เปิดรอบส่ง ดูเมนูไว้ก่อนได้' : 'ร้านปิดอยู่ ยังสั่งไม่ได้'}</div>}
      {shop.orderable && shop.status === 'busy' && <div className="banner">ร้านยุ่งอยู่ อาจรอนานกว่าปกติ ~15 นาที</div>}

      {sections.map(([name, items]) => (
        <section key={name} className="menu-section">
          <h2>{name}</h2>
          {items.map((it) => {
            const out = it.soldOut !== 'no' || it.remaining === 0;
            return (
              <button key={`${name}-${it.id}`} className={`menu-row ${out ? 'dim' : ''}`} disabled={out || !shop.orderable} onClick={() => setPicked(it)}>
                <div className="menu-text">
                  <b>{it.name}</b>
                  {it.description && <div className="note clamp2">{it.description}</div>}
                  <div className="price">
                    <Money satang={it.priceSatang} />
                  </div>
                  {out && <span className="pill pill-bad">หมด</span>}
                  {!out && it.remaining != null && it.remaining <= 5 && <span className="pill pill-act">เหลือ {it.remaining}</span>}
                </div>
                <Img src={it.photoUrl} alt="" className="menu-img" />
              </button>
            );
          })}
        </section>
      ))}

      {shop.reviews.length > 0 && (
        <section className="menu-section">
          <h2>รีวิว</h2>
          {shop.reviews.map((r, i) => (
            <div key={i} className="review">
              <div>
                <span className="star">{'★'.repeat(r.rating)}</span> <b>{r.reviewer}</b>
              </div>
              {r.text && <div>{r.text}</div>}
              {r.reply && <div className="reply">ร้านตอบ: {r.reply}</div>}
            </div>
          ))}
        </section>
      )}

      {mineCount > 0 && (
        <Link to="/cart" className="cart-bar">
          <span>🧺 {mineCount} รายการ</span>
          <b>ดูตะกร้า</b>
        </Link>
      )}

      <Sheet open={!!picked} onClose={() => setPicked(null)} title={picked?.name}>
        {picked && (
          <ItemSheet
            item={picked}
            onAdd={(line) => {
              cart.add(
                { shopId: shop.id, shopName: shop.name, roundId: shop.openRound?.id ?? null, roundName: shop.openRound?.name ?? null },
                line,
              );
              setPicked(null);
              toast(`เพิ่ม ${picked.name} ลงตะกร้าแล้ว`);
            }}
          />
        )}
      </Sheet>
    </main>
  );
}

function ItemSheet({ item, onAdd }: { item: MenuItemDto; onAdd: (l: { itemId: string; name: string; photoUrl: string; qty: number; optionIds: string[]; optionLabels: string[]; unitSatang: number; note: string }) => void }) {
  const [sel, setSel] = useState<Record<string, string[]>>({});
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const chosen = item.optionGroups.flatMap((g) => g.options.filter((o) => sel[g.id]?.includes(o.id)));
  const unit = item.priceSatang + chosen.reduce((s, o) => s + o.extraSatang, 0);
  const missing = item.optionGroups.filter((g) => g.required && !sel[g.id]?.length);
  const max = item.remaining ?? 50;

  return (
    <div>
      <Img src={item.photoUrl} alt="" className="sheet-img" />
      {item.description && <p className="note">{item.description}</p>}
      {item.optionGroups.map((g) => (
        <fieldset key={g.id} className="opt-group">
          <legend>
            {g.name} <span className="note">{g.required ? (g.multi ? 'ต้องเลือก' : 'ต้องเลือก 1') : 'ไม่บังคับ'}</span>
          </legend>
          {g.options.map((o) => {
            const on = sel[g.id]?.includes(o.id) ?? false;
            return (
              <label key={o.id} className={`opt ${on ? 'on' : ''}`}>
                <input
                  type={g.multi ? 'checkbox' : 'radio'}
                  name={g.id}
                  checked={on}
                  onChange={() =>
                    setSel((s) => ({
                      ...s,
                      [g.id]: g.multi ? (on ? (s[g.id] ?? []).filter((x) => x !== o.id) : [...(s[g.id] ?? []), o.id]) : [o.id],
                    }))
                  }
                />
                <span>{o.name}</span>
                <span className="note">{o.extraSatang ? <>+<Money satang={o.extraSatang} /></> : 'ฟรี'}</span>
              </label>
            );
          })}
        </fieldset>
      ))}
      <label htmlFor="item-note">หมายเหตุถึงร้าน</label>
      <input id="item-note" maxLength={120} placeholder="เช่น ไม่ใส่ผัก" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="qty-row">
        <button type="button" className="qty-btn" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="ลดจำนวน">
          −
        </button>
        <b aria-live="polite">{qty}</b>
        <button type="button" className="qty-btn" onClick={() => setQty((q) => Math.min(max, q + 1))} aria-label="เพิ่มจำนวน">
          +
        </button>
      </div>
      <button
        className="btn btn-primary"
        disabled={missing.length > 0}
        onClick={() =>
          onAdd({
            itemId: item.id,
            name: item.name,
            photoUrl: item.photoUrl,
            qty,
            optionIds: chosen.map((o) => o.id),
            optionLabels: chosen.map((o) => o.name),
            unitSatang: unit,
            note: note.trim(),
          })
        }
      >
        {missing.length ? `เลือก${missing[0]!.name}ก่อน` : <>ใส่ตะกร้า · <Money satang={unit * qty} /></>}
      </button>
    </div>
  );
}
