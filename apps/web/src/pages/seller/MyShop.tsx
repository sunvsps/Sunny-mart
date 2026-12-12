import { formatThaiTime, type MyShopDto, type OrderDto, type Paged } from '@sunnymart/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SellerOrderActions } from '../../components/SellerOrderActions';
import { Empty, ErrorBox, Loading, Money, Segmented, Sheet, TopBar, copyText } from '../../components/ui';
import { api } from '../../lib/api';
import { toast, useAction, useApi } from '../../lib/hooks';
import { ShopForm } from './ShopForm';

type Tab = 'new' | 'cooking' | 'awaiting_pay' | 'done';

export function MyShopPage() {
  const shop = useApi<MyShopDto>('/my/shop', { pollMs: 30_000 });
  if (shop.error && !shop.data)
    return shop.error.includes('ยังไม่ได้เปิดร้าน') ? (
      <main className="page">
        <TopBar title="เปิดร้าน" back={false} />
        <section className="pad">
          <div className="banner banner-blue">ขายอาหาร ขนม หรือของใช้ให้เพื่อนบ้าน รับออเดอร์ วางของที่ตึก A/B แล้วรับเงินผ่าน PromptPay ของคุณเอง</div>
          <ShopForm onSaved={(s) => shop.setData(s)} />
        </section>
        <section className="pad">
          <Link to="/sell/new" className="btn btn-outline">
            แค่อยากขายของมือสองชิ้นเดียว
          </Link>
        </section>
      </main>
    ) : (
      <ErrorBox message={shop.error} onRetry={shop.reload} />
    );
  if (!shop.data) return <Loading />;
  return <Dashboard shop={shop.data} setShop={shop.setData} />;
}

function Dashboard({ shop, setShop }: { shop: MyShopDto; setShop: (s: MyShopDto) => void }) {
  const { busy, run } = useAction();
  const [invite, setInvite] = useState(false);
  const nav = useNavigate();

  const setStatus = (status: 'open' | 'busy' | 'paused') =>
    run(async () => setShop(await api<MyShopDto>('/my/shop/status', { body: { status } })), status === 'open' ? 'เปิดรับออเดอร์แล้ว' : status === 'busy' ? 'ตั้งเป็นยุ่ง 15 นาที' : 'พักร้านแล้ว').catch(() => undefined);
  const setMode = (mode: 'now' | 'round') =>
    run(async () => setShop(await api<MyShopDto>('/my/shop/mode', { body: { mode } })), mode === 'round' ? 'เปลี่ยนเป็นร้านรอบส่งแล้ว' : 'เปลี่ยนเป็นร้านปกติแล้ว').catch(() => undefined);

  return (
    <main className="page">
      <TopBar title={shop.name} back={false} right={<Link to="/seller/settings" className="btn-link">ตั้งค่า</Link>} />

      <section className="pad">
        <Segmented
          label="แบบร้าน"
          value={shop.mode}
          onChange={(m) => (m === 'now' && shop.modeLock.locked ? toast(`รอบส่งนี้ยังค้าง ${shop.modeLock.pendingOrders} ออเดอร์`, 'error') : setMode(m))}
          options={[
            { value: 'now', label: <>⚡ ร้านปกติ{shop.modeLock.locked && ' 🔒'}</> },
            { value: 'round', label: '🛵 ร้านรอบส่ง' },
          ]}
        />
        {shop.mode === 'round' && shop.modeLock.locked && <p className="note">เปิดร้านปกติได้หลังรอบส่งที่ค้างอยู่ {shop.modeLock.pendingOrders} ออเดอร์จบ</p>}
      </section>

      {shop.mode === 'now' && (
        <section className="pad">
          <div className="status-toggle" role="radiogroup" aria-label="สถานะร้าน">
            {(
              [
                ['open', '🟢 เปิดรับ'],
                ['busy', '🟠 ยุ่ง +15 นาที'],
                ['paused', '⏸ พักร้าน'],
              ] as const
            ).map(([s, label]) => (
              <button key={s} role="radio" aria-checked={shop.status === s} className={shop.status === s ? `on ${s}` : ''} disabled={busy} onClick={() => setStatus(s)}>
                {label}
              </button>
            ))}
          </div>
          {shop.status === 'busy' && shop.busyUntil && <p className="note">ยุ่งถึง {formatThaiTime(shop.busyUntil)} แล้วกลับเป็นเปิดรับเอง</p>}
          {!shop.orderable && shop.status !== 'paused' && <p className="note late">ตอนนี้อยู่นอกเวลาเปิดร้าน ลูกค้ายังสั่งไม่ได้</p>}
        </section>
      )}

      <section className="quick">
        <Link to="/seller/menu/new" className="quick-btn">
          <span>➕</span>เพิ่มเมนู
        </Link>
        <Link to="/seller/menu" className="quick-btn">
          <span>📋</span>เมนู/ของหมด
        </Link>
        <Link to="/seller/sales" className="quick-btn">
          <span>📊</span>สรุปยอด
        </Link>
        <button className="quick-btn" onClick={() => setInvite(true)}>
          <span>📣</span>ชวนลูกค้า
        </button>
      </section>

      {shop.menu.length === 0 && (
        <div className="banner banner-blue">
          ยังไม่มีเมนู ลูกค้ายังไม่เห็นร้าน <button className="btn-link" onClick={() => nav('/seller/menu/new')}>เพิ่มเมนูแรก</button>
        </div>
      )}

      {shop.mode === 'now' ? <NowOrders /> : <RoundHome shop={shop} />}

      <Sheet open={invite} onClose={() => setInvite(false)} title="ชวนลูกค้าใน OpenChat">
        <InviteText shop={shop} />
      </Sheet>
    </main>
  );
}

