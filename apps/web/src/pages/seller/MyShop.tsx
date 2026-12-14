import { formatBaht, formatThaiTime, type MyShopDto, type OrderDto, type Paged, type SalesSummaryDto } from '@sunnymart/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CountdownPill, dayLabel } from '../../components/cards';
import { IconBack, IconEye, IconSun } from '../../components/icons';
import { ErrorBox, Img, Loading, Segmented, Sheet, StatusPill, copyText } from '../../components/ui';
import { api } from '../../lib/api';
import { toast, useAction, useApi, useNow } from '../../lib/hooks';
import { ShopForm } from './ShopForm';

type Tab = 'new' | 'cooking' | 'awaiting_pay' | 'done';

export function MyShopPage() {
  const shop = useApi<MyShopDto>('/my/shop', { pollMs: 30_000 });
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
  const [lockMsg, setLockMsg] = useState(false);
  const sales = useApi<SalesSummaryDto>('/my/sales?range=today&pageSize=1', { pollMs: 30_000 });

  const setStatus = (status: 'open' | 'busy' | 'paused' | 'schedule') =>
    run(async () => setShop(await api<MyShopDto>('/my/shop/status', { body: { status } })), status === 'schedule' ? 'ใช้เวลาเปิด–ปิดร้านแล้ว' : status === 'open' ? 'เปิดรับออเดอร์แล้ว' : status === 'busy' ? 'ตั้งเป็นยุ่ง 15 นาที' : 'พักร้านแล้ว')
      .then(() => setStmenu(false))
      .catch(() => undefined);
  const setMode = (mode: 'now' | 'round') =>
    run(async () => setShop(await api<MyShopDto>('/my/shop/mode', { body: { mode } })), mode === 'round' ? 'เปลี่ยนเป็นร้านรอบส่งแล้ว' : 'เปลี่ยนเป็นร้านปกติแล้ว').catch(() => undefined);
  const locked = shop.mode === 'round' && shop.modeLock.locked;
  const st = shop.availabilityMode === 'schedule' && shop.status === 'paused' ? ['ปิดตามเวลาเปิดร้าน', 'closed'] as const : STATUS[shop.status];
  const t = sales.data?.totals;
  const offCount = shop.menu.filter((m) => m.soldOut !== 'no').length;

  return (
    <>
      <div className="top">
        <HubHead shop={shop} />
        <div className="hmode" role="tablist" aria-label="รูปแบบร้าน">
          <button role="tab" aria-selected={shop.mode === 'now'} className={`${shop.mode === 'now' ? 'on' : ''} ${locked ? 'lk' : ''}`} disabled={busy} onClick={() => (locked ? setLockMsg(!lockMsg) : shop.mode !== 'now' && setMode('now'))}>
            {locked ? '🔒' : '⚡'} เปิดร้านปกติ
          </button>
          <button role="tab" aria-selected={shop.mode === 'round'} className={shop.mode === 'round' ? 'on' : ''} disabled={busy} onClick={() => shop.mode !== 'round' && setMode('round')}>
            🛵 รอบส่ง (พรีออเดอร์)
          </button>
        </div>
        {locked && lockMsg ? (
          <div className="lockbox" role="alert">
            <b>🔒 ยังเปลี่ยนเป็นร้านปกติไม่ได้</b>
            <div style={{ marginTop: 4 }}>รอบส่งนี้ยังค้าง {shop.modeLock.pendingOrders} ออเดอร์ (ยังไม่ได้ส่งหรือยังไม่ได้เก็บเงิน) ต้องจบรอบก่อน ระบบล็อกไว้เพื่อไม่ให้ออเดอร์ที่ลูกค้าจองไว้หายไป</div>
            <div className="row2">
              <button className="p" onClick={() => setLockMsg(false)}>
                เข้าใจแล้ว
              </button>
            </div>
          </div>
        ) : (
          <div className="hmhint">
            {shop.mode === 'now' ? shop.availabilityMode === 'schedule' ? 'เปิด–ปิดรับออเดอร์ตามเวลาในตั้งค่าร้าน คุณกดรับทีละออเดอร์ ทำแล้ววางของ' : 'รับออเดอร์ตามสถานะที่เลือก เปิดรับนอกเวลาได้ คุณกดรับทีละออเดอร์ ทำแล้ววางของ' : 'ลูกค้าจองล่วงหน้าจนถึงเวลาปิดรับ แล้วคุณทำและส่งพร้อมกันทีเดียว'}
            {locked && (
              <>
                {' · '}
                <b>ปุ่มร้านปกติล็อกอยู่จนกว่าจะจบรอบ</b>
              </>
            )}
          </div>
        )}
        {shop.mode === 'now' && (
          <>
            <button className="stbar" onClick={() => setStmenu(!stmenu)}>
              <span className={`dot ${st[1]}`} />
              <span style={{ flex: 1, textAlign: 'left' }}>{st[0]}</span>
              <span>เปลี่ยน ▾</span>
            </button>
            {stmenu && (
              <div className="stpick">
                {(
                  [
                    ['schedule', 'ตามเวลาเปิด–ปิดร้าน'],
                    ['open', 'เปิดรับออเดอร์ (เปิดนอกเวลาได้)'],
                    ['busy', 'ยุ่ง: บอกลูกค้าว่าได้ของช้าลง 15 นาที'],
                    ['paused', 'พักร้าน: ซ่อนปุ่มสั่งชั่วคราว'],
                  ] as const
                ).map(([k, n]) => (
                  <button key={k} className={(k === 'schedule' ? shop.availabilityMode === 'schedule' : shop.availabilityMode === 'manual' && shop.status === k) ? 'on' : ''} disabled={busy} onClick={() => setStatus(k)}>
                    {n}
                  </button>
                ))}
              </div>
            )}
            {shop.status === 'busy' && shop.busyUntil && <div className="hmhint">ยุ่งถึง {formatThaiTime(shop.busyUntil)} แล้วกลับเป็นเปิดรับเอง</div>}
            {shop.availabilityMode === 'schedule' && shop.status === 'paused' && <div className="hmhint">ปิดตามเวลาเปิดร้าน ลูกค้าจะสั่งได้อีกครั้งเมื่อถึงเวลาเปิด</div>}
          </>
        )}
      </div>

      {shop.mode === 'now' && <NewOrderAlert />}

      <div className="qrow">
        <Link to="/seller/menu">
          <i>📋</i>เมนู/สต๊อก<small>{offCount ? `${offCount} รายการหมด` : 'มีของครบ'}</small>
        </Link>
        <Link to="/seller/sales">
          <i>📊</i>สรุปยอด<small>วันนี้ {formatBaht(t?.paidSatang ?? 0)}</small>
        </Link>
        <Link to="/seller/reviews">
          <i>⭐</i>รีวิวร้าน<small>{shop.rating ? `★ ${shop.rating.avg.toFixed(1)}` : 'ยังไม่มี'}</small>
        </Link>
        <button onClick={() => setInvite(true)}>
          <i>📣</i>ประกาศรอบ<small>ใน OpenChat</small>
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

      {shop.mode === 'now' ? (
        <>
          <div className="pad" style={{ paddingBottom: 0 }}>
            <div className="two" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
              <Link className="kpi" to="/seller/sales">
                <span>ยอดขายวันนี้</span>
                <b>{formatBaht(t?.paidSatang ?? 0)}</b>
              </Link>
              <Link className="kpi" to="/seller/sales">
                <span>ออเดอร์</span>
                <b>{t?.orders ?? 0}</b>
              </Link>
              <Link className="kpi" to="/seller/sales">
                <span>ค้างรับเงิน</span>
                <b style={{ color: 'var(--acc)' }}>{formatBaht(t?.outstandingSatang ?? 0)}</b>
              </Link>
            </div>
          </div>
          <NowOrders />
        </>
      ) : (
        <RoundHome shop={shop} />
      )}

      <Sheet open={invite} onClose={() => setInvite(false)} title={shop.mode === 'round' ? 'ประกาศรอบส่งใน OpenChat' : 'ชวนลูกค้าจาก OpenChat'}>
        <InviteText shop={shop} />
      </Sheet>
    </>
  );
}

