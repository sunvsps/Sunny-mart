import { formatBaht, formatThaiTime, type MyShopDto, type OrderDto, type Paged, type SalesSummaryDto } from '@sunnymart/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { dayLabel } from '../../components/cards';
import { IconBack, IconEye, IconGear } from '../../components/icons';
import { ErrorBox, Img, Loading, Segmented, Sheet, StatusPill, copyText } from '../../components/ui';
import { Ic } from '../../ix/icons';
import { api } from '../../lib/api';
import { toast, useAction, useApi, useNow } from '../../lib/hooks';
import { ShopForm } from './ShopForm';
import { shareUrl } from '../../components/ShareButton';

type Tab = 'new' | 'cooking' | 'awaiting_pay' | 'done';

export function MyShopPage() {
  const shop = useApi<MyShopDto>('/my/shop', { pollMs: 30_000, quiet: true });
  if (shop.error && !shop.data)
    return shop.error.includes('ยังไม่ได้เปิดร้าน') ? (
      <>
        <div className="bar">
          <Link className="ib" to="/food" aria-label="กลับ">
            <IconBack />
          </Link>
          <h2>เปิดร้านอาหาร</h2>
        </div>
        <ShopForm onSaved={(s) => shop.setData(s)} />
      </>
    ) : (
      <ErrorBox message={shop.error} onRetry={shop.reload} />
    );
  if (!shop.data) return <Loading />;
  return <Dashboard shop={shop.data} setShop={shop.setData} />;
}

const STATUS = {
  open: ['เปิดรับออเดอร์', 'open'],
  busy: ['ยุ่ง เพิ่มเวลาเตรียม 15 นาที', 'busy'],
  paused: ['พักร้าน ไม่รับออเดอร์', 'closed'],
} as const;

