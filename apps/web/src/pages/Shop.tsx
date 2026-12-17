import { ZONE_LABELS, formatBaht, formatThaiTime, type MenuItemDto, type ShopDetailDto } from '@sunnymart/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CountdownPill, dayLabel } from '../components/cards';
import { IconBack, IconPlus, IconX } from '../components/icons';
import { ErrorBox, Img } from '../components/ui';
import { useCart } from '../lib/cart';
import { useAuth } from '../lib/auth';
import { toast, useApi } from '../lib/hooks';
import { ShareButton } from '../components/ShareButton';
import { useNavigate } from 'react-router-dom';
import { api, apiUrl } from '../lib/api';
import { PhotoViewer } from '../ix/kit';

export function ShopPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: shop, error, reload } = useApi<ShopDetailDto>(`/shops/${id}`, { pollMs: 60_000 });
  const imagePaths = shop ? [shop.photoUrl, ...shop.menu.map((item) => item.photoUrl)].filter((src): src is string => !!src) : [];
  const imageKey = shop ? `${shop.id}\u001f${imagePaths.join('\u001f')}` : '';
  const [readyImageKey, setReadyImageKey] = useState('');
  const cart = useCart();
  const { me } = useAuth();
  const [picked, setPicked] = useState<MenuItemDto | null>(null);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('rec');
  const [showStickyBack, setShowStickyBack] = useState(false);

  useEffect(() => {
    if (!shop || !imageKey) return;
    let cancelled = false;
    const sources = [...new Set(imagePaths.map(apiUrl))];
    void Promise.all(sources.map((src) => new Promise<void>((resolve) => {
      const image = new Image();
      const finish = () => resolve();
      image.onload = finish;
      image.onerror = finish;
      image.src = src;
      if (image.complete) finish();
    }))).then(() => {
      if (!cancelled) setReadyImageKey(imageKey);
    });
    return () => { cancelled = true; };
  }, [imageKey]);

  useEffect(() => {
    const onScroll = () => setShowStickyBack(window.scrollY > 120);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const sections = useMemo(() => {
    const m = new Map<string, MenuItemDto[]>();
    for (const i of shop?.menu ?? []) {
      const s = i.section || 'เมนู';
      m.set(s, [...(m.get(s) ?? []), i]);
    }
    return [...m];
  }, [shop]);

  // Deep link from search: /shop/:id?item=…, or the first 8 characters of the id from a short share link.
  useEffect(() => {
    const want = params.get('item')?.toLowerCase();
    if (!want || !shop) return;
    const it = shop.menu.find((m) => m.id === want) ?? (want.length === 8 ? shop.menu.find((m) => m.id.startsWith(want)) : undefined);
    if (it && shop.orderable && shop.ownerId !== me?.id) setPicked(it);
    setParams({}, { replace: true });
  }, [params, shop, setParams, me?.id]);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!shop || readyImageKey !== imageKey) return <ShopDetailSkeleton />;
  // The owner sees their own shop as buyers do, but can't order from it (the API refuses `own_shop`).
  const own = !!me && shop.ownerId === me.id;
  const canOrder = shop.orderable && !own;
  const mine = cart.cart[shop.id];
  const inCart = (itemId: string) => mine?.lines.filter((l) => l.itemId === itemId).reduce((n, l) => n + l.qty, 0) ?? 0;
  const mineCount = mine?.lines.reduce((n, l) => n + l.qty, 0) ?? 0;
  const mineTotal = mine?.lines.reduce((n, l) => n + l.qty * l.unitSatang, 0) ?? 0;
  const out = (it: MenuItemDto) => it.soldOut !== 'no' || it.remaining === 0;
  const recs = shop.menu.filter((i) => i.recommended && !out(i));
  const qq = q.trim();
  const shown: [string, MenuItemDto[]][] = qq ? [[`ผลการค้นหา “${qq}”`, shop.menu.filter((i) => i.name.includes(qq))]] : sections;
  const open = (it: MenuItemDto) => (canOrder && !out(it) ? setPicked(it) : toast(own ? 'สั่งจากร้านของตัวเองไม่ได้' : shop.orderable ? 'เมนูนี้หมดแล้ว' : 'ร้านยังไม่เปิดรับออเดอร์'));
  const jump = (k: string) => {
    if (k === 'rv') {
      nav(`/shop/${shop?.id}/reviews`);
      return;
    }
    setTab(k);
    document.getElementById(`sec-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const addBtn = (it: MenuItemDto) => {
    if (own) return null;
    const n = inCart(it.id);
    return (
      <span className={`add ${n ? 'n' : ''} ${shop.orderable ? '' : 'dis'}`} aria-hidden="true">
        {n || <IconPlus />}
      </span>
    );
  };
  const r = shop.openRound;

  return (
    <>
      <div className="shopcover">
        <div className="bar shopbar">
          <button className="ib" aria-label="กลับ" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}>
            <IconBack />
          </button>
          <span style={{ flex: 1 }} />
          <ShareButton title={shop.name} path={`/shop/${shop.id}`} />
        </div>
        <div className="shead">
          <Img src={shop.photoUrl ?? shop.menu[0]?.photoUrl ?? null} alt="" className="hero" />
        </div>
      </div>
      <div className="sinfo">
        {/* A closed shop says so first, with when it opens; no "open" tag next to it. */}
        {own && (
          <div className="closedbar ownbar" role="status">
            <b>🏪 นี่คือร้านของคุณ</b>
            <span>ลูกบ้านจะเห็นหน้าร้านแบบนี้ · สั่งจากร้านตัวเองไม่ได้</span>
            <Link to="/seller">ไปจัดการร้าน ›</Link>
          </div>
        )}
        {!own && !shop.orderable && (
          <div className="closedbar" role="status">
            <b>😴 {shop.mode === 'round' ? 'ยังไม่เปิดรอบส่ง' : 'ร้านพักอยู่'}{shop.hours ? ` · เปิดรับ ${shop.hours.open}–${shop.hours.close}` : ''}</b>
            <span>ดูเมนูได้ แต่สั่งได้ตอนร้านเปิด</span>
          </div>
        )}
        {shop.mode === 'round' ? <span className="rtag2">🛵 ร้านแบบรอบส่ง · สั่งล่วงหน้า</span> : shop.orderable && <span className="ntag">⚡ ร้านเปิดปกติ · สั่งแล้วทำเลย</span>}
        <h1 className="big">{shop.name}</h1>
        <div className="meta">
          {shop.rating && (
            <>
              <span className="stars">★</span> {shop.rating.avg} ({shop.rating.count} รีวิว) ·{' '}
            </>
          )}
          {shop.ownerNickname}
        </div>
        {shop.bio && <ShopBio text={shop.bio} />}
        <div className="meta">
          <span className={shop.orderable ? 'open' : 'closed'}>{shop.orderable ? 'เปิดอยู่' : 'ปิดแล้ว'}</span>
          {shop.hours ? ` · รับออเดอร์ ${shop.hours.open}–${shop.hours.close}` : ''}
          {shop.status === 'busy' ? ' · ร้านยุ่ง (+15 นาที)' : ''}
        </div>
        <div className="meta">
          {shop.zones.map((z) => ZONE_LABELS[z]).join(' / ')}
          {shop.ownerVerified && <> · <span className="ok">✓ ลูกบ้าน {shop.ownerVerified === 'phone' ? 'ยืนยันเบอร์แล้ว' : 'ยืนยันอีเมลแล้ว'}</span></>}
        </div>
      </div>
      {r && (
        <div className="rb">
          <div className="rhead" style={{ marginBottom: 0 }}>
            <div>
              <div className="rb1">🛵 {r.name}</div>
              <div className="rb2">
                ส่ง{dayLabel(r.deliverAt)} <b>{formatThaiTime(r.deliverAt)}</b> · ปิดรับ {formatThaiTime(r.cutAt)}
              </div>
            </div>
            <CountdownPill to={r.cutAt} />
          </div>
          <div className="rb3">{shop.payFirst ? 'ร้านนี้เก็บเงินก่อน จ่ายได้ทันทีหลังสั่ง' : 'สั่งก่อนปิดรับ ร้านทำและส่งพร้อมกันตามรอบ จ่ายเงินหลังได้ของ'}</div>
        </div>
      )}

      <div className="sbar g">
        <div className="sbar-search-row">
          {showStickyBack && <button className="ib shop-search-back" aria-label="กลับ" onClick={() => (history.length > 1 ? nav(-1) : nav('/food'))}>
            <IconBack />
          </button>}
          <input type="search" placeholder="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาเมนูในร้าน" />
        </div>
        {!qq && (
          <div className="ctabs" role="tablist">
            {recs.length > 0 && (
              <button className={tab === 'rec' ? 'on' : ''} onClick={() => jump('rec')}>
                แนะนำ
              </button>
            )}
            <button className={tab === 'rv' ? 'on' : ''} onClick={() => jump('rv')}>
              รีวิว
            </button>
            {sections.map(([n], i) => (
              <button key={n} className={tab === String(i) ? 'on' : ''} onClick={() => jump(String(i))}>
                {n}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="sec">
        {recs.length > 0 && !qq && (
          <>
            <h2 id="sec-rec">แนะนำ</h2>
            <div className="mg">
              {recs.map((it) => (
                <button key={it.id} className="mi" onClick={() => open(it)}>
                  <div className="im">
                    <Img src={it.photoUrl} alt={it.name} className="d" />
                    {addBtn(it)}
                  </div>
                  <div className="nm">{it.name}</div>
                  <b>{formatBaht(it.priceSatang)}</b>
                </button>
              ))}
            </div>
          </>
        )}
        {!qq && <ReviewStrip shop={shop} />}
        {shown.map(([name, items], i) => (
          <div key={name}>
            <h2 id={`sec-${i}`}>{name}</h2>
            {items.length ? (
              items.map((it) => (
                <button key={it.id} className={`mr ${out(it) ? 'off' : ''}`} onClick={() => open(it)}>
                  <Img src={it.photoUrl} alt={it.name} className="d" />
                  <div className="tx">
                    <div>
                      {it.name} {it.recommended && <span className="rec">แนะนำ</span>}
                    </div>
                    <b>{formatBaht(it.priceSatang)}</b>
                    {it.soldOut !== 'no' && <span className="pill cancel">หมดแล้ว</span>}
                    {it.soldOut === 'no' && it.remaining != null && (it.remaining ? <span className="left">เหลือ {it.remaining}</span> : <span className="pill cancel"> เต็มแล้ว</span>)}
                    {it.description && <div className="meta">{it.description}</div>}
                  </div>
                  {!out(it) && addBtn(it)}
                </button>
              ))
            ) : (
              <p className="meta">ไม่พบเมนู</p>
            )}
          </div>
        ))}
      </div>
      <div style={{ height: 70 }} />

      {mineCount > 0 && !own && (
        <div className="cartbar">
          <Link className="btn y" to={`/cart/${shop.id}`} style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>
              ตะกร้า · {mineCount} รายการ
            </span>
            <span>{formatBaht(mineTotal)}</span>
          </Link>
        </div>
      )}

      {picked && !own && (
        <ItemSheet
          shopId={shop.id}
          item={picked}
          onClose={() => setPicked(null)}
          onAdd={(line) => {
            cart.add({ shopId: shop.id, shopName: shop.name, roundId: shop.openRound?.id ?? null, roundName: shop.openRound?.name ?? null }, line);
            setPicked(null);
            toast(`เพิ่ม ${picked.name} ลงตะกร้าแล้ว`);
          }}
        />
      )}
    </>
  );
}

function ShopDetailSkeleton() {
  return (
    <div className="shop-detail-skeleton" role="status" aria-label="กำลังโหลดข้อมูลร้านและรูปเมนู">
      <div className="shop-detail-skeleton-hero" />
      <div className="shop-detail-skeleton-info">
        <div className="shop-detail-skeleton-pill" />
        <div className="shop-detail-skeleton-line title" />
        <div className="shop-detail-skeleton-line medium" />
        <div className="shop-detail-skeleton-line short" />
      </div>
      <div className="shop-detail-skeleton-round" />
      <div className="shop-detail-skeleton-search" />
      <div className="shop-detail-skeleton-tabs"><i /><i /><i /></div>
      <div className="shop-detail-skeleton-grid">
        {[0, 1, 2, 3].map((i) => <div key={i}><div className="shop-detail-skeleton-dish" /><div className="shop-detail-skeleton-line medium" /><div className="shop-detail-skeleton-line short" /></div>)}
      </div>
      <div className="shop-detail-skeleton-list">
        {[0, 1, 2].map((i) => <div key={i}><i /><span><b /><b /></span></div>)}
      </div>
    </div>
  );
}

/** Rating summary and review cards in a swipe row (prototype `revStrip`). */
/** The shop's own intro; long text folds to three lines with a toggle. */
function ShopBio({ text }: { text: string }) {
  const [more, setMore] = useState(false);
  const long = text.length > 110 || text.split('\n').length > 3;
  return (
    <div className="sbio">
      <p className={more || !long ? '' : 'clamp'}>{text}</p>
      {long && (
        <button type="button" className="sbio-more" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? 'ย่อ' : 'อ่านต่อ'}
        </button>
      )}
    </div>
  );
}

function ReviewStrip({ shop }: { shop: ShopDetailDto }) {
  if (!shop.rating) return null;
  return (
    <div className="rvsec">
      <div className="rvhead">
        <span>
          <span className="stars">★</span> <b>{shop.rating.avg}</b> <span className="meta">({shop.rating.count} รีวิว)</span>
        </span>
        <Link className="rvall" to={`/shop/${shop.id}/reviews`}>ดูรีวิวทั้งหมด</Link>
        <Link className="rvgo" to={`/shop/${shop.id}/reviews`} aria-label="ดูรีวิวทั้งหมด">›</Link>
      </div>
      {shop.reviews.length > 0 && <div className="rvrow">
        {shop.reviews.slice(0, 8).map((rv, i) => (
          <div key={i} className="rvcard">
            <div>
              <span className="stars">{'★'.repeat(rv.rating)}</span>
              <span className="rvst">{'★'.repeat(5 - rv.rating)}</span>
            </div>
            <div className="rvt">{rv.text || 'ให้คะแนนโดยไม่เขียนรีวิว'}</div>
            <div className="meta" style={{ fontSize: 12 }}>
              {rv.reviewer} · ซื้อแล้ว
            </div>
          </div>
        ))}
      </div>}
    </div>
  );
}

type Line = { itemId: string; name: string; photoUrl: string; qty: number; optionIds: string[]; optionLabels: string[]; unitSatang: number; note: string };

/** Dish sheet with option groups (prototype `sheet`). */
const IconWarn = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
    <path d="M12 2.5 1.5 21h21L12 2.5Zm-1 7h2v6h-2v-6Zm0 8h2v2h-2v-2Z" />
  </svg>
);

function ItemSheet({ shopId, item, onAdd, onClose }: { shopId: string; item: MenuItemDto; onAdd: (l: Line) => void; onClose: () => void }) {
  const [sel, setSel] = useState<Record<string, string[]>>({});
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const chosen = item.optionGroups.flatMap((g) => g.options.filter((o) => sel[g.id]?.includes(o.id)));
  const unit = item.priceSatang + chosen.reduce((s, o) => s + o.extraSatang, 0);
  const missing = item.optionGroups.filter((g) => g.required && !sel[g.id]?.length);
  // Set when the buyer taps "add" with a required choice still empty: the missing groups turn red.
  const [tried, setTried] = useState(false);
  const max = item.remaining ?? 50;
  const [viewing, setViewing] = useState(false);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []);

  return (
    <div className="shade item-shade">
      <div className="sheet item-sheet" role="dialog" aria-modal="true" aria-label={item.name}>
        {item.photoUrl ? (
          <button type="button" className="hero-btn" onClick={() => setViewing(true)} aria-label={`ดูรูป ${item.name} เต็มจอ`}>
            <Img src={item.photoUrl} alt={item.name} className="hero" />
          </button>
        ) : <Img src={null} alt={item.name} className="hero" />}
        {viewing && item.photoUrl && <PhotoViewer urls={[apiUrl(item.photoUrl)]} start={0} onClose={() => setViewing(false)} />}
        <button className="ib x" aria-label="ปิด" onClick={onClose}>
          <IconX />
        </button>
        <ShareButton className="ib x item-share" title={item.name} path={`/shop/${shopId}?item=${item.id}`} />
        <div className="item-head">
          <div className="kv">
            <h2 style={{ margin: 0, fontSize: 21 }}>{item.name}</h2>
            <b style={{ fontSize: 21 }}>{item.priceSatang / 100}</b>
          </div>
          {item.optionGroups.some((g) => g.options.some((o) => o.extraSatang > 0)) && <p className="meta item-from">ราคาเริ่มต้น</p>}
          {item.description && <p className="meta" style={{ margin: '6px 0 0' }}>{item.description}</p>}
        </div>
        <div className="pad">
          {item.optionGroups.map((g) => {
            const done = !!sel[g.id]?.length;
            const warn = tried && g.required && !done;
            return (
              <div key={g.id} id={`og-${g.id}`}>
                <div className="kv" style={{ marginTop: 14, alignItems: 'center' }}>
                  <b>{g.name}</b>
                  {g.required ? (
                    <span className={warn ? 'reqp warn' : done ? 'reqp done' : 'reqp'} role={warn ? 'alert' : undefined}>
                      {warn && <IconWarn />}
                      {done && '✓ '}
                      {g.multi ? 'เลือกอย่างน้อย 1' : 'เลือก 1'}
                    </span>
                  ) : (
                    <span className="meta">ไม่จำเป็นต้องระบุ{g.multi ? '' : ', สูงสุด 1'}</span>
                  )}
                </div>
                {g.options.map((o) => {
                  const on = sel[g.id]?.includes(o.id) ?? false;
                  return (
                    <label key={o.id} className="opt">
                      <input
                        type={g.multi ? 'checkbox' : 'radio'}
                        name={g.id}
                        checked={on}
                        onClick={() => {
                          // An optional single choice can be tapped again to clear it.
                          if (!g.multi && !g.required && on) setSel((s) => ({ ...s, [g.id]: [] }));
                        }}
                        onChange={() =>
                          setSel((s) => ({
                            ...s,
                            [g.id]: g.multi ? (on ? (s[g.id] ?? []).filter((x) => x !== o.id) : [...(s[g.id] ?? []), o.id]) : [o.id],
                          }))
                        }
                      />
                      <span>{o.name}</span>
                      <span className="meta" style={{ flex: 'none' }}>
                        {o.extraSatang ? `+${o.extraSatang / 100}` : 'ฟรี'}
                      </span>
                    </label>
                  );
                })}
              </div>
            );
          })}
          <label htmlFor="inote">โน้ตถึงร้าน</label>
          <input id="inote" maxLength={120} placeholder="เช่น ไม่ใส่ผักชี" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="sfoot">
          <div className="qty">
            <button type="button" onClick={() => setQty((v) => Math.max(1, v - 1))} aria-label="ลด">
              −
            </button>
            <b aria-live="polite">{qty}</b>
            <button type="button" onClick={() => setQty((v) => Math.min(max, v + 1))} aria-label="เพิ่ม">
              +
            </button>
          </div>
          <button
            className="btn y"
            style={{ flex: 1 }}
            aria-disabled={missing.length > 0}
            onClick={() => {
              if (missing.length > 0) {
                // Stay tappable so the buyer learns what is missing instead of a button that does nothing.
                setTried(true);
                document.getElementById(`og-${missing[0]!.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                return;
              }
              onAdd({ itemId: item.id, name: item.name, photoUrl: item.photoUrl, qty, optionIds: chosen.map((o) => o.id), optionLabels: chosen.map((o) => o.name), unitSatang: unit, note: note.trim() });
            }}
          >
            เพิ่มลงตะกร้า · {formatBaht(unit * qty)}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Short share link /s/<shop>[/<item>]: looks up the shop by the start of its id, then opens it. */
export function ShortLinkPage() {
  const { code, item } = useParams();
  const nav = useNavigate();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    api<{ id: string }>(`/shops/by-code/${encodeURIComponent(code ?? '')}`)
      .then(({ id }) => { if (active) nav(`/shop/${id}${item ? `?item=${encodeURIComponent(item)}` : ''}`, { replace: true }); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'ไม่พบร้านนี้'); });
    return () => { active = false; };
  }, [code, item, nav]);
  return error ? <ErrorBox message={error} /> : <ShopDetailSkeleton />;
}