/** Yellow alert for new orders; the seller accepts from the list below, no countdown (ตลาดลูกบ้าน rule). */
function NewOrderAlert() {
  const list = useApi<Paged<OrderDto>>('/orders?scope=seller&kind=food&tab=new&pageSize=20', { pollMs: 10_000 });
  const nw = list.data?.items ?? [];
  if (!nw.length) return null;
  const o = nw[0]!;
  return (
    <Link className="alert" to={`/order/${o.id}`}>
      <span style={{ fontSize: 22 }}>🔔</span>
      <span>
        <b>ออเดอร์ใหม่ {nw.length} รายการ</b>
        <div className="meta">
          #{o.number} · {o.buyer.nickname} · {formatBaht(o.totalSatang)}
        </div>
        <div className="meta">กด “รับออเดอร์” ในรายการด้านล่างได้เลย</div>
      </span>
    </Link>
  );
}

/** Shop header: small photo, name, kinds, customer view and settings (prototype `hubHead`). */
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
      <Link className="hb" to={`/shop/${shop.id}`}>
        <IconEye />
        มุมมองลูกค้า
      </Link>
      <Link className="hb i" to="/seller/settings" aria-label="ตั้งค่าร้าน">
        <IconSun />
      </Link>
    </div>
  );
}

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'เมื่อกี้' : m < 60 ? `${m} นาทีที่แล้ว` : m < 1440 ? `${Math.floor(m / 60)} ชม. ที่แล้ว` : `${Math.floor(m / 1440)} วันที่แล้ว`;
};

