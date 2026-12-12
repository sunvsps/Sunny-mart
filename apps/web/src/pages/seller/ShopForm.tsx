import { SHOP_CATEGORIES, ZONE_LABELS, type MyShopDto, type ShopUpsertBody, type Zone } from '@sunnymart/shared';
import { useState } from 'react';
import { Img, PhotoPicker } from '../../components/ui';
import { api, upload } from '../../lib/api';
import { useAction } from '../../lib/hooks';

/** UC-03: open a shop in one screen; also used to edit it later. */
export function ShopForm({ initial, onSaved }: { initial?: MyShopDto; onSaved: (s: MyShopDto) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? SHOP_CATEGORIES[0]);
  const [promptpay, setPromptpay] = useState(initial?.promptpayId ?? '');
  const [zones, setZones] = useState<Zone[]>(initial?.zones ?? ['A', 'B']);
  const [hasHours, setHasHours] = useState(!!initial?.hours);
  const [open, setOpen] = useState(initial?.hours?.open ?? '08:00');
  const [close, setClose] = useState(initial?.hours?.close ?? '20:00');
  const [payFirst, setPayFirst] = useState(initial?.payFirst ?? false);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const { busy, run } = useAction();

  const save = () =>
    run(async () => {
      let photoUrl = initial?.photoUrl ?? null;
      if (photo) photoUrl = (await upload<{ url: string }>('/uploads', photo.blob)).url;
      const body: ShopUpsertBody = { name, category, promptpayId: promptpay, zones, hours: hasHours ? { open, close } : null, payFirst, photoUrl };
      onSaved(await api<MyShopDto>('/my/shop', { method: initial ? 'PATCH' : 'POST', body }));
    }, initial ? 'บันทึกแล้ว' : 'เปิดร้านแล้ว! เพิ่มเมนูแรกกันเลย').catch(() => undefined);

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label>รูปร้าน (ไม่บังคับ)</label>
      {!photo && initial?.photoUrl && <Img src={initial.photoUrl} alt="รูปร้าน" className="shop-hero-img" />}
      <PhotoPicker value={photo?.url ?? null} onChange={(blob, url) => setPhoto({ blob, url })} label="รูปร้านหรือเมนูเด่น" />
      <label htmlFor="sname">ชื่อร้าน</label>
      <input id="sname" required maxLength={40} placeholder="เช่น ครัวป้าแดง" value={name} onChange={(e) => setName(e.target.value)} />
      <label>ประเภท</label>
      <div className="chips">
        {SHOP_CATEGORIES.map((c) => (
          <button key={c} type="button" className={`chip ${category === c ? 'on' : ''}`} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
      </div>
      <label htmlFor="pp">PromptPay สำหรับรับเงิน</label>
      <input id="pp" required inputMode="numeric" placeholder="เบอร์มือถือ หรือเลขบัตรประชาชน" value={promptpay} onChange={(e) => setPromptpay(e.target.value)} />
      <p className="note">ลูกค้าโอนเข้าบัญชีนี้โดยตรง แอปไม่แตะเงิน</p>
      <label>ส่งที่ไหนได้บ้าง</label>
      <div className="chips">
        {(['A', 'B', 'door'] as const).map((z) => (
          <button key={z} type="button" className={`chip ${zones.includes(z) ? 'on' : ''}`} onClick={() => setZones((x) => (x.includes(z) ? x.filter((y) => y !== z) : [...x, z]))}>
            {ZONE_LABELS[z]}
          </button>
        ))}
      </div>
      <label className="switch">
        <input type="checkbox" checked={hasHours} onChange={(e) => setHasHours(e.target.checked)} />
        <span>ตั้งเวลาเปิด-ปิด (นอกเวลาปิดรับเอง)</span>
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
      <label className="switch">
        <input type="checkbox" checked={payFirst} onChange={(e) => setPayFirst(e.target.checked)} />
        <span>พรีออเดอร์: เก็บเงินก่อนทำ (กันซื้อของมาแล้วไม่มีคนรับ)</span>
      </label>
      <button className="btn btn-primary" disabled={busy || !name.trim() || !promptpay.trim() || !zones.length}>
        {busy ? 'กำลังบันทึก…' : initial ? 'บันทึก' : 'เปิดร้านเลย'}
      </button>
      {!initial && <p className="note center">เปิดได้ทันที ไม่ต้องรอแอดมินอนุมัติ</p>}
    </form>
  );
}
