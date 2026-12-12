import { BANNED_RULE_TEXT, ZONE_LABELS, formatThaiDateTime, type ListingBody, type ListingDto, type OrderDto, type Zone } from '@sunnymart/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ErrorBox, Img, Loading, Money, PhotoPicker, TopBar } from '../components/ui';
import { ApiFailure, api, upload } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAction, useApi } from '../lib/hooks';

export function ListingPage() {
  const { id } = useParams();
  const { me } = useAuth();
  const { data: l, error } = useApi<ListingDto>(`/listings/${id}`);
  const [qty, setQty] = useState(1);
  const [zone, setZone] = useState<Zone>(me?.building ?? 'A');
  const { busy, run } = useAction();
  const nav = useNavigate();
  if (error) return <ErrorBox message={error} />;
  if (!l) return <Loading />;
  const mine = l.seller.id === me?.id;
  return (
    <main className="page">
      <TopBar title={l.kind === 'preorder' ? 'พรีออเดอร์' : 'ของมือสอง'} />
      <div className="gallery">
        {l.photoUrls.map((p) => (
          <Img key={p} src={p} alt={l.title} className="gallery-img" />
        ))}
      </div>
      <section className="pad">
        <h2>{l.title}</h2>
        <div className="price big"><Money satang={l.priceSatang} /></div>
        <div className="note">ห้อง {l.seller.room} · {l.seller.nickname} · <span className="ok">✓ ลูกบ้าน ยืนยันเบอร์แล้ว</span></div>
        {l.description && <p>{l.description}</p>}
        <p className="note">
          รับของ: {l.pickup.map((z) => ZONE_LABELS[z]).join(' / ')} · เหลือ {l.qty}
          {l.closeAt && ` · ปิดรับ ${formatThaiDateTime(l.closeAt)}`}
          {l.deliverAt && ` · ส่ง ${formatThaiDateTime(l.deliverAt)}`}
        </p>
        {l.status !== 'active' && <div className="banner banner-bad">{l.status === 'sold' ? 'ขายแล้ว' : 'ปิดประกาศแล้ว'}</div>}
        {mine && l.status === 'active' && (
          <button className="btn btn-outline" disabled={busy} onClick={() => run(() => api(`/my/listings/${l.id}/close`, { body: {} }), 'ปิดประกาศแล้ว').then(() => nav(-1)).catch(() => undefined)}>
            ปิดประกาศ
          </button>
        )}
        {!mine && l.status === 'active' && l.qty > 0 && (
          <>
            <label>รับของที่</label>
            <div className="chips">
              {l.pickup.map((z) => (
                <button key={z} className={`chip ${zone === z ? 'on' : ''}`} onClick={() => setZone(z)}>{ZONE_LABELS[z]}</button>
              ))}
            </div>
            {l.qty > 1 && (
              <div className="qty-row">
                <button className="qty-btn" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="ลด">−</button>
                <b>{qty}</b>
                <button className="qty-btn" onClick={() => setQty((q) => Math.min(l.qty, q + 1))} aria-label="เพิ่ม">+</button>
              </div>
            )}
            <button
              className="btn btn-primary"
              disabled={busy || !l.pickup.includes(zone)}
              onClick={() => run(async () => nav(`/order/${(await api<OrderDto>(`/listings/${l.id}/order`, { body: { qty, zone } })).id}`), 'สั่งแล้ว รอผู้ขายยืนยัน').catch(() => undefined)}
            >
              สั่งซื้อ · <Money satang={l.priceSatang * qty} />
            </button>
          </>
        )}
      </section>
    </main>
  );
}

