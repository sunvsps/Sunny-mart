import { BANNED_RULE_TEXT, type MenuItemBody, type MenuItemDto, type MyShopDto, type OptionGroupInput } from '@sunnymart/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { IconPlus } from '../../components/icons';
import { Img, Loading, Money, Sheet, TopBar } from '../../components/ui';
import { PhotoCrop } from '../../ix/kit';
import { formatBaht } from '@sunnymart/shared';
import { ApiFailure, api, upload } from '../../lib/api';
import { toast, useAction, useApi } from '../../lib/hooks';

const SOLD_LABEL = { no: 'มีขาย', today: 'หมดวันนี้', indefinite: 'หมดไม่มีกำหนด' } as const;

/** UC-15: menu list with one-tap sold-out. One "เพิ่มเมนูใหม่" button on top; no OpenChat import (ตลาดลูกบ้าน rule). */
export function MenuManagePage() {
  const shop = useApi<MyShopDto>('/my/shop');
  const { run } = useAction();
  if (!shop.data) return <Loading />;
  const setSold = (item: MenuItemDto, soldOut: MenuItemDto['soldOut']) =>
    run(async () => {
      await api(`/my/shop/menu/${item.id}/sold-out`, { body: { soldOut } });
      await shop.reload();
    }, soldOut === 'no' ? `${item.name} กลับมามีขายแล้ว` : `${item.name} ${SOLD_LABEL[soldOut]}`).catch(() => undefined);

  const sections = [...new Map(shop.data.menu.map((m) => [m.section || 'เมนู', 0])).keys()];
  return (
    <>
      <TopBar title="เมนูและสต็อก" />
      <div className="pad">
        <Link className="addm" to="/seller/menu/new">
          <IconPlus /> เพิ่มเมนูใหม่
        </Link>
        <div className="legend">
          <span className="sw demo">
            <input type="checkbox" checked readOnly tabIndex={-1} aria-hidden="true" />
            <span />
          </span>
          <div>
            <b>สวิตช์ข้างเมนู = มีขาย / หมด</b>
            <br />
            ปิดเมื่อของหมด ลูกค้าจะเห็นป้าย “หมด” และสั่งเมนูนั้นไม่ได้ เปิดกลับเมื่อมีของ เมนูไม่ถูกลบ · แตะชื่อเมนูเพื่อแก้รูป ราคา และตัวเลือก
          </div>
        </div>
        {shop.data.menu.length === 0 && <div className="empty">ยังไม่มีเมนู</div>}
        {sections.map((sec) => (
          <div key={sec}>
            <h2 style={{ fontSize: 17, margin: '18px 0 4px' }}>{sec}</h2>
            {shop.data!.menu
              .filter((m) => (m.section || 'เมนู') === sec)
              .map((m) => (
                <div key={m.id}>
                  <div className="mr" style={{ cursor: 'default' }}>
                    <Link to={`/seller/menu/${m.id}`} style={{ display: 'flex', gap: 12, flex: 1, minWidth: 0, alignItems: 'center' }}>
                      <Img src={m.photoUrl} alt={m.name} className="d" />
                      <div className="tx">
                        <div>{m.name}</div>
                        <b>{formatBaht(m.priceSatang)}</b>
                        {m.optionGroups.length > 0 && (
                          <div className="meta" style={{ fontSize: 12.5 }}>
                            ตัวเลือก: {m.optionGroups.map((g) => g.name + (g.required ? ' (บังคับ)' : '')).join(' · ')}
                          </div>
                        )}
                        {m.photoUrl.includes('/sample/') && <div className="meta" style={{ fontSize: 12.5 }}>ยังใช้ภาพตัวอย่าง</div>}
                        {m.soldOut !== 'no' && <span className="pill cancel">{m.soldOut === 'today' ? 'หมดวันนี้' : 'หมดไม่มีกำหนด'}</span>}
                      </div>
                    </Link>
                    <div className="swl">
                      <label className="sw">
                        <input type="checkbox" checked={m.soldOut === 'no'} onChange={(e) => setSold(m, e.target.checked ? 'no' : 'today')} aria-label={`มีขาย ${m.name}`} />
                        <span />
                      </label>
                      <small className={m.soldOut === 'no' ? '' : 'no'}>{m.soldOut === 'no' ? 'มีขาย' : 'หมด'}</small>
                    </div>
                  </div>
                  {m.soldOut !== 'no' && (
                    <div className="offc">
                      <span className="meta">หมดถึง</span>
                      <button className={m.soldOut === 'today' ? 'on' : ''} onClick={() => m.soldOut !== 'today' && setSold(m, 'today')}>
                        วันนี้ (พรุ่งนี้เปิดเอง)
                      </button>
                      <button className={m.soldOut === 'indefinite' ? 'on' : ''} onClick={() => m.soldOut !== 'indefinite' && setSold(m, 'indefinite')}>
                        ไม่มีกำหนด
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
        ))}
      </div>
    </>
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

const TEMPLATES: Record<string, OptionGroupInput> = {
  'ความเผ็ด': { name: 'ระดับความเผ็ด', required: true, multi: false, options: [{ name: 'ไม่เผ็ด', extraSatang: 0 }, { name: 'เผ็ดน้อย', extraSatang: 0 }, { name: 'เผ็ดกลาง', extraSatang: 0 }, { name: 'เผ็ดมาก', extraSatang: 0 }] },
  'ไข่': { name: 'เพิ่มไข่', required: false, multi: true, options: [{ name: 'ไข่ดาว', extraSatang: 1000 }, { name: 'ไข่เจียว', extraSatang: 1000 }] },
  'ขนาด': { name: 'ขนาด', required: true, multi: false, options: [{ name: 'ธรรมดา', extraSatang: 0 }, { name: 'พิเศษ', extraSatang: 1000 }] },
  'ความหวาน': { name: 'ความหวาน', required: true, multi: false, options: [{ name: 'หวานน้อย', extraSatang: 0 }, { name: 'หวานปกติ', extraSatang: 0 }, { name: 'ไม่หวาน', extraSatang: 0 }] },
};

/** UC-15b Add Menu: photo (required), name, price, option groups. Built for one-hand phone use. */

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
  const [crop, setCrop] = useState(false);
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
    <>
      <TopBar title={existing ? 'แก้ไขเมนู' : 'เพิ่มเมนูใหม่'} />
      <form
        id="amf"
        className="pad"
        style={{ paddingTop: 6, paddingBottom: 120 }}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save(!!bannedMsg);
        }}
      >
        <label>
          รูปเมนู <span className="reqt">*</span>
        </label>
        <div className="phs">
          <div className="ph sm" role="button" tabIndex={0} onClick={() => setCrop(true)} onKeyDown={(e) => e.key === 'Enter' && setCrop(true)}>
            {photo ? (
              <img src={photo.url} alt="รูปเมนู" />
            ) : existing ? (
              <Img src={existing.photoUrl} alt="รูปเมนู" />
            ) : (
              <span style={{ textAlign: 'center', fontSize: 13 }}>
                📷
                <br />
                รูปเมนู
              </span>
            )}
          </div>
          <div className="meta">
            เลือกรูปแล้วเลื่อนและซูม เลือกส่วนที่จะโชว์ได้
            {hasPhoto && (
              <>
                <br />
                <button type="button" className="lnk" onClick={() => setCrop(true)}>
                  เปลี่ยน / ครอปใหม่
                </button>
              </>
            )}
          </div>
        </div>
        <PhotoCrop open={crop} onClose={() => setCrop(false)} kind="free" onDone={(blob, url) => setPhoto({ blob, url })} />
        <label htmlFor="amn">
          ชื่อเมนู <span className="reqt">*</span>
        </label>
        <input id="amn" required maxLength={60} placeholder="เช่น ผัดกะเพราหมูสับ ราดข้าว" value={name} onChange={(e) => { setName(e.target.value); setBannedMsg(null); }} />
        <label htmlFor="amd">คำอธิบาย (ไม่บังคับ)</label>
        <input id="amd" maxLength={200} placeholder="เช่น หมูสับผัดใบกะเพราแท้ ไข่ดาวแยก" value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="two">
          <div>
            <label htmlFor="amp">
              ราคา (บาท) <span className="reqt">*</span>
            </label>
            <input id="amp" required inputMode="decimal" placeholder="60" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ams">หมวดเมนู</label>
            <input id="ams" list="secs" maxLength={30} placeholder="เช่น จานเดียว" value={section} onChange={(e) => setSection(e.target.value)} />
            <datalist id="secs">
              {sections.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </div>
        </div>
        <label className="opt" style={{ border: 0 }}>
          <input type="checkbox" checked={recommended} onChange={(e) => setRecommended(e.target.checked)} />
          <span>ติดป้าย “แนะนำ” ให้ขึ้นด้านบนของร้าน</span>
        </label>

        <h2 style={{ fontSize: 18, margin: '18px 0 2px' }}>ตัวเลือกเสริม</h2>
        <p className="meta" style={{ margin: 0 }}>
          ให้ลูกค้าเลือก เช่น ระดับความเผ็ด หรือเพิ่มไข่ดาว +10 บาท
        </p>
        {groups.map((g, i) => (
          <div key={i} className="amc">
            <div className="gh">
              <input maxLength={40} aria-label="ชื่อกลุ่มตัวเลือก" placeholder="ชื่อกลุ่ม เช่น เพิ่มท็อปปิ้ง" value={g.name} onChange={(e) => updateGroup(i, { name: e.target.value })} />
              <button type="button" className="xb" aria-label="ลบกลุ่มนี้" onClick={() => setGroups((gs) => gs.filter((_, j) => j !== i))}>
                🗑
              </button>
            </div>
            <div className="amseg">
              <button type="button" className={g.required && !g.multi ? 'on' : ''} onClick={() => updateGroup(i, { required: true, multi: false })}>
                ลูกค้าต้องเลือก 1 อย่าง
              </button>
              <button type="button" className={!g.required ? 'on' : ''} onClick={() => updateGroup(i, { required: false, multi: true })}>
                ไม่บังคับ เลือกได้หลายอย่าง
              </button>
            </div>
            {g.options.map((o, k) => (
              <div key={k} className="chr">
                <input aria-label="ชื่อตัวเลือก" maxLength={40} placeholder="ชื่อตัวเลือก เช่น ไข่ดาว" value={o.name} onChange={(e) => updateGroup(i, { options: g.options.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} />
                <div className="pr">
                  <span>+฿</span>
                  <input
                    aria-label="ราคาเพิ่ม"
                    inputMode="numeric"
                    placeholder="0"
                    value={o.extraSatang ? String(o.extraSatang / 100) : ''}
                    onChange={(e) => updateGroup(i, { options: g.options.map((x, j) => (j === k ? { ...x, extraSatang: Math.round(Number(e.target.value || 0) * 100) || 0 } : x)) })}
                  />
                </div>
                <button type="button" className="xb" aria-label="ลบตัวเลือก" onClick={() => updateGroup(i, { options: g.options.filter((_, j) => j !== k) })}>
                  ×
                </button>
              </div>
            ))}
            <button type="button" className="lnk" onClick={() => updateGroup(i, { options: [...g.options, { name: '', extraSatang: 0 }] })}>
              + เพิ่มตัวเลือก
            </button>
          </div>
        ))}
        <button type="button" className="addg" onClick={() => setGroups((g) => [...g, { name: '', required: false, multi: true, options: [{ name: '', extraSatang: 0 }] }])}>
          + เพิ่มกลุ่มตัวเลือก
        </button>
        <div className="meta" style={{ marginTop: 10 }}>
          หรือเริ่มจากแบบที่ใช้บ่อย
        </div>
        <div className="tpl">
          {Object.entries({ 'ความเผ็ด': '🌶 ระดับความเผ็ด', 'ไข่': '🍳 เพิ่มไข่', 'ขนาด': 'ขนาด ธรรมดา/พิเศษ', 'ความหวาน': 'ความหวาน' }).map(([t, label]) => (
            <button key={t} type="button" onClick={() => setGroups((g) => (g.some((x) => x.name === TEMPLATES[t]!.name) ? (toast(`มีกลุ่ม ${TEMPLATES[t]!.name} แล้ว`), g) : [...g, structuredClone(TEMPLATES[t]!)]))}>
              {label}
            </button>
          ))}
        </div>

        <div className="ban" role="note">
          <b>⛔ ห้ามขายในตลาด: ยา, แอลกอฮอล์ และสัตว์เลี้ยง</b>
          <span className="meta">{BANNED_RULE_TEXT}</span>
          {bannedMsg && (
            <div style={{ marginTop: 8 }}>
              <b style={{ color: '#c4282d' }}>{bannedMsg}</b>
              <span className="meta">ถ้าไม่ใช่ของห้ามขาย กดบันทึกอีกครั้งเพื่อยืนยัน</span>
            </div>
          )}
        </div>
        {existing && (
          <button
            type="button"
            className="btn g"
            style={{ marginTop: 22, color: '#d93a22' }}
            disabled={busy}
            onClick={() => run(() => api(`/my/shop/menu/${existing.id}`, { method: 'DELETE' }), 'ลบเมนูแล้ว').then(() => nav('/seller/menu', { replace: true })).catch(() => undefined)}
          >
            ลบเมนูนี้
          </button>
        )}
      </form>
      <div className="foot">
        <button className="btn y" type="submit" form="amf" disabled={busy || !hasPhoto || !name.trim() || !priceOk}>
          {busy ? 'กำลังบันทึก…' : !hasPhoto ? 'ใส่รูปเมนูก่อน' : !name.trim() || !priceOk ? 'ใส่ชื่อและราคาก่อน' : bannedMsg ? 'ยืนยันว่าไม่ใช่ของห้ามขาย และบันทึก' : existing ? 'บันทึกการแก้ไข' : 'บันทึกและเปิดขาย'}
        </button>
      </div>
    </>
  );
}
