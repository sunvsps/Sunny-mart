import { BANNED_LABELS, BANNED_RULE_TEXT, LISTING_CONDITIONS, ZONE_LABELS, findBannedWords, formatThaiDateTime, type ListingBody, type ListingCondition, type ListingDto, type OrderDto, type Zone } from '@sunnymart/shared';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ErrorBox, Img, Loading, Money, TopBar } from '../components/ui';
import { ApiFailure, api, apiUrl, upload } from '../lib/api';
import { useAuth } from '../lib/auth';
import { confirmDialog, useAction, useApi } from '../lib/hooks';
import { useAskPhoneOnOpen } from '../components/PhoneVerify';
import { Bar, Ix, PhotoCrop } from '../ix/kit';

const CONDITION_LABELS: Record<ListingCondition, string> = { new: 'ใหม่', like_new: 'เหมือนใหม่', good: 'สภาพดี', fair: 'มีตำหนิ/ผ่านการใช้งาน' };
const LISTING_CATEGORIES = ['เฟอร์นิเจอร์', 'ของใช้ในบ้าน', 'เครื่องใช้ไฟฟ้า', 'มือถือ/ไอที', 'เสื้อผ้า/แฟชั่น', 'ความงาม/สุขภาพ', 'แม่และเด็ก', 'หนังสือ/ของเล่น', 'กีฬา/งานอดิเรก', 'อื่น ๆ'];

/** Pick one category from a fixed list; an older listing's own typed category stays as an extra choice. */
function CategoryPicker({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const options = value && !LISTING_CATEGORIES.includes(value) ? [...LISTING_CATEGORIES, value] : LISTING_CATEGORIES;
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}
const toLocalDateTimeInput = (value: string) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

type DraftPhoto = { blob: Blob; url: string };
type ListingDraft = {
  key: string;
  kind: 'used' | 'preorder';
  photos: DraftPhoto[];
  title: string;
  description: string;
  category: string;
  condition: ListingCondition;
  price: string;
  qty: string;
  closeAt: string;
  deliverAt: string;
};
const newDraft = (): ListingDraft => ({ key: `${Date.now()}-${Math.random()}`, kind: 'used', photos: [], title: '', description: '', category: LISTING_CATEGORIES[0]!, condition: 'good', price: '', qty: '1', closeAt: '', deliverAt: '' });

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
    <>
      <TopBar title={l.kind === 'preorder' ? 'พรีออเดอร์' : 'พร้อมส่ง'} />
      <div className="strip">
        {l.photoUrls.map((p) => (
          <Img key={p} src={p} alt={l.title} className="gallery-img" />
        ))}
      </div>
      <section className="pad">
        <h2>{l.title}</h2>
        <div className="price big"><Money satang={l.priceSatang} /></div>
        <div className="note">
          {l.seller.nickname}
          {l.seller.verified && <> · <span className="ok">✓ ลูกบ้าน {l.seller.verified === 'phone' ? 'ยืนยันเบอร์แล้ว' : 'ยืนยันอีเมลแล้ว'}</span></>}
        </div>
        {l.condition && <p className="note">สภาพสินค้า: {CONDITION_LABELS[l.condition]}</p>}
        {l.description && <p>{l.description}</p>}
        <p className="note">
          รับของ: {l.pickup.map((z) => ZONE_LABELS[z]).join(' / ')} · เหลือ {l.qty}
          {l.closeAt && ` · ปิดรับ ${formatThaiDateTime(l.closeAt)}`}
          {l.deliverAt && ` · ส่ง ${formatThaiDateTime(l.deliverAt)}`}
        </p>
        {l.status !== 'active' && <div className="ban">{l.status === 'sold' ? 'ขายแล้ว' : 'ประกาศนี้ไม่พร้อมให้สั่งซื้อ'}</div>}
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
              className="btn y"
              disabled={busy || !l.pickup.includes(zone)}
              onClick={() => run(async () => nav(`/order/${(await api<OrderDto>(`/listings/${l.id}/order`, { body: { qty, zone } })).id}`), 'สั่งแล้ว รอผู้ขายยืนยัน').catch(() => undefined)}
            >
              สั่งซื้อ · <Money satang={l.priceSatang * qty} />
            </button>
          </>
        )}
      </section>
    </>
  );
}