function Dashboard({ shop, setShop }: { shop: MyShopDto; setShop: (s: MyShopDto) => void }) {
  const { busy, run } = useAction();
  const [invite, setInvite] = useState(false);
  const [stmenu, setStmenu] = useState(false);
  const sales = useApi<SalesSummaryDto>('/my/sales?range=today&kind=food&pageSize=1', { pollMs: 30_000 });

  const setStatus = (status: 'open' | 'busy' | 'paused' | 'schedule') =>
    run(async () => setShop(await api<MyShopDto>('/my/shop/status', { body: { status } })), status === 'schedule' ? 'ใช้เวลาเปิด–ปิดร้านแล้ว' : status === 'open' ? 'เปิดรับออเดอร์แล้ว' : status === 'busy' ? 'ตั้งเป็นยุ่ง 15 นาที' : 'พักร้านแล้ว')
      .then(() => setStmenu(false))
      .catch(() => undefined);
  const setMode = (mode: 'now' | 'round') =>
    run(async () => setShop(await api<MyShopDto>('/my/shop/mode', { body: { mode } })), mode === 'round' ? 'เปลี่ยนเป็นร้านรอบส่งแล้ว' : 'เปลี่ยนเป็นร้านปกติแล้ว').catch(() => undefined);
  const locked = shop.mode === 'round' && shop.modeLock.locked;
  const st = shop.mode === 'round' ? (['รอบส่ง (พรีออเดอร์)', 'open'] as const) : shop.availabilityMode === 'schedule' && shop.status === 'paused' ? (['ปิดตามเวลาเปิดร้าน', 'closed'] as const) : STATUS[shop.status];
  const t = sales.data?.totals;
  const offCount = shop.menu.filter((m) => m.soldOut !== 'no').length;

  return (
    <>
      <div className="top hub-top">
        <HubHead shop={shop} />
        {shop.suspended && (
          <p className="note" role="alert" style={{ background: '#fdecea', color: '#8a1c12', borderRadius: 10, padding: '10px 12px', margin: '8px 0' }}>
            ร้านถูกแอดมินระงับชั่วคราว ลูกบ้านจะไม่เห็นร้านจนกว่าแอดมินจะปลดระงับ{shop.suspended.reason ? ` · เหตุผล: ${shop.suspended.reason}` : ''}
          </p>
        )}
        {/* One status button: tap to change open / busy / paused and the shop mode in a sheet. */}
        <button className="stbar" onClick={() => setStmenu(true)}>
          <span className={`dot ${st[1]}`} />
          <span style={{ flex: 1, textAlign: 'left' }}>
            {st[0]}
            {shop.mode === 'now' && shop.status === 'busy' && shop.busyUntil && <small className="stsub">ถึง {formatThaiTime(shop.busyUntil)}</small>}
          </span>
          <span className="stchg">เปลี่ยน ▾</span>
        </button>
      </div>

      <Link className="hub-sum" to="/seller/sales" aria-label="สรุปยอดวันนี้">
        <span>
          <small>ยอดวันนี้</small>
          <b>{formatBaht((t?.paidSatang ?? 0) + (t?.outstandingSatang ?? 0))}</b>
        </span>
        <span>
          <small>ออเดอร์</small>
          <b>{t?.orders ?? 0}</b>
        </span>
        <span>
          <small>ค้างรับเงิน</small>
          <b className={t?.outstandingSatang ? 'due' : ''}>{formatBaht(t?.outstandingSatang ?? 0)}</b>
        </span>
        <Ic n="chev" />
      </Link>

      <div className="hub-tools">
        <Link to="/seller/menu">
          <Ic n="book" />
          เมนู
          {offCount > 0 && <em>หมด {offCount}</em>}
        </Link>
        <Link to="/seller/reviews">
          <Ic n="star" />
          {shop.rating ? `★ ${shop.rating.avg.toFixed(1)}` : 'รีวิว'}
        </Link>
        <button onClick={() => setInvite(true)}>
          <Ic n="mega" />
          {shop.mode === 'round' ? 'ประกาศรอบ' : 'ชวนลูกค้า'}
        </button>
      </div>

      {shop.menu.length === 0 && (
        <div className="alert" style={{ cursor: 'default' }}>
          <span style={{ fontSize: 22 }}>🍳</span>
          <span>
            <b>ยังไม่มีเมนู</b>
            <div className="meta">ลูกค้ายังไม่เห็นร้าน เพิ่มเมนูแรกก่อนนะ</div>
          </span>
          <Link className="qa" style={{ marginLeft: 'auto' }} to="/seller/menu/new">
            เพิ่มเมนู
          </Link>
        </div>
      )}

      {shop.mode === 'now' ? <NowOrders /> : <RoundHome shop={shop} />}

      <Sheet open={stmenu} onClose={() => setStmenu(false)} title="สถานะร้าน">
        <div className="hmode sheet-mode" role="tablist" aria-label="รูปแบบร้าน">
          <button role="tab" aria-selected={shop.mode === 'now'} className={`${shop.mode === 'now' ? 'on' : ''} ${locked ? 'lk' : ''}`} disabled={busy || locked} onClick={() => shop.mode !== 'now' && setMode('now')}>
            {locked ? '🔒' : '⚡'} ร้านปกติ
          </button>
          <button role="tab" aria-selected={shop.mode === 'round'} className={shop.mode === 'round' ? 'on' : ''} disabled={busy} onClick={() => shop.mode !== 'round' && setMode('round')}>
            🛵 รอบส่ง
          </button>
        </div>
        {locked && <p className="meta">รอบส่งนี้ยังค้าง {shop.modeLock.pendingOrders} ออเดอร์ ต้องจบรอบก่อนถึงเปลี่ยนเป็นร้านปกติได้</p>}
        {shop.mode === 'now' ? (
          <div className="stpick sheet-pick">
            {(
              [
                ['schedule', 'ตามเวลาเปิด–ปิดร้าน'],
                ['open', 'เปิดรับออเดอร์'],
                ['busy', 'ยุ่ง (ลูกค้าได้ของช้าลง 15 นาที)'],
                ['paused', 'พักร้าน'],
              ] as const
            ).map(([k, n]) => (
              <button key={k} className={(k === 'schedule' ? shop.availabilityMode === 'schedule' : shop.availabilityMode === 'manual' && shop.status === k) ? 'on' : ''} disabled={busy} onClick={() => setStatus(k)}>
                {n}
              </button>
            ))}
          </div>
        ) : (
          <p className="meta">ลูกค้าจองสั่งล่วงหน้า แล้วร้านส่งตามรอบที่ตั้งไว้</p>
        )}
      </Sheet>

      <Sheet open={invite} onClose={() => setInvite(false)} title={shop.mode === 'round' ? 'ประกาศรอบส่งใน OpenChat' : 'ชวนลูกค้าจาก OpenChat'}>
        <InviteText shop={shop} />
      </Sheet>
    </>
  );
}