function NowOrders() {
  const [tab, setTab] = useState<Tab>('new');
  const [flash, setFlash] = useState(0);
  const counts = useApi<Record<string, number>>('/orders/seller-counts', { pollMs: 10_000 });
  const list = useApi<Paged<OrderDto>>(`/orders?scope=seller&kind=food&tab=${tab}&pageSize=50`, { pollMs: 10_000 });
  return (
    <>
      <Segmented
        four
        flash={flash ? 'cooking' : undefined}
        flashKey={flash}
        label="ออเดอร์"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'new', label: 'ใหม่', badge: counts.data?.new },
          { value: 'cooking', label: 'กำลังทำ', badge: counts.data?.cooking },
          { value: 'awaiting_pay', label: 'รอเงิน', badge: counts.data?.awaiting_pay },
          { value: 'done', label: 'เสร็จแล้ว' },
        ]}
      />
      <div className="sec">
        {!list.data && <Loading />}
        {list.data?.items.length === 0 && <div className="empty">{tab === 'new' ? 'ยังไม่มีออเดอร์ใหม่ (หน้านี้อัปเดตเองทุก 10 วินาที)' : 'ไม่มีออเดอร์ในช่องนี้'}</div>}
        {list.data?.items.map((o) => (
          <SellerOrderCard
            key={o.id}
            order={o}
            onChange={() => {
              void list.reload();
              void counts.reload();
              if (tab === 'new') setTab('cooking');
              setFlash(Date.now());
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
  const accept = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void run(async () => onChange?.(await api<OrderDto>(`/orders/${o.id}/accept`, { body: { prepMinutes: 20 } })), 'รับแล้ว ย้ายไปช่อง “กำลังทำ”').catch(() => undefined);
  };
  const quick =
    o.status === 'pending' ? (
      <span className="qas">
        <span
          className="qa g"
          role="button"
          onClick={(e) => {
            e.preventDefault();
            nav(`/order/${o.id}`);
          }}
        >
          ปฏิเสธ
        </span>
        <span className="qa" role="button" aria-disabled={busy} onClick={accept}>
          รับออเดอร์
        </span>
      </span>
    ) : o.status === 'accepted' ? (
      <span className="qa">แจ้งวางของ</span>
    ) : o.payment?.status === 'slip_uploaded' ? (
      <span className="qa">ตรวจสลิป</span>
    ) : null;
  const due = o.status === 'accepted' && o.readyBy ? new Date(o.readyBy).getTime() - now : null;
  return (
    <Link className="hc" to={`/order/${o.id}`} style={{ display: 'block' }}>
      <div className="kv" style={{ padding: 0 }}>
        <b>
          #{o.number} · {o.buyer.nickname}
        </b>
        <span className="meta">{ago(o.placedAt)}</span>
      </div>
      <div className="meta">{o.items.map((i) => `${i.name} × ${i.qty}${i.options.length ? ` (${i.options.map((x) => x.name).join(', ')})` : ''}`).join(', ')}</div>
      {o.note && <div className="meta">📝 {o.note}</div>}
      {due !== null && <div className={`due ${due < 0 ? 'late' : ''}`}>{due < 0 ? `เลยเวลา ${Math.ceil(-due / 60000)} นาที` : `วางของภายใน ${Math.ceil(due / 60000)} นาที`}</div>}
      <div className="kv" style={{ padding: '6px 0 0', alignItems: 'center' }}>
        <span>
          <b>{formatBaht(o.totalSatang)}</b> · <StatusPill order={o} />
        </span>
        {quick}
      </div>
    </Link>
  );
}

const ROUND_ST: Record<string, string> = { open: 'เปิดรับ', closed: 'ปิดรับแล้ว · ทำอาหาร', delivering: 'กำลังส่งของ', collecting: 'เก็บเงิน', draft: 'ร่าง', done: 'จบแล้ว' };

/** Round-mode hub: the current round and what to do next (prototype `vHubRound`). */
function RoundHome({ shop }: { shop: MyShopDto }) {
  const r = shop.rounds[0];
  const k = !r ? 0 : r.status === 'open' ? 1 : r.status === 'closed' ? 2 : r.status === 'delivering' ? 3 : 4;
  const todo = !r
    ? { h: 'ตั้งรอบส่งแรก', d: 'เลือกเวลาปิดรับ เวลาส่ง และเมนูของรอบ แล้วประกาศใน OpenChat', cta: 'ตั้งรอบส่ง', to: '/seller/rounds/new' }
    : r.status === 'open'
      ? { h: `เปิดรับอยู่ · ปิดรับ ${formatThaiTime(r.cutAt)}`, d: `มีคนสั่งแล้ว ${r.items.reduce((n, i) => n + i.ordered, 0)} ที่ ประกาศใน OpenChat เพื่อให้คนสั่งเพิ่ม`, cta: 'ดูรอบ / ประกาศ', to: `/seller/rounds/${r.id}` }
      : r.status === 'closed'
        ? { h: 'ปิดรับแล้ว เริ่มทำอาหาร', d: 'ดูใบสรุปว่าต้องทำอะไรเท่าไร แยกตามโซน', cta: 'ดูใบสรุปรอบ', to: `/seller/rounds/${r.id}` }
        : { h: 'ส่งของและเก็บเงิน', d: 'วางของทีละออเดอร์ ถ่ายรูป + เลขช่อง แล้วแจ้งจ่ายทีเดียว', cta: 'ไปหน้าส่งของ / เก็บเงิน', to: `/seller/rounds/${r.id}` };
  return (
    <div className="sec">
      <div className="steps3">
        {['ตั้งรอบ', 'เปิดรับ', 'ทำอาหาร', 'ส่งของ', 'เก็บเงิน'].map((s, i) => (
          <span key={s} className={i < k ? 'on' : i === k ? 'cur' : ''}>
            {s}
          </span>
        ))}
      </div>
      <div className="guide">
        <div className="gt">{todo.h}</div>
        <div className="gd">{todo.d}</div>
        <Link className="btn y" to={todo.to}>
          {todo.cta}
        </Link>
      </div>
      {shop.rounds.length > 0 && (
        <>
          <h2>รอบที่ยังไม่จบ</h2>
          {shop.rounds.map((x) => (
            <Link key={x.id} className="rcard" to={`/seller/rounds/${x.id}`}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{x.name}</b>
                <div className="meta">
                  ส่ง{dayLabel(x.deliverAt)} <b style={{ color: '#1f4fd1' }}>{formatThaiTime(x.deliverAt)}</b> · ปิดรับ {formatThaiTime(x.cutAt)}
                </div>
                <span className="rtag2">{ROUND_ST[x.status]}</span>
              </div>
              {x.status === 'open' && <CountdownPill to={x.cutAt} />}
            </Link>
          ))}
          <Link to="/seller/rounds/new" className="btn g">
            + ตั้งรอบถัดไป
          </Link>
        </>
      )}
    </div>
  );
}

function InviteText({ shop }: { shop: MyShopDto }) {
  const link = `${location.origin}${location.pathname}#/shop/${shop.id}`;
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
      <button className="btn y" onClick={async () => toast((await copyText(text)) ? 'คัดลอกแล้ว ไปวางใน OpenChat ได้เลย' : 'คัดลอกไม่สำเร็จ กดค้างที่ข้อความเพื่อคัดลอก')}>
        คัดลอกข้อความ
      </button>
    </div>
  );
}