export function SellNewPage() {
  const nav = useNavigate();
  const [drafts, setDrafts] = useState<ListingDraft[]>([newDraft()]);
  const [activeKey, setActiveKey] = useState(drafts[0]!.key);
  const [step, setStep] = useState<'details' | 'preview'>('details');
  const [cropKey, setCropKey] = useState<string | null>(null);
  const [pickup, setPickup] = useState<Zone[]>(['A', 'B']);
  const [bannedMsg, setBannedMsg] = useState<string | null>(null);
  useAskPhoneOnOpen();
  const { busy, run } = useAction();
  const active = drafts.find((d) => d.key === activeKey) ?? drafts[0]!;
  const patchDraft = (key: string, patch: Partial<ListingDraft>) => {
    setBannedMsg(null);
    setDrafts((rows) => rows.map((row) => row.key === key ? { ...row, ...patch } : row));
  };
  const addDraft = () => {
    const row = newDraft();
    setDrafts((rows) => [...rows, row]);
    setActiveKey(row.key);
    setStep('details');
  };
  const removeDraft = (key: string) => {
    const next = drafts.filter((row) => row.key !== key);
    const remain = next.length ? next : [newDraft()];
    setDrafts(remain);
    if (!remain.some((row) => row.key === activeKey)) setActiveKey(remain[0]!.key);
  };
  const missingOf = (d: ListingDraft) => [
    !d.photos.length && 'รูป',
    !d.title.trim() && 'ชื่อสินค้า',
    !d.category.trim() && 'หมวด',
    !(/^\d+(\.\d{1,2})?$/.test(d.price) && Number(d.price) <= 1_000_000) && 'ราคา',
    !(Number(d.qty) >= 1 && Number(d.qty) <= 999) && 'จำนวน',
    d.kind === 'preorder' && !(d.closeAt && Date.parse(d.closeAt) > Date.now()) && 'วันปิดรับ (ต้องเป็นอนาคต)',
    d.kind === 'preorder' && !!d.closeAt && !!d.deliverAt && Date.parse(d.deliverAt) <= Date.parse(d.closeAt) && 'วันส่งต้องหลังวันปิดรับ',
  ].filter(Boolean) as string[];
  const isReady = (d: ListingDraft) => d.title.trim() && d.category.trim() && d.photos.length > 0 && /^\d+(\.\d{1,2})?$/.test(d.price) && Number(d.price) <= 1_000_000 && Number(d.qty) >= 1 && Number(d.qty) <= 999 && (d.kind !== 'preorder' || (!!d.closeAt && Date.parse(d.closeAt) > Date.now() && (!d.deliverAt || Date.parse(d.deliverAt) > Date.parse(d.closeAt))));

  const save = () =>
    run(async () => {
      if (!bannedMsg) {
        const hits = drafts.flatMap((d) => findBannedWords(d.title, d.description));
        if (hits.length) {
          const categories = [...new Set(hits.map((hit) => BANNED_LABELS[hit.category]))].join(', ');
          setBannedMsg(`รายการอาจเป็นของห้ามขาย (${categories}) หากไม่ใช่ กรุณาตรวจสอบและยืนยันก่อนเผยแพร่`);
          return;
        }
      }
      const listings: ListingBody[] = [];
      for (const d of drafts) {
        const urls = [];
        for (const photo of d.photos) urls.push((await upload<{ url: string }>('/uploads', photo.blob)).url);
        listings.push({
          kind: d.kind,
          title: d.title,
          description: d.description || null,
          category: d.category,
          condition: d.kind === 'used' ? d.condition : null,
          priceSatang: Math.round(Number(d.price) * 100),
          qty: Number(d.qty),
          photoUrls: urls,
          pickup,
          closeAt: d.kind === 'preorder' && d.closeAt ? new Date(d.closeAt).toISOString() : null,
          deliverAt: d.kind === 'preorder' && d.deliverAt ? new Date(d.deliverAt).toISOString() : null,
          confirmNotBanned: !!bannedMsg,
        });
      }
      try {
        const result = await api<{ listings: ListingDto[] }>('/my/listings/batch', { body: { listings } });
        nav('/market/mine', { replace: true, state: { published: result.listings.length } });
      } catch (e) {
        if (e instanceof ApiFailure && e.code === 'banned_warning') return setBannedMsg(e.message);
        if (e instanceof ApiFailure && e.code === 'no_promptpay') {
          nav('/market/mine');
        }
        throw e;
      }
    }, `ลงขาย ${drafts.length} รายการแล้ว`).catch(() => undefined);

  return (
    <Ix>
      <Bar title="ลงขายสินค้า" back="/market/mine" />
      <main className="section-body listing-flow">
        <div className="listing-progress"><b>{step === 'details' ? '1' : '2'} / 2</b><span>{step === 'details' ? 'เพิ่มสินค้า' : 'ตรวจสอบก่อนลงขาย'}</span></div>
        <div className="box listing-shared">
          <b>นัดรับและส่งมอบ</b>
          <p className="meta">เลือกจุดที่ใช้กับสินค้าทั้งชุดได้ แต่ละรายการยังเป็นประกาศแยกกัน</p>
          <div className="chips">
            {(['A', 'B', 'door'] as const).map((zone) => <button type="button" key={zone} className={`chip ${pickup.includes(zone) ? 'on' : ''}`} onClick={() => setPickup((current) => current.includes(zone) ? current.filter((item) => item !== zone) : [...current, zone])}>{ZONE_LABELS[zone]}</button>)}
          </div>
        </div>
        {step === 'details' ? <>
          <div className="listing-draft-list">
            {drafts.map((d, index) => <div className={`listing-draft ${active.key === d.key ? 'selected' : ''}`} key={d.key}>
              <button className="listing-draft-head" type="button" onClick={() => setActiveKey(d.key)}>
                {d.photos[0] ? <img src={d.photos[0].url} alt="" /> : <span className="listing-draft-placeholder">＋</span>}
                <span><b>{d.title.trim() || `สินค้า ${index + 1}`}</b><small>{d.kind === 'used' ? 'พร้อมส่ง' : 'พรีออเดอร์'}{d.price ? ` · ฿${d.price}` : ''}</small></span>
                <span className="listing-draft-status">{isReady(d) ? 'พร้อม' : 'แก้ไข'}</span>
              </button>
              {active.key === d.key && <div className="listing-editor">
                <div className="chips listing-kind">
                  <button type="button" className={`chip ${d.kind === 'used' ? 'on' : ''}`} onClick={() => patchDraft(d.key, { kind: 'used' })}>มีของพร้อมส่ง</button>
                  <button type="button" className={`chip ${d.kind === 'preorder' ? 'on' : ''}`} onClick={() => patchDraft(d.key, { kind: 'preorder' })}>พรีออเดอร์</button>
                </div>
                <label className="l">รูปสินค้า (1–4 รูป)</label>
                <div className="listing-photos">
                  {d.photos.map((photo, photoIndex) => <button type="button" key={photo.url} className="listing-photo" onClick={() => patchDraft(d.key, { photos: d.photos.filter((_, i) => i !== photoIndex) })} aria-label="ลบรูปสินค้า"><img src={photo.url} alt="" /><span>×</span></button>)}
                  {d.photos.length < 4 && <button type="button" className="listing-photo listing-photo-add" onClick={() => setCropKey(d.key)} aria-label="เพิ่มรูปสินค้า">＋</button>}
                </div>
                <label className="l" htmlFor={`title-${d.key}`}>ชื่อสินค้า</label>
                <input id={`title-${d.key}`} maxLength={60} value={d.title} placeholder="เช่น เก้าอี้ทำงาน" onChange={(e) => { patchDraft(d.key, { title: e.target.value }); setBannedMsg(null); }} />
                <label className="l" htmlFor={`category-${d.key}`}>หมวดหมู่</label>
                <CategoryPicker id={`category-${d.key}`} value={d.category} onChange={(category) => patchDraft(d.key, { category })} />
                {d.kind === 'used' && <><label className="l" htmlFor={`condition-${d.key}`}>สภาพสินค้า</label><select id={`condition-${d.key}`} value={d.condition} onChange={(e) => patchDraft(d.key, { condition: e.target.value as ListingCondition })}>{LISTING_CONDITIONS.map((condition) => <option key={condition} value={condition}>{CONDITION_LABELS[condition]}</option>)}</select></>}
                <label className="l" htmlFor={`description-${d.key}`}>รายละเอียด</label>
                <textarea id={`description-${d.key}`} maxLength={500} value={d.description} placeholder="รายละเอียด ขนาด หรือตำหนิที่ควรรู้" onChange={(e) => patchDraft(d.key, { description: e.target.value })} />
                <div className="listing-fields-two">
                  <div><label className="l" htmlFor={`price-${d.key}`}>ราคา (บาท)</label><input id={`price-${d.key}`} inputMode="decimal" value={d.price} placeholder="0.00" onChange={(e) => patchDraft(d.key, { price: e.target.value.replace(/[^\d.]/g, '') })} /></div>
                  <div><label className="l" htmlFor={`qty-${d.key}`}>จำนวน</label><input id={`qty-${d.key}`} inputMode="numeric" value={d.qty} onChange={(e) => patchDraft(d.key, { qty: e.target.value.replace(/\D/g, '') })} /></div>
                </div>
                {d.kind === 'preorder' && <div className="listing-fields-two"><div><label className="l" htmlFor={`close-${d.key}`}>ปิดรับ</label><input id={`close-${d.key}`} type="datetime-local" value={d.closeAt} onChange={(e) => patchDraft(d.key, { closeAt: e.target.value })} /></div><div><label className="l" htmlFor={`delivery-${d.key}`}>กำหนดส่ง</label><input id={`delivery-${d.key}`} type="datetime-local" value={d.deliverAt} onChange={(e) => patchDraft(d.key, { deliverAt: e.target.value })} /></div></div>}
                <div className="listing-editor-actions">
                  {drafts.length > 1 && <button className="btn g" type="button" onClick={() => removeDraft(d.key)}>ลบรายการนี้</button>}
                </div>
              </div>}
            </div>)}
          </div>
          <div className="ban">🚫 {BANNED_RULE_TEXT}</div>
          {(!pickup.length || drafts.some((d) => !isReady(d))) && (
            <div className="listing-missing" role="status">
              <b>ยังขาดข้อมูล</b>
              <ul>
                {!pickup.length && <li>เลือกจุดรับของอย่างน้อย 1 จุด</li>}
                {drafts.map((d, i) => { const m = missingOf(d); return m.length ? <li key={d.key}>รายการ {i + 1}{d.title.trim() ? ` (${d.title.trim()})` : ''}: {m.join(', ')}</li> : null; })}
              </ul>
            </div>
          )}
          <button className="btn y" disabled={drafts.length >= 20 || !pickup.length} onClick={addDraft}>＋ เพิ่มรายการสินค้า</button>
          <button className="btn y" disabled={drafts.some((d) => !isReady(d)) || !pickup.length} onClick={() => { setBannedMsg(null); setStep('preview'); window.scrollTo(0, 0); }}>ตรวจสอบ {drafts.length} รายการ</button>
        </> : <>
          <div className="box listing-preview-note"><b>พร้อมลงขาย {drafts.length} ประกาศ</b><p className="meta">แต่ละสินค้าเป็นประกาศแยก แก้ไขหรือปิดขายได้เป็นรายการ</p></div>
          {drafts.map((d, index) => <article className="box listing-preview" key={d.key}>
            <div className="listing-preview-photos">{d.photos.map((photo) => <img key={photo.url} src={photo.url} alt={d.title} />)}</div>
            <div><small>ประกาศที่ {index + 1} · {d.kind === 'used' ? 'พร้อมส่ง' : 'พรีออเดอร์'}</small><h3>{d.title}</h3><b>฿{Number(d.price).toLocaleString('th-TH', { minimumFractionDigits: 2 })} · {d.qty} ชิ้น</b><p className="meta">{d.category}{d.kind === 'used' ? ` · ${CONDITION_LABELS[d.condition]}` : ''}</p><p>{d.description || 'ไม่มีรายละเอียดเพิ่มเติม'}</p></div>
          </article>)}
          <div className="box"><b>จุดรับสินค้า</b><p>{pickup.map((zone) => ZONE_LABELS[zone]).join(' · ')}</p></div>
          {bannedMsg && <div className="ban">{bannedMsg}<p>กดยืนยันเฉพาะเมื่ออ่านกติกาแล้วและยืนยันว่ารายการไม่ใช่ของห้ามขาย</p></div>}
          <button className="btn g" disabled={busy} onClick={() => setStep('details')}>กลับไปแก้ไข</button>
          <button className="btn y" disabled={busy} onClick={() => void save()}>{busy ? 'กำลังลงขาย…' : bannedMsg ? 'ยืนยันและลงขายทั้งหมด' : `ลงขาย ${drafts.length} รายการ`}</button>
        </>}
      </main>
      <PhotoCrop
        open={cropKey !== null}
        onClose={() => setCropKey(null)}
        kind="square"
        onDone={(blob, url) => {
          if (cropKey) setDrafts((rows) => rows.map((row) => row.key === cropKey && row.photos.length < 4 ? { ...row, photos: [...row.photos, { blob, url }] } : row));
          setBannedMsg(null);
          setCropKey(null);
        }}
      />
    </Ix>
  );
}