/** Shop header: small photo, name, and icon buttons for customer view and settings. */
function HubHead({ shop }: { shop: MyShopDto }) {
  return (
    <div className="hh">
      <span className="logoimg">
        <Img src={shop.photoUrl ?? shop.menu[0]?.photoUrl ?? null} alt="" />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="hn">{shop.name}</div>
        <div className="hk">{shop.category}</div>
      </div>
      <Link className="hb i" to={`/shop/${shop.id}`} aria-label="มุมมองลูกค้า">
        <IconEye />
      </Link>
      <Link className="hb i" to="/seller/settings" aria-label="ตั้งค่าร้าน">
        <IconGear />
      </Link>
    </div>
  );
}

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'เมื่อกี้' : m < 60 ? `${m} นาทีที่แล้ว` : m < 1440 ? `${Math.floor(m / 60)} ชม. ที่แล้ว` : `${Math.floor(m / 1440)} วันที่แล้ว`;
};

function NowOrders({ roundId }: { roundId?: string | null }) {
  const isRound = roundId !== undefined;
  const [tab, setTab] = useState<Tab>(isRound ? 'cooking' : 'new');
  const counts = useApi<Record<string, number>>(isRound ? null : '/orders/seller-counts?kind=food', { pollMs: 10_000 });
  const list = useApi<Paged<OrderDto>>(roundId === null ? null : `/orders?scope=seller&kind=food&tab=${tab}&pageSize=50${roundId ? `&roundId=${roundId}` : ''}`, { pollMs: 10_000, quiet: true });
  const tabs = isRound
    ? [
        { value: 'cooking' as const, label: 'เตรียมส่ง' },
        { value: 'awaiting_pay' as const, label: 'รอเงิน' },
        { value: 'done' as const, label: 'เสร็จแล้ว' },
      ]
    : [
        { value: 'new' as const, label: 'ใหม่', badge: counts.data?.new },
        { value: 'cooking' as const, label: 'กำลังทำ', badge: counts.data?.cooking },
        { value: 'awaiting_pay' as const, label: 'รอเงิน', badge: counts.data?.awaiting_pay },
        { value: 'done' as const, label: 'เสร็จแล้ว' },
      ];
  return (
    <>
      <Segmented
        four
        label="ออเดอร์"
        value={tab}
        onChange={setTab}
        options={tabs}
      />
      <div className="sec">
        {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
        {roundId === null && <div className="empty">ยังไม่มีรอบส่ง กดตั้งรอบเพื่อเปิดรับจอง</div>}
        {roundId !== null && !list.data && !list.error && <Loading />}
        {list.data?.items.length === 0 && <div className="empty">{tab === 'new' ? 'ยังไม่มีออเดอร์ใหม่' : 'ไม่มีออเดอร์ในช่องนี้'}</div>}
        {list.data?.items.map((o) => (
          <SellerOrderCard
            key={o.id}
            order={o}
            onChange={() => {
              void list.reload();
              void counts.reload();
            }}
          />
        ))}
      </div>
    </>
  );
}

/** Compact order card for the seller hub (prototype `.hc`). New orders get ปฏิเสธ / รับออเดอร์ right in the card. */
export function SellerOrderCard({ order: o, onChange }: { order: OrderDto; onChange?: (o: OrderDto) => void }) {
  const now = useNow(30_000);
  const { busy, run } = useAction();
  const nav = useNavigate();
  /** One tap accepts; no prep-time question. */
  const accept = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    void run(async () => onChange?.(await api<OrderDto>(`/orders/${o.id}/accept`, { body: {} })), 'รับออเดอร์แล้ว').catch(() => undefined);
  };
  const quick =
    o.status === 'pending' ? (
      <span
        className="qa g"
        role="button"
        onClick={(e) => {
          e.preventDefault();
          nav(`/order/${o.id}?reject=1`);
        }}
      >
        ปฏิเสธ
      </span>
    ) : o.status === 'accepted' ? (
      <span className="qa">แจ้งวางของ</span>
    ) : o.payment?.status === 'slip_uploaded' ? (
      <span className="qa">ตรวจสลิป</span>
    ) : null;
  const due = !o.round && o.status === 'accepted' && o.readyBy ? new Date(o.readyBy).getTime() - now : null;
  return (
    <Link className="hc" to={`/order/${o.id}`} style={{ display: 'block' }}>
      <div className="kv" style={{ padding: 0 }}>
        <b>
          #{o.number} · {o.buyer.nickname}
        </b>
        <span className="meta">{ago(o.placedAt)}</span>
      </div>
      {o.items.map((i, k) => (
        <div key={k}>
          <div className="meta">
            {i.name} × {i.qty}
            {i.options.length ? ` (${i.options.map((x) => x.name).join(', ')})` : ''}
          </div>
          {/* Per-dish notes can be allergies: show them on the card, not only on the detail page. */}
          {i.note && <div className="lnote">⚠ {i.name}: {i.note}</div>}
        </div>
      ))}
      {o.note && <div className="lnote">📝 {o.note}</div>}
      {due !== null && <div className={`due ${due < 0 ? 'late' : ''}`}>{due < 0 ? `เลยเวลา ${Math.ceil(-due / 60000)} นาที` : `วางของภายใน ${Math.ceil(due / 60000)} นาที`}</div>}
      <div className="kv" style={{ padding: '6px 0 0', alignItems: 'center' }}>
        <span>
          <b>{formatBaht(o.totalSatang)}</b> · <StatusPill order={o} />
        </span>
        {quick}
      </div>
      {o.status === 'pending' && (
        <button type="button" className="btn y hc-accept" disabled={busy} onClick={accept}>
          รับออเดอร์
        </button>
      )}
    </Link>
  );
}