function NowOrders() {
  const [tab, setTab] = useState<Tab>('new');
  const counts = useApi<Record<string, number>>('/orders/seller-counts', { pollMs: 10_000 });
  const list = useApi<Paged<OrderDto>>(`/orders?scope=seller&tab=${tab}&pageSize=50`, { pollMs: 10_000 });
  const replace = (o: OrderDto) => {
    void list.reload();
    void counts.reload();
    return o;
  };
  return (
    <section>
      <div className="pad">
        <Segmented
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
      </div>
      {!list.data && <Loading />}
      {list.data?.items.length === 0 && (
        <Empty icon={tab === 'new' ? '🔔' : '✨'} title={tab === 'new' ? 'ยังไม่มีออเดอร์ใหม่' : 'ไม่มีออเดอร์ในแท็บนี้'}>
          {tab === 'new' && 'ออเดอร์ใหม่จะเด้งขึ้นที่นี่ (หน้านี้อัปเดตเองทุก 10 วินาที)'}
        </Empty>
      )}
      <div className="list">
        {list.data?.items.map((o) => (
          <SellerOrderCard key={o.id} order={o} onChange={replace} />
        ))}
      </div>
    </section>
  );
}

export function SellerOrderCard({ order, onChange }: { order: OrderDto; onChange: (o: OrderDto) => void }) {
  return (
    <article className={`order-card seller ${order.status === 'pending' ? 'hot' : ''}`}>
      <Link to={`/order/${order.id}`} className="row-between">
        <b>
          #{order.number} · {order.buyer.nickname} ห้อง {order.buyer.room}
        </b>
        <Money satang={order.totalSatang} />
      </Link>
      <ul className="lines">
        {order.items.map((i, idx) => (
          <li key={idx}>
            <b>{i.qty}×</b> {i.name}
            {(i.options.length > 0 || i.note) && <span className="note"> · {[...i.options.map((x) => x.name), i.note].filter(Boolean).join(', ')}</span>}
          </li>
        ))}
      </ul>
      {order.note && <div className="note">📝 {order.note}</div>}
      <SellerOrderActions order={order} onChange={onChange} compact />
    </article>
  );
}