type EditPhoto = { url: string; blob?: Blob };
export function SellEditPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: listing, error } = useApi<ListingDto>(`/listings/${id}`);
  const initialized = useRef<string | null>(null);
  const [kind, setKind] = useState<'used' | 'preorder'>('used');
  const [photos, setPhotos] = useState<EditPhoto[]>([]);
  const [cropOpen, setCropOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(LISTING_CATEGORIES[0]!);
  const [condition, setCondition] = useState<ListingCondition>('good');
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('1');
  const [pickup, setPickup] = useState<Zone[]>([]);
  const [closeAt, setCloseAt] = useState('');
  const [deliverAt, setDeliverAt] = useState('');
  const [bannedMsg, setBannedMsg] = useState<string | null>(null);
  const { busy, run } = useAction();

  useEffect(() => {
    if (!listing || initialized.current === listing.id) return;
    initialized.current = listing.id;
    setKind(listing.kind);
    setPhotos(listing.photoUrls.map((url) => ({ url })));
    setTitle(listing.title);
    setDescription(listing.description ?? '');
    setCategory(listing.category);
    setCondition(listing.condition ?? 'good');
    setPrice((listing.priceSatang / 100).toFixed(2));
    setQty(String(listing.qty));
    setPickup(listing.pickup);
    setCloseAt(listing.closeAt ? toLocalDateTimeInput(listing.closeAt) : '');
    setDeliverAt(listing.deliverAt ? toLocalDateTimeInput(listing.deliverAt) : '');
  }, [listing]);

  const save = () => run(async () => {
    if (!bannedMsg) {
      const hits = findBannedWords(title, description);
      if (hits.length) {
        const categories = [...new Set(hits.map((hit) => BANNED_LABELS[hit.category]))].join(', ');
        setBannedMsg(`รายการอาจเป็นของห้ามขาย (${categories}) หากไม่ใช่ กรุณาตรวจสอบและยืนยันก่อนเผยแพร่`);
        return;
      }
    }
    const photoUrls: string[] = [];
    for (const photo of photos) photoUrls.push(photo.blob ? (await upload<{ url: string }>('/uploads', photo.blob)).url : photo.url);
    try {
      await api<ListingDto>(`/my/listings/${id}`, { method: 'PUT', body: {
        kind, title, description: description || null, category, condition: kind === 'used' ? condition : null,
        priceSatang: Math.round(Number(price) * 100), qty: Number(qty), photoUrls, pickup,
        closeAt: kind === 'preorder' && closeAt ? new Date(closeAt).toISOString() : null,
        deliverAt: kind === 'preorder' && deliverAt ? new Date(deliverAt).toISOString() : null,
        confirmNotBanned: !!bannedMsg,
      } });
      nav('/market/mine', { replace: true });
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'banned_warning') return setBannedMsg(e.message);
      if (e instanceof ApiFailure && e.code === 'no_promptpay') nav('/market/mine');
      throw e;
    }
  }, 'บันทึกประกาศแล้ว').catch(() => undefined);

  if (error) return <ErrorBox message={error} />;
  if (!listing || initialized.current !== listing.id) return <Loading />;
  const valid = title.trim() && category.trim() && photos.length > 0 && photos.length <= 4 && pickup.length > 0 && /^\d+(\.\d{1,2})?$/.test(price) && Number(price) <= 1_000_000 && Number(qty) >= 1 && Number(qty) <= 999 && (kind !== 'preorder' || (!!closeAt && Date.parse(closeAt) > Date.now() && (!deliverAt || Date.parse(deliverAt) > Date.parse(closeAt))));
  return <Ix>
    <Bar title="แก้ไขประกาศ" back="/market/mine" />
    <main className="section-body listing-flow">
      {listing.status !== 'active' && <div className="ban">ประกาศที่ปิดแล้วหรือขายหมดไม่สามารถแก้ไขได้</div>}
      <div className="box listing-shared"><b>ประเภทสินค้า</b><div className="chips"><button type="button" className={`chip ${kind === 'used' ? 'on' : ''}`} onClick={() => setKind('used')}>มีของพร้อมส่ง</button><button type="button" className={`chip ${kind === 'preorder' ? 'on' : ''}`} onClick={() => setKind('preorder')}>พรีออเดอร์</button></div></div>
      <label className="l">รูปสินค้า (1–4 รูป)</label>
      <div className="listing-photos">
        {photos.map((photo, index) => <button type="button" key={`${photo.url}-${index}`} className="listing-photo" onClick={() => setPhotos((rows) => rows.filter((_, i) => i !== index))} aria-label="ลบรูปสินค้า"><img src={photo.blob ? photo.url : apiUrl(photo.url)} alt="" /><span>×</span></button>)}
        {photos.length < 4 && <button type="button" className="listing-photo listing-photo-add" onClick={() => setCropOpen(true)} aria-label="เพิ่มรูปสินค้า">＋</button>}
      </div>
      <label className="l" htmlFor="edit-title">ชื่อสินค้า</label><input id="edit-title" maxLength={60} value={title} onChange={(e) => { setTitle(e.target.value); setBannedMsg(null); }} />
      <label className="l" htmlFor="edit-category">หมวดหมู่</label><CategoryPicker id="edit-category" value={category} onChange={setCategory} />
      {kind === 'used' && <><label className="l" htmlFor="edit-condition">สภาพสินค้า</label><select id="edit-condition" value={condition} onChange={(e) => setCondition(e.target.value as ListingCondition)}>{LISTING_CONDITIONS.map((item) => <option key={item} value={item}>{CONDITION_LABELS[item]}</option>)}</select></>}
      <label className="l" htmlFor="edit-description">รายละเอียด</label><textarea id="edit-description" maxLength={500} value={description} onChange={(e) => { setDescription(e.target.value); setBannedMsg(null); }} />
      <div className="listing-fields-two"><div><label className="l" htmlFor="edit-price">ราคา (บาท)</label><input id="edit-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))} /></div><div><label className="l" htmlFor="edit-qty">จำนวน</label><input id="edit-qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} /></div></div>
      <label className="l">จุดรับสินค้า</label><div className="chips">{(['A', 'B', 'door'] as const).map((zone) => <button type="button" key={zone} className={`chip ${pickup.includes(zone) ? 'on' : ''}`} onClick={() => setPickup((rows) => rows.includes(zone) ? rows.filter((row) => row !== zone) : [...rows, zone])}>{ZONE_LABELS[zone]}</button>)}</div>
      {kind === 'preorder' && <div className="listing-fields-two"><div><label className="l" htmlFor="edit-close">ปิดรับ</label><input id="edit-close" type="datetime-local" value={closeAt} onChange={(e) => setCloseAt(e.target.value)} /></div><div><label className="l" htmlFor="edit-delivery">กำหนดส่ง</label><input id="edit-delivery" type="datetime-local" value={deliverAt} onChange={(e) => setDeliverAt(e.target.value)} /></div></div>}
      <div className="ban">🚫 {BANNED_RULE_TEXT}</div>
      {bannedMsg && <div className="ban">{bannedMsg}</div>}
      <button className="btn y" disabled={busy || !valid || listing.status !== 'active'} onClick={() => void save()}>{busy ? 'กำลังบันทึก…' : bannedMsg ? 'ยืนยันและบันทึก' : 'บันทึกการแก้ไข'}</button>
      {listing.status === 'active' && <>
        <button className="btn g" style={{ marginTop: 10 }} disabled={busy} onClick={async () => {
          if (!(await confirmDialog({ title: 'ปิดการขายประกาศนี้?', message: `“${listing.title}” จะไม่แสดงให้คนอื่นสั่งซื้ออีก`, confirmText: 'ปิดการขาย', cancelText: 'ยังไม่ปิด' }))) return;
          void run(async () => { await api(`/my/listings/${listing.id}/status`, { method: 'PUT', body: { status: 'sold' } }); nav('/market/mine', { replace: true }); }, 'ปิดการขายแล้ว').catch(() => undefined);
        }}>ปิดการขาย</button>
        <p className="meta" style={{ textAlign: 'center' }}>ใช้เมื่อขายของชิ้นนี้ไปแล้วนอกแอป ประกาศจะย้ายไปอยู่ในแท็บ “สำเร็จ”</p>
      </>}
    </main>
    <PhotoCrop open={cropOpen} onClose={() => setCropOpen(false)} kind="square" onDone={(blob, url) => { setPhotos((rows) => rows.length < 4 ? [...rows, { blob, url }] : rows); setCropOpen(false); }} />
  </Ix>;
}