const ROUND_ST: Record<string, string> = { open: 'เปิดรับ', closed: 'ปิดรับแล้ว · ทำอาหาร', delivering: 'กำลังส่งของ', collecting: 'เก็บเงิน', draft: 'ร่าง', done: 'จบแล้ว' };

/** Round orders use the same dashboard and cards as normal orders. */
function RoundHome({ shop }: { shop: MyShopDto }) {
  const [selectedId, setSelectedId] = useState('');
  const round = shop.rounds.find(r => r.id === selectedId) ?? shop.rounds[0];
  return (
    <>
      <div className="pad round-hub-controls">
        <div className="round-hub-picker">
          {round ? (
            <select aria-label="เลือกรอบส่ง" value={round.id} onChange={e => setSelectedId(e.target.value)}>
              {shop.rounds.map(r => (
                <option key={r.id} value={r.id}>{r.name} · {dayLabel(r.deliverAt)} {formatThaiTime(r.deliverAt)}</option>
              ))}
            </select>
          ) : <b>รอบส่งของร้าน</b>}
          <Link className="qa" to="/seller/rounds/new">+ ตั้งรอบ</Link>
        </div>
        {round && (
          <>
            <div className="kv">
              <span className="meta">{ROUND_ST[round.status]} · ปิดรับ {formatThaiTime(round.cutAt)}</span>
              <span className="meta">ส่ง {formatThaiTime(round.deliverAt)}</span>
            </div>
            <Link className="btn g" to={`/seller/rounds/${round.id}`}>ใบสรุปอาหาร / จัดการรอบ ›</Link>
          </>
        )}
      </div>
      <NowOrders key={round?.id ?? 'empty-round'} roundId={round?.id ?? null} />
    </>
  );
}

function InviteText({ shop }: { shop: MyShopDto }) {
  const link = shareUrl(`/shop/${shop.id}`);
  const r = shop.rounds.find((x) => x.status === 'open');
  const menuLines = (r ? shop.menu.filter((m) => r.items.some((i) => i.itemId === m.id)) : shop.menu)
    .slice(0, 12)
    .map((m) => `• ${m.name} ${m.priceSatang / 100}.-`)
    .join('\n');
  const text = r
    ? `🛵 ${shop.name} เปิด${r.name}\nสั่งได้ถึง ${formatThaiTime(r.cutAt)} · ส่ง ${formatThaiTime(r.deliverAt)}\n\n${menuLines}\n\nสั่งในแอป ตลาดลูกบ้าน วางของที่ตึก A/B จ่าย PromptPay ตอนได้ของ\n👉 ${link}`
    : `🍳 ${shop.name} เปิดรับออเดอร์แล้ว${shop.hours ? ` ${shop.hours.open}-${shop.hours.close}` : ''}\n\n${menuLines}\n\nสั่งในแอป ตลาดลูกบ้าน ไม่มีค่าส่ง วางของที่ตึก A/B\n👉 ${link}`;
  return (
    <div>
      <p className="meta" style={{ margin: '6px 0 0' }}>บอทโพสต์ในกลุ่มไม่ได้ เลยเตรียมข้อความให้ คัดลอกแล้วไปวางใน OpenChat ได้เลย ลูกค้ากดลิงก์แล้วเข้าหน้าร้านคุณทันที</p>
      <div className="sharepv">{text}</div>
      <button className="btn y" onClick={async () => (await copyText(text)) ? toast('คัดลอกแล้ว ไปวางใน OpenChat ได้เลย') : toast('คัดลอกไม่สำเร็จ กดค้างที่ข้อความเพื่อคัดลอก', 'error')}>
        คัดลอกข้อความ
      </button>
    </div>
  );
}