export function SellNewPage() {
  const nav = useNavigate();
  const [kind, setKind] = useState<'used' | 'preorder'>('used');
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('1');
  const [pickup, setPickup] = useState<Zone[]>(['A', 'B']);
  const [closeAt, setCloseAt] = useState('');
  const [deliverAt, setDeliverAt] = useState('');
  const [bannedMsg, setBannedMsg] = useState<string | null>(null);
  const { busy, run } = useAction();

  const save = () =>
    run(async () => {
      const urls = [];
      for (const p of photos) urls.push((await upload<{ url: string }>('/uploads', p.blob)).url);
      const body: ListingBody = {
        kind,
        title,
        description: description || null,
        category: kind === 'used' ? 'ของมือสอง' : 'พรีออเดอร์',
        priceSatang: Math.round(Number(price) * 100),
        qty: Number(qty) || 1,
        photoUrls: urls,
        pickup,
        closeAt: closeAt ? new Date(closeAt).toISOString() : null,
        deliverAt: deliverAt ? new Date(deliverAt).toISOString() : null,
        confirmNotBanned: !!bannedMsg,
      };
      try {
        const l = await api<ListingDto>('/my/listings', { body });
        nav(`/listing/${l.id}`, { replace: true });
      } catch (e) {
        if (e instanceof ApiFailure && e.code === 'banned_warning') return setBannedMsg(e.message);
        if (e instanceof ApiFailure && e.code === 'no_promptpay') {
          nav('/me');
        }
        throw e;
      }
    }, 'ลงขายแล้ว').catch(() => undefined);

  return (
    <main className="page">
      <TopBar title="ลงขาย" />
      <form className="form pad" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="rule">🚫 {BANNED_RULE_TEXT}</div>
        <div className="chips">
          <button type="button" className={`chip ${kind === 'used' ? 'on' : ''}`} onClick={() => setKind('used')}>ของมือสอง</button>
          <button type="button" className={`chip ${kind === 'preorder' ? 'on' : ''}`} onClick={() => setKind('preorder')}>พรีออเดอร์ / ฝากหิ้ว</button>
        </div>
        <label>รูป 1-4 รูป</label>
        <div className="thumbs">
          {photos.map((p, i) => (
            <button type="button" key={p.url} className="thumb" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))} aria-label="ลบรูป">
              <img src={p.url} alt="" />
            </button>
          ))}
        </div>
        {photos.length < 4 && <PhotoPicker value={null} onChange={(blob, url) => setPhotos((x) => [...x, { blob, url }])} label="เพิ่มรูป" />}
        <label htmlFor="lt">ชื่อสินค้า</label>
        <input id="lt" required maxLength={60} value={title} onChange={(e) => { setTitle(e.target.value); setBannedMsg(null); }} />
        <label htmlFor="ld">รายละเอียด</label>
        <textarea id="ld" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="two">
          <div>
            <label htmlFor="lp">ราคา (บาท)</label>
            <input id="lp" required inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div>
            <label htmlFor="lq">จำนวน</label>
            <input id="lq" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} />
          </div>
        </div>
        <label>รับของที่</label>
        <div className="chips">
          {(['A', 'B', 'door'] as const).map((z) => (
            <button key={z} type="button" className={`chip ${pickup.includes(z) ? 'on' : ''}`} onClick={() => setPickup((x) => (x.includes(z) ? x.filter((y) => y !== z) : [...x, z]))}>{ZONE_LABELS[z]}</button>
          ))}
        </div>
        {kind === 'preorder' && (
          <>
            <label htmlFor="lc">ปิดรับ</label>
            <input id="lc" type="datetime-local" required value={closeAt} onChange={(e) => setCloseAt(e.target.value)} />
            <label htmlFor="ldv">วันส่งของ</label>
            <input id="ldv" type="datetime-local" value={deliverAt} onChange={(e) => setDeliverAt(e.target.value)} />
          </>
        )}
        {bannedMsg && <div className="banner banner-bad">{bannedMsg}</div>}
        <button className="btn btn-primary" disabled={busy || !photos.length || !title.trim() || !/^\d+(\.\d{1,2})?$/.test(price) || !pickup.length}>
          {busy ? 'กำลังลงขาย…' : !photos.length ? 'ใส่รูปอย่างน้อย 1 รูป' : bannedMsg ? 'ยืนยันว่าไม่ใช่ของห้ามขาย และลงขาย' : 'ลงขาย'}
        </button>
      </form>
    </main>
  );
}
