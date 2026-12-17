import { CATEGORY_SEP, SHOP_CATEGORIES, shopKinds, type MyShopDto, type ShopUpsertBody, type Zone } from '@sunnymart/shared';
import { useState } from 'react';
import { Img } from '../../components/ui';
import { PhotoCrop } from '../../ix/kit';
import { api, upload } from '../../lib/api';
import { toast, useAction } from '../../lib/hooks';
import { useAskPhoneOnOpen } from '../../components/PhoneVerify';

const DROPS: [Zone, string, string][] = [
  ['A', 'ตึก A', 'วางที่จุดวางของตึก A'],
  ['B', 'ตึก B', 'วางที่จุดวางของตึก B'],
  ['door', 'นัดรับที่ล็อบบี้', 'ร้านโทรนัด แล้วลงมาเจอที่ล็อบบี้'],
];

/**
 * Open or edit a food shop (prototype food.html `vShopSet`). A small square photo and the
 * name are both required; a shop can sell more than one kind.
 */
export function ShopForm({ initial, onSaved }: { initial?: MyShopDto; onSaved: (s: MyShopDto) => void }) {
  useAskPhoneOnOpen(!initial);
  const [name, setName] = useState(initial?.name ?? '');
  const [kinds, setKinds] = useState<string[]>(initial ? shopKinds(initial.category).filter((k) => (SHOP_CATEGORIES as readonly string[]).includes(k)) : ['อาหาร']);
  const [promptpay, setPromptpay] = useState(initial?.promptpayId ?? '');
  const [promptpayName, setPromptpayName] = useState(initial?.promptpayName ?? '');
  const [paymentMethod, setPaymentMethod] = useState<'promptpay' | 'bank'>(initial?.paymentMethod ?? 'promptpay');
  const [bankName, setBankName] = useState(initial?.bankName ?? '');
  const [bankAccountName, setBankAccountName] = useState(initial?.bankAccountName ?? '');
  const [bankAccountNo, setBankAccountNo] = useState(initial?.bankAccountNo ?? '');
  const [zones, setZones] = useState<Zone[]>(initial?.zones ?? ['A', 'B']);
  const [hasHours, setHasHours] = useState(!!initial?.hours);
  const [open, setOpen] = useState(initial?.hours?.open ?? '08:00');
  const [close, setClose] = useState(initial?.hours?.close ?? '20:00');
  const [bio, setBio] = useState(initial?.bio ?? '');
  const [payFirst, setPayFirst] = useState(initial?.payFirst ?? false);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [crop, setCrop] = useState(false);
  const { busy, run } = useAction();
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const bankAny = !!(bankName.trim() || bankAccountName.trim() || bankAccountNo.trim());
  const bankComplete = !!(bankName.trim() && bankAccountName.trim() && bankAccountNo.trim());
  const hasPayment = paymentMethod === 'promptpay' ? !!(promptpay.trim() && promptpayName.trim()) : bankComplete;

  const selectPaymentMethod = (method: 'promptpay' | 'bank') => {
    setPaymentMethod(method);
    if (method === 'promptpay') {
      setBankName('');
      setBankAccountName('');
      setBankAccountNo('');
    } else {
      setPromptpay('');
      setPromptpayName('');
    }
  };

  const missing = [
    !(photo || initial?.photoUrl) && 'รูปร้าน',
    !name.trim() && 'ชื่อร้าน',
    !kinds.length && 'ประเภทร้าน',
    !zones.length && 'จุดส่ง',
    !hasPayment && (paymentMethod === 'promptpay' ? (!promptpay.trim() ? 'เบอร์ PromptPay' : 'ชื่อผู้รับเงิน') : 'บัญชีธนาคาร'),
  ].filter(Boolean) as string[];
  const save = () => {
    if (!(photo || initial?.photoUrl) || !name.trim()) return toast('ใส่รูปร้านและชื่อร้านก่อน (บังคับ)', 'error');
    if (!kinds.length || !zones.length) return toast('เลือกประเภทร้านและที่ส่งอย่างน้อย 1 อย่าง', 'error');
    if (paymentMethod === 'bank' && bankAny && !bankComplete) return toast('กรอกชื่อธนาคาร ชื่อบัญชี และเลขบัญชีให้ครบ', 'error');
    if (!hasPayment) return toast(paymentMethod === 'promptpay' ? 'กรอก PromptPay และชื่อผู้รับเงินให้ครบ' : 'กรอกบัญชีธนาคารให้ครบ', 'error');
    void run(async () => {
      let photoUrl = initial?.photoUrl ?? null;
      if (photo) photoUrl = (await upload<{ url: string }>('/uploads', photo.blob)).url;
      const category = SHOP_CATEGORIES.filter((k) => kinds.includes(k)).join(CATEGORY_SEP);
      const body: ShopUpsertBody = {
        name, category, paymentMethod,
        promptpayId: paymentMethod === 'promptpay' ? promptpay : '',
        promptpayName: paymentMethod === 'promptpay' ? promptpayName : '',
        bankName: paymentMethod === 'bank' ? bankName : '',
        bankAccountName: paymentMethod === 'bank' ? bankAccountName : '',
        bankAccountNo: paymentMethod === 'bank' ? bankAccountNo : '',
        zones, hours: hasHours ? { open, close } : null, payFirst, photoUrl, bio,
      };
      onSaved(await api<MyShopDto>('/my/shop', { method: initial ? 'PATCH' : 'POST', body }));
    }, initial ? 'บันทึกแล้ว' : 'เปิดร้านแล้ว').catch(() => undefined);
  };

  return (
    <>
      <div className="pad shop-form-pad" style={{ paddingTop: 8, paddingBottom: 110 }}>
        <div className="sfrow">
          <div className="ph sm shopic" role="button" tabIndex={0} aria-label="รูปร้าน" onClick={() => setCrop(true)} onKeyDown={(e) => e.key === 'Enter' && setCrop(true)}>
            {photo ? (
              <img src={photo.url} alt="" />
            ) : initial?.photoUrl ? (
              <Img src={initial.photoUrl} alt="" />
            ) : (
              <span style={{ fontSize: 12, textAlign: 'center' }}>
                📷
                <br />
                รูปร้าน *
              </span>
            )}
          </div>
          <div style={{ flex: 1 }}>
            <label htmlFor="sfn" style={{ marginTop: 0 }}>
              ชื่อร้าน <span className="reqt">*</span>
            </label>
            <input id="sfn" maxLength={40} placeholder="เช่น ครัวห้อง 1205" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </div>
        <p className="meta" style={{ margin: '6px 0 0' }}>
          ต้องใส่ทั้งรูปร้านและชื่อร้าน รูปเป็นไอคอนเล็ก ครอปเป็นสี่เหลี่ยมให้
        </p>
        <label htmlFor="sfbio">
          แนะนำร้าน <span className="meta">(ไม่บังคับ)</span>
        </label>
        <textarea
          id="sfbio"
          maxLength={300}
          rows={3}
          placeholder="เช่น ทำกับข้าวเองทุกวัน ใช้วัตถุดิบสดจากตลาดเช้า ไม่ใส่ผงชูรส สั่งเผ็ดน้อยได้"
          value={bio}
          onChange={(e) => setBio(e.target.value)}
        />
        <p className="meta sfcount" aria-live="polite">
          <span>ลูกค้าจะเห็นใต้ชื่อร้าน</span>
          <span>{bio.length}/300</span>
        </p>
        <PhotoCrop open={crop} onClose={() => setCrop(false)} kind="square" onDone={(blob, url) => setPhoto({ blob, url })} />

        <label>ร้านขายอะไร (เลือกได้มากกว่า 1)</label>
        <div className="chips2">
          {SHOP_CATEGORIES.map((k) => (
            <button key={k} type="button" className={`chip ${kinds.includes(k) ? 'on' : ''}`} onClick={() => setKinds(toggle(kinds, k))}>
              {kinds.includes(k) ? '✓ ' : ''}
              {k}
            </button>
          ))}
        </div>

        <label>ส่งที่ไหนได้บ้าง</label>
        {DROPS.map(([k, t, d]) => (
          <button key={k} type="button" className={`dchk ${zones.includes(k) ? 'on' : ''}`} onClick={() => setZones(toggle(zones, k))}>
            <i>{zones.includes(k) ? '✓' : ''}</i>
            <span>
              <b>{t}</b>
              <small>{d}</small>
            </span>
          </button>
        ))}

        <label className="opt">
          <input type="checkbox" checked={hasHours} onChange={(e) => setHasHours(e.target.checked)} />
          <span>ตั้งเวลารับออเดอร์ (นอกเวลาปิดรับเอง)</span>
        </label>
        {hasHours && (
          <div className="two">
            <div>
              <label htmlFor="ot">เปิด</label>
              <input id="ot" type="time" value={open} onChange={(e) => setOpen(e.target.value)} />
            </div>
            <div>
              <label htmlFor="ct">ปิด</label>
              <input id="ct" type="time" value={close} onChange={(e) => setClose(e.target.value)} />
            </div>
          </div>
        )}

        <label>ช่องทางรับเงิน (เลือกได้ 1 แบบ)</label>
        <div className="chips2" role="radiogroup" aria-label="ช่องทางรับเงิน">
          <button type="button" role="radio" aria-checked={paymentMethod === 'promptpay'} className={`chip ${paymentMethod === 'promptpay' ? 'on' : ''}`} onClick={() => selectPaymentMethod('promptpay')}>PromptPay</button>
          <button type="button" role="radio" aria-checked={paymentMethod === 'bank'} className={`chip ${paymentMethod === 'bank' ? 'on' : ''}`} onClick={() => selectPaymentMethod('bank')}>บัญชีธนาคาร</button>
        </div>
        {paymentMethod === 'promptpay' ? (
          <>
            <label htmlFor="sfp">เบอร์โทรหรือเลขบัตร PromptPay</label>
            <input id="sfp" inputMode="numeric" placeholder="08x-xxx-xxxx" value={promptpay} onChange={(e) => setPromptpay(e.target.value)} />
            <label htmlFor="sfpn">ชื่อผู้รับเงินตาม PromptPay</label>
            <input id="sfpn" maxLength={80} placeholder="ชื่อที่แสดงในแอปธนาคาร" value={promptpayName} onChange={(e) => setPromptpayName(e.target.value)} />
          </>
        ) : (
          <>
            <label htmlFor="sfbn">ชื่อธนาคาร</label>
            <input id="sfbn" maxLength={40} placeholder="เช่น กสิกรไทย" value={bankName} onChange={(e) => setBankName(e.target.value)} />
            <label htmlFor="sfba">ชื่อบัญชี</label>
            <input id="sfba" maxLength={80} placeholder="ชื่อเจ้าของบัญชี" value={bankAccountName} onChange={(e) => setBankAccountName(e.target.value)} />
            <label htmlFor="sfno">เลขที่บัญชี</label>
            <input id="sfno" inputMode="numeric" maxLength={30} placeholder="เลขที่บัญชี" value={bankAccountNo} onChange={(e) => setBankAccountNo(e.target.value)} />
          </>
        )}
        <p className="note">ลูกค้าจะชำระตามช่องทางที่ร้านเลือก และแนบสลิปในออเดอร์ เงินเข้าร้านโดยตรง แอปไม่แตะเงิน</p>
        <label className="opt">
          <input type="checkbox" checked={payFirst} onChange={(e) => setPayFirst(e.target.checked)} />
          <span>พรีออเดอร์: เก็บเงินก่อนทำ (กันซื้อของมาแล้วไม่มีคนรับ)</span>
        </label>
        <div className="ban" role="note">
          <b>⛔ ห้ามขายในตลาด: ยา แอลกอฮอล์ สัตว์เลี้ยง</b>
          <span className="meta">ตามกฎของคอนโด ถ้าลงขาย ลูกบ้านกดรายงานได้ และแอดมินจะลบประกาศ</span>
        </div>
      </div>
      <div className="foot">
        {missing.length > 0 && <p className="foot-miss" role="status">ยังขาด: {missing.join(' · ')}</p>}
        <button className="btn y" disabled={busy || missing.length > 0} onClick={save}>
          {busy ? 'กำลังบันทึก…' : initial ? 'บันทึก' : 'เปิดร้าน'}
        </button>
      </div>
    </>
  );
}