const ROUND_STEPS = ['ตั้งรอบ', 'เปิดรับ', 'ทำอาหาร', 'ส่งของ', 'เก็บเงิน'];

function RoundHome({ shop }: { shop: MyShopDto }) {
  const r = shop.rounds[0];
  const step = !r ? 0 : r.status === 'open' ? 1 : r.status === 'closed' ? 2 : r.status === 'delivering' ? 3 : 4;
  const todo = !r
    ? { text: 'ตั้งรอบส่งแรก เลือกเวลาปิดรับ เวลาส่ง และเมนูของรอบ', cta: 'ตั้งรอบส่ง', to: '/seller/rounds/new' }
    : r.status === 'open'
      ? { text: `เปิดรับอยู่ ปิดรับ ${formatThaiTime(r.cutAt)} · มีคนสั่ง ${r.items.reduce((n, i) => n + i.ordered, 0)} ที่`, cta: 'ดูรอบ / ประกาศใน OpenChat', to: `/seller/rounds/${r.id}` }
      : r.status === 'closed'
        ? { text: 'ปิดรับแล้ว ดูใบสรุปว่าต้องทำอะไรเท่าไร แล้วเริ่มทำอาหาร', cta: 'ดูใบสรุปรอบ', to: `/seller/rounds/${r.id}` }
        : { text: 'วางของทีละออเดอร์ ถ่ายรูป + เลขช่อง แล้วแจ้งจ่ายทีเดียว', cta: 'ไปหน้าส่งของ / เก็บเงิน', to: `/seller/rounds/${r.id}` };
  return (
    <section className="pad">
      <ol className="steps" aria-label="ขั้นตอนรอบส่ง">
        {ROUND_STEPS.map((s, i) => (
          <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>
            {s}
          </li>
        ))}
      </ol>
      <div className="todo-box">
        <div className="note">ตอนนี้ต้องทำ</div>
        <b>{todo.text}</b>
        <Link to={todo.to} className="btn btn-primary">
          {todo.cta}
        </Link>
      </div>
      {shop.rounds.length > 0 && (
        <>
          <h2>รอบที่ยังไม่จบ</h2>
          {shop.rounds.map((x) => (
            <Link key={x.id} to={`/seller/rounds/${x.id}`} className="order-card">
              <div className="row-between">
                <b>{x.name}</b>
                <span className="pill pill-blue">{x.status === 'open' ? 'เปิดรับ' : x.status === 'closed' ? 'ปิดรับแล้ว' : 'ส่งของ/เก็บเงิน'}</span>
              </div>
              <div className="note">
                ปิดรับ {formatThaiTime(x.cutAt)} · ส่ง {formatThaiTime(x.deliverAt)}
              </div>
            </Link>
          ))}
          <Link to="/seller/rounds/new" className="btn btn-outline">
            + ตั้งรอบถัดไป
          </Link>
        </>
      )}
    </section>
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
    ? `🛵 ${shop.name} เปิด${r.name}\nสั่งได้ถึง ${formatThaiTime(r.cutAt)} · ส่ง ${formatThaiTime(r.deliverAt)}\n\n${menuLines}\n\nสั่งผ่าน SunnyMart วางของที่ตึก A/B จ่าย PromptPay ตอนได้ของ\n👉 ${link}`
    : `🍳 ${shop.name} (ห้อง ${shop.ownerRoom}) เปิดรับออเดอร์แล้ว${shop.hours ? ` ${shop.hours.open}-${shop.hours.close}` : ''}\n\n${menuLines}\n\nสั่งผ่าน SunnyMart ไม่มีค่าส่ง วางของที่ตึก A/B\n👉 ${link}`;
  return (
    <div>
      <pre className="invite">{text}</pre>
      <button className="btn btn-primary" onClick={async () => toast((await copyText(text)) ? 'คัดลอกแล้ว ไปวางใน OpenChat ได้เลย' : 'คัดลอกไม่สำเร็จ กดค้างที่ข้อความเพื่อคัดลอก')}>
        คัดลอกข้อความ
      </button>
    </div>
  );
}

