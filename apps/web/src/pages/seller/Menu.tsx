import { BANNED_RULE_TEXT, type MenuItemBody, type MenuItemDto, type MyShopDto, type OptionGroupInput } from '@sunnymart/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Empty, Img, Loading, Money, PhotoPicker, Sheet, TopBar } from '../../components/ui';
import { ApiFailure, api, upload } from '../../lib/api';
import { toast, useAction, useApi } from '../../lib/hooks';

const SOLD_LABEL = { no: 'มีขาย', today: 'หมดวันนี้', indefinite: 'หมดไม่มีกำหนด' } as const;

/** UC-15: menu list with one-tap sold-out, plus import from an OpenChat post (UC-15c). */
export function MenuManagePage() {
  const shop = useApi<MyShopDto>('/my/shop');
  const [importing, setImporting] = useState(false);
  const { run } = useAction();
  if (!shop.data) return <Loading />;
  const setSold = (item: MenuItemDto, soldOut: MenuItemDto['soldOut']) =>
    run(async () => {
      await api(`/my/shop/menu/${item.id}/sold-out`, { body: { soldOut } });
      await shop.reload();
    }, soldOut === 'no' ? `${item.name} กลับมามีขายแล้ว` : `${item.name} ${SOLD_LABEL[soldOut]}`).catch(() => undefined);

  return (
    <main className="page">
      <TopBar title="เมนูของร้าน" right={<Link to="/seller/menu/new" className="btn-link">+ เพิ่ม</Link>} />
      <div className="pad two">
        <Link to="/seller/menu/new" className="btn btn-primary">
          ➕ เพิ่มเมนู
        </Link>
        <button className="btn btn-outline" onClick={() => setImporting(true)}>
          📋 วางจากโพสต์
        </button>
      </div>
      {shop.data.menu.length === 0 && <Empty icon="🍽" title="ยังไม่มีเมนู" />}
      <div className="list">
        {shop.data.menu.map((m) => (
          <div key={m.id} className={`menu-manage ${m.soldOut !== 'no' ? 'dim' : ''}`}>
            <Img src={m.photoUrl} alt="" className="menu-img" />
            <div className="grow">
              <Link to={`/seller/menu/${m.id}`}>
                <b>{m.name}</b>
              </Link>
              <div className="note">
                <Money satang={m.priceSatang} />
                {m.optionGroups.length > 0 && ` · ตัวเลือก ${m.optionGroups.length} กลุ่ม`}
                {m.photoUrl.includes('/sample/') && ' · ยังใช้ภาพตัวอย่าง'}
              </div>
              <div className="chips small">
                {(['no', 'today', 'indefinite'] as const).map((s) => (
                  <button key={s} className={`chip ${m.soldOut === s ? (s === 'no' ? 'on' : 'on bad') : ''}`} onClick={() => m.soldOut !== s && setSold(m, s)}>
                    {SOLD_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
      <Sheet open={importing} onClose={() => setImporting(false)} title="นำเข้าเมนูจากโพสต์ OpenChat">
        <ImportMenu
          onDone={() => {
            setImporting(false);
            void shop.reload();
          }}
        />
      </Sheet>
    </main>
  );
}

/** Lines with a price ("65", "65 บาท", "65.-", "฿65") become menu rows the seller can untick. */
export function parseMenuPost(text: string) {
  const out: { name: string; priceSatang: number }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^[\s•\-*\d.)]+(?=\D)/, '').trim();
    const m = line.match(/^(.*?)[\s:=-]*(?:฿\s*)?(\d{1,5}(?:\.\d{1,2})?)\s*(?:บาท|บ\.|\.-|-|฿)?\s*$/);
    if (m && m[1] && m[1].trim().length > 1) out.push({ name: m[1].trim().replace(/[\s:.-]+$/, ''), priceSatang: Math.round(Number(m[2]) * 100) });
  }
  return out;
}

function ImportMenu({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState('');
  const [off, setOff] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState<string | null>(null);
  const { busy, run } = useAction();
  const rows = parseMenuPost(text);
  const chosen = rows.filter((_, i) => !off.has(i));
  const save = (confirmNotBanned = false) =>
    run(async () => {
      try {
        await api('/my/shop/menu/import', { body: { items: chosen, confirmNotBanned } });
        onDone();
      } catch (e) {
        if (e instanceof ApiFailure && e.code === 'banned_warning') return setConfirm(e.message);
        throw e;
      }
    }).catch(() => undefined);
  return (
    <div>
      <textarea rows={6} placeholder={'วางโพสต์เมนูเดิม เช่น\nกะเพราหมูสับ 60\nข้าวผัดปู 80 บาท'} value={text} onChange={(e) => setText(e.target.value)} />
      {rows.length > 0 && <p className="note">พบ {rows.length} เมนู ติ๊กออกบรรทัดที่ไม่ใช่เมนู</p>}
      {rows.map((r, i) => (
        <label key={i} className={`opt ${off.has(i) ? '' : 'on'}`}>
          <input type="checkbox" checked={!off.has(i)} onChange={() => setOff((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; })} />
          <span>{r.name}</span>
          <span className="note">
            <Money satang={r.priceSatang} />
          </span>
        </label>
      ))}
      <p className="note">เมนูที่นำเข้าใช้ภาพตัวอย่างไปก่อน แก้ใส่รูปจริงทีหลังได้ · {BANNED_RULE_TEXT}</p>
      {confirm && <div className="banner banner-bad">{confirm}</div>}
      <button className="btn btn-primary" disabled={busy || !chosen.length} onClick={() => save(!!confirm)}>
        {confirm ? 'ยืนยันว่าไม่ใช่ของห้ามขาย และนำเข้า' : `นำเข้า ${chosen.length} เมนู`}
      </button>
    </div>
  );
}

const TEMPLATES: Record<string, OptionGroupInput> = {
  'ความเผ็ด': { name: 'ระดับความเผ็ด', required: true, multi: false, options: [{ name: 'ไม่เผ็ด', extraSatang: 0 }, { name: 'เผ็ดน้อย', extraSatang: 0 }, { name: 'เผ็ดกลาง', extraSatang: 0 }, { name: 'เผ็ดมาก', extraSatang: 0 }] },
  'ไข่': { name: 'เพิ่มไข่', required: false, multi: true, options: [{ name: 'ไข่ดาว', extraSatang: 1000 }, { name: 'ไข่เจียว', extraSatang: 1000 }] },
  'ขนาด': { name: 'ขนาด', required: true, multi: false, options: [{ name: 'ธรรมดา', extraSatang: 0 }, { name: 'พิเศษ', extraSatang: 1000 }] },
  'ความหวาน': { name: 'ความหวาน', required: true, multi: false, options: [{ name: 'หวานน้อย', extraSatang: 0 }, { name: 'หวานปกติ', extraSatang: 0 }, { name: 'ไม่หวาน', extraSatang: 0 }] },
};

/** UC-15b Add Menu: photo (required), name, price, option groups. Built for one-hand phone use. */
export function MenuEditPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const shop = useApi<MyShopDto>('/my/shop');
  const existing = shop.data?.menu.find((m) => m.id === id);
  if (id && !shop.data) return <Loading />;
  return <MenuForm key={existing?.id ?? 'new'} existing={existing} sections={[...new Set(shop.data?.menu.map((m) => m.section).filter(Boolean) as string[])]} onSaved={() => nav('/seller/menu', { replace: true })} />;
}

function MenuForm({ existing, sections, onSaved }: { existing?: MenuItemDto; sections: string[]; onSaved: () => void }) {
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [name, setName] = useState(existing?.name ?? '');
  const [price, setPrice] = useState(existing ? String(existing.priceSatang / 100) : '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [section, setSection] = useState(existing?.section ?? '');
  const [recommended, setRecommended] = useState(existing?.recommended ?? false);
  const [groups, setGroups] = useState<OptionGroupInput[]>(
    existing?.optionGroups.map((g) => ({ name: g.name, required: g.required, multi: g.multi, options: g.options.map((o) => ({ name: o.name, extraSatang: o.extraSatang })) })) ?? [],
  );
  const [bannedMsg, setBannedMsg] = useState<string | null>(null);
  const { busy, run } = useAction();
  const nav = useNavigate();
  const priceOk = /^\d+(\.\d{1,2})?$/.test(price);
  const hasPhoto = !!photo || !!existing?.photoUrl;

  const save = (confirmNotBanned = false) =>
    run(async () => {
      let photoUrl = existing?.photoUrl ?? '';
      if (photo) photoUrl = (await upload<{ url: string }>('/uploads', photo.blob)).url;
      const body: MenuItemBody = {
        name,
        priceSatang: Math.round(Number(price) * 100),
        description: description || null,
        section: section || null,
        recommended,
        photoUrl,
        optionGroups: groups.map((g) => ({ ...g, options: g.options.filter((o) => o.name.trim()) })).filter((g) => g.name.trim() && g.options.length),
        confirmNotBanned,
      };
      try {
        await api(existing ? `/my/shop/menu/${existing.id}` : '/my/shop/menu', { method: existing ? 'PUT' : 'POST', body });
      } catch (e) {
        if (e instanceof ApiFailure && e.code === 'banned_warning') {
          setBannedMsg(e.message);
          return;
        }
        throw e;
      }
      toast(existing ? 'บันทึกเมนูแล้ว' : `เพิ่ม ${name} แล้ว`);
      onSaved();
    }).catch(() => undefined);

  const updateGroup = (i: number, g: Partial<OptionGroupInput>) => setGroups((gs) => gs.map((x, j) => (j === i ? { ...x, ...g } : x)));

  return (
    <main className="page">
      <TopBar title={existing ? 'แก้ไขเมนู' : 'เพิ่มเมนู'} />
      <form
        className="form pad"
        onSubmit={(e) => {
          e.preventDefault();
          void save(!!bannedMsg);
        }}
      >
        <div className="rule">🚫 {BANNED_RULE_TEXT}</div>
        <label>รูปเมนู (บังคับ)</label>
        {!photo && existing && <Img src={existing.photoUrl} alt="" className="sheet-img" />}
        <PhotoPicker value={photo?.url ?? null} onChange={(blob, url) => setPhoto({ blob, url })} label="ถ่ายรูปอาหาร" />
        <label htmlFor="mname">ชื่อเมนู</label>
        <input id="mname" required maxLength={60} placeholder="เช่น กะเพราหมูสับไข่ดาว" value={name} onChange={(e) => { setName(e.target.value); setBannedMsg(null); }} />
        <label htmlFor="mprice">ราคา (บาท)</label>
        <input id="mprice" required inputMode="decimal" placeholder="60" value={price} onChange={(e) => setPrice(e.target.value)} />
        <label htmlFor="mdesc">คำอธิบาย (ไม่บังคับ)</label>
        <input id="mdesc" maxLength={200} placeholder="เช่น หมูสับเน้น ๆ ผัดพริกสด" value={description} onChange={(e) => setDescription(e.target.value)} />
        <label htmlFor="msec">หมวดในร้าน (ไม่บังคับ)</label>
        <input id="msec" list="sections" maxLength={30} placeholder="เช่น จานเดียว, เครื่องดื่ม" value={section} onChange={(e) => setSection(e.target.value)} />
        <datalist id="sections">
          {sections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <label className="switch">
          <input type="checkbox" checked={recommended} onChange={(e) => setRecommended(e.target.checked)} />
          <span>⭐ ติดป้ายแนะนำ</span>
        </label>

        <h2>ตัวเลือกเสริม</h2>
        <div className="chips">
          {Object.keys(TEMPLATES).map((t) => (
            <button key={t} type="button" className="chip" onClick={() => setGroups((g) => (g.some((x) => x.name === TEMPLATES[t]!.name) ? (toast(`มีกลุ่ม ${TEMPLATES[t]!.name} แล้ว`), g) : [...g, structuredClone(TEMPLATES[t]!)]))}>
              + {t}
            </button>
          ))}
          <button type="button" className="chip" onClick={() => setGroups((g) => [...g, { name: '', required: false, multi: false, options: [{ name: '', extraSatang: 0 }] }])}>
            + สร้างเอง
          </button>
        </div>
        {groups.map((g, i) => (
          <div key={i} className="group-edit">
            <div className="row-between">
              <input aria-label="ชื่อกลุ่ม" placeholder="ชื่อกลุ่ม เช่น ท็อปปิ้ง" value={g.name} onChange={(e) => updateGroup(i, { name: e.target.value })} />
              <button type="button" className="icon-btn" aria-label="ลบกลุ่ม" onClick={() => setGroups((gs) => gs.filter((_, j) => j !== i))}>
                🗑
              </button>
            </div>
            <div className="chips small">
              <button type="button" className={`chip ${g.required && !g.multi ? 'on' : ''}`} onClick={() => updateGroup(i, { required: true, multi: false })}>
                ต้องเลือก 1
              </button>
              <button type="button" className={`chip ${g.multi ? 'on' : ''}`} onClick={() => updateGroup(i, { multi: true, required: false })}>
                เลือกได้หลายอย่าง
              </button>
              <button type="button" className={`chip ${!g.required && !g.multi ? 'on' : ''}`} onClick={() => updateGroup(i, { required: false, multi: false })}>
                ไม่บังคับ
              </button>
            </div>
            {g.options.map((o, k) => (
              <div key={k} className="opt-edit">
                <input aria-label="ชื่อตัวเลือก" placeholder="ชื่อตัวเลือก" value={o.name} onChange={(e) => updateGroup(i, { options: g.options.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} />
                <input aria-label="ราคาเพิ่ม" inputMode="numeric" placeholder="+0" value={o.extraSatang ? String(o.extraSatang / 100) : ''} onChange={(e) => updateGroup(i, { options: g.options.map((x, j) => (j === k ? { ...x, extraSatang: Math.round(Number(e.target.value || 0) * 100) || 0 } : x)) })} />
                <button type="button" className="icon-btn" aria-label="ลบตัวเลือก" onClick={() => updateGroup(i, { options: g.options.filter((_, j) => j !== k) })}>
                  ×
                </button>
              </div>
            ))}
            <button type="button" className="btn-link" onClick={() => updateGroup(i, { options: [...g.options, { name: '', extraSatang: 0 }] })}>
              + เพิ่มตัวเลือก
            </button>
            <p className="note">ราคาเพิ่ม 0 = ฟรี</p>
          </div>
        ))}

        {bannedMsg && <div className="banner banner-bad">{bannedMsg}</div>}
        <button className="btn btn-primary" disabled={busy || !hasPhoto || !name.trim() || !priceOk}>
          {busy ? 'กำลังบันทึก…' : !hasPhoto ? 'ใส่รูปเมนูก่อน' : bannedMsg ? 'ยืนยันว่าไม่ใช่ของห้ามขาย และบันทึก' : existing ? 'บันทึก' : 'เพิ่มเมนู'}
        </button>
        {existing && (
          <button
            type="button"
            className="btn btn-ghost danger"
            disabled={busy}
            onClick={() => run(() => api(`/my/shop/menu/${existing.id}`, { method: 'DELETE' }), 'ลบเมนูแล้ว').then(() => nav('/seller/menu', { replace: true })).catch(() => undefined)}
          >
            ลบเมนูนี้
          </button>
        )}
      </form>
    </main>
  );
}
