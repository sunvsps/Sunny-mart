import { ZONE_LABELS, formatThaiTime, type MyShopDto, type OrderDto, type RoundBody, type RoundDto, type Zone } from '@sunnymart/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SellerOrderActions } from '../../components/SellerOrderActions';
import { ErrorBox, Img, Loading, Money, TopBar, copyText } from '../../components/ui';
import { api } from '../../lib/api';
import { toast, useAction, useApi } from '../../lib/hooks';

const NAMES = ['รอบเช้า', 'รอบเที่ยง', 'รอบเย็น'];
const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Step 1 "ตั้งรอบ": day, cut-off, delivery time, zones, menu and portions. */
export function RoundNewPage() {
  const shop = useApi<MyShopDto>('/my/shop');
  const nav = useNavigate();
  const [name, setName] = useState('รอบเที่ยง');
  const [day, setDay] = useState(localDate());
  const [cut, setCut] = useState('10:00');
  const [deliver, setDeliver] = useState('12:00');
  const [zones, setZones] = useState<Zone[]>(['A', 'B']);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  if (!shop.data) return <Loading />;
  if (shop.data.mode !== 'round') return <ErrorBox message="เปลี่ยนเป็นร้านรอบส่งก่อนตั้งรอบ" />;

  const save = () =>
    run(async () => {
      const body: RoundBody = {
        name,
        cutAt: new Date(`${day}T${cut}:00`).toISOString(),
        deliverAt: new Date(`${day}T${deliver}:00`).toISOString(),
        zones,
        items: Object.entries(picked).map(([itemId, limit]) => ({ itemId, limit: limit ? Number(limit) : null })),
      };
      const r = await api<RoundDto>('/my/shop/rounds', { body });
      nav(`/seller/rounds/${r.id}`, { replace: true });
    }, 'เปิดรับรอบแล้ว ประกาศใน OpenChat ได้เลย').catch(() => undefined);

  return (
    <main className="page">
      <TopBar title="ตั้งรอบส่ง" />
      <form className="form pad" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label>ชื่อรอบ</label>
        <div className="chips">
          {NAMES.map((n) => (
            <button key={n} type="button" className={`chip ${name === n ? 'on' : ''}`} onClick={() => setName(n)}>
              {n}
            </button>
          ))}
        </div>
        <label htmlFor="rday">วันส่ง</label>
        <input id="rday" type="date" value={day} min={localDate()} onChange={(e) => setDay(e.target.value)} />
        <div className="two">
          <div>
            <label htmlFor="rcut">ปิดรับ</label>
            <input id="rcut" type="time" value={cut} onChange={(e) => setCut(e.target.value)} />
          </div>
          <div>
            <label htmlFor="rdel">ส่งของ</label>
            <input id="rdel" type="time" value={deliver} onChange={(e) => setDeliver(e.target.value)} />
          </div>
        </div>
        <label>ส่งที่</label>
        <div className="chips">
          {(['A', 'B', 'door'] as const).map((z) => (
            <button key={z} type="button" className={`chip ${zones.includes(z) ? 'on' : ''}`} onClick={() => setZones((x) => (x.includes(z) ? x.filter((y) => y !== z) : [...x, z]))}>
              {ZONE_LABELS[z]}
            </button>
          ))}
        </div>
        <h2>เมนูของรอบ</h2>
        <p className="note">ติ๊กเมนูที่ขายรอบนี้ ใส่จำนวนที่ทำได้ (เว้นว่าง = ไม่จำกัด)</p>
        {shop.data.menu.map((m) => {
          const on = m.id in picked;
          return (
            <div key={m.id} className={`round-item ${on ? 'on' : ''}`}>
              <label className="grow row">
                <input type="checkbox" checked={on} onChange={() => setPicked((p) => { const n = { ...p }; on ? delete n[m.id] : (n[m.id] = ''); return n; })} />
                <Img src={m.photoUrl} alt="" className="cart-img" />
                <span>
                  {m.name}
                  <br />
                  <span className="note"><Money satang={m.priceSatang} /></span>
                </span>
              </label>
              {on && <input className="limit" inputMode="numeric" placeholder="ไม่จำกัด" aria-label={`จำนวน ${m.name}`} value={picked[m.id]} onChange={(e) => setPicked((p) => ({ ...p, [m.id]: e.target.value.replace(/\D/g, '') }))} />}
            </div>
          );
        })}
        {shop.data.menu.length === 0 && <Link to="/seller/menu/new">เพิ่มเมนูก่อน</Link>}
        <button className="btn btn-primary" disabled={busy || !Object.keys(picked).length || !zones.length || deliver < cut}>
          {deliver < cut ? 'เวลาส่งต้องหลังเวลาปิดรับ' : 'เปิดรับรอบนี้'}
        </button>
      </form>
    </main>
  );
}

type Summary = {
  round: RoundDto;
  totals: { name: string; qty: number }[];
  byZone: Record<string, { orderId: string; number: number; buyer: string; room: string; status: string; slot: string | null; hasPhoto: boolean; payRequested: boolean; paymentStatus: string | null; totalSatang: number; items: { name: string; qty: number; options: string[]; note: string | null }[] }[]>;
  counts: { orders: number; dropped: number; payRequested: number; paid: number };
};

/** Steps 2–7 for one round: announce, kitchen sheet, drop per order, notify pay, collect, finish. */
export function RoundPage() {
  const { id } = useParams();
  const s = useApi<Summary>(`/my/shop/rounds/${id}/summary`, { pollMs: 15_000 });
  const shop = useApi<MyShopDto>('/my/shop');
  const orders = useApi<{ items: OrderDto[] }>(`/orders?scope=seller&roundId=${id}&pageSize=100`, { pollMs: 15_000 });
  const { busy, run } = useAction();
  const nav = useNavigate();
  if (s.error) return <ErrorBox message={s.error} onRetry={s.reload} />;
  if (!s.data || !shop.data) return <Loading />;
  const { round, totals, counts } = s.data;
  const refresh = () => { void s.reload(); void orders.reload(); };
  const toNotify = counts.dropped - counts.payRequested;
  const sheet = `${shop.data.name} · ${round.name}\nรวม ${counts.orders} ออเดอร์\n\n${totals.map((t) => `${t.name} ${t.qty}`).join('\n')}\n\n${Object.entries(s.data.byZone)
    .map(([z, os]) => `${ZONE_LABELS[z as Zone]}\n${os.map((o) => `#${o.number} ${o.buyer} ห้อง ${o.room}: ${o.items.map((i) => `${i.name}${i.options.length ? ` (${i.options.join(', ')})` : ''} x${i.qty}`).join(', ')}`).join('\n')}`)
    .join('\n\n')}`;
  const link = `${location.origin}${location.pathname}#/shop/${shop.data.id}`;
  const announce = `🛵 ${shop.data.name} เปิด${round.name}\nสั่งได้ถึง ${formatThaiTime(round.cutAt)} · ส่ง ${formatThaiTime(round.deliverAt)} ที่ ${round.zones.map((z) => ZONE_LABELS[z]).join(' / ')}\n\n${shop.data.menu.filter((m) => round.items.some((i) => i.itemId === m.id)).map((m) => `• ${m.name} ${m.priceSatang / 100}.-`).join('\n')}\n\nสั่งผ่าน SunnyMart 👉 ${link}`;

  return (
    <main className="page">
      <TopBar title={round.name} />
      <section className="pad">
        <div className="stats">
          <div><b>{counts.orders}</b><span>ออเดอร์</span></div>
          <div><b>{counts.dropped}</b><span>วางแล้ว</span></div>
          <div><b>{counts.payRequested}</b><span>แจ้งจ่าย</span></div>
          <div><b>{counts.paid}</b><span>ได้เงิน</span></div>
        </div>
        <p className="note">
          ปิดรับ {formatThaiTime(round.cutAt)} · ส่ง {formatThaiTime(round.deliverAt)} · {round.status === 'open' ? 'เปิดรับอยู่' : 'ปิดรับแล้ว'}
        </p>
        {round.status === 'open' && (
          <div className="two">
            <button className="btn btn-outline" onClick={async () => toast((await copyText(announce)) ? 'คัดลอกแล้ว ไปวางใน OpenChat' : 'คัดลอกไม่สำเร็จ')}>
              📣 ประกาศใน OpenChat
            </button>
            <button className="btn btn-outline" disabled={busy} onClick={() => run(() => api(`/my/shop/rounds/${round.id}/close`, { body: {} }), 'ปิดรับแล้ว').then(refresh).catch(() => undefined)}>
              ปิดรับตอนนี้เลย
            </button>
          </div>
        )}
      </section>

      <section className="card-block">
        <div className="row-between">
          <b>🍳 ใบสรุปรอบ (ต้องทำ)</b>
          <button className="btn-link" onClick={async () => toast((await copyText(sheet)) ? 'คัดลอกใบสรุปแล้ว' : 'คัดลอกไม่สำเร็จ')}>
            คัดลอก
          </button>
        </div>
        {totals.length === 0 && <p className="note">ยังไม่มีคนสั่ง</p>}
        {totals.map((t) => (
          <div key={t.name} className="row-between line">
            <span>{t.name}</span>
            <b className="big">{t.qty}</b>
          </div>
        ))}
      </section>

      {toNotify > 0 && (
        <div className="sticky-cta">
          <button className="btn btn-primary" disabled={busy} onClick={() => run(() => api<{ notified: number }>(`/my/shop/rounds/${round.id}/notify-pay`, { body: {} }), `แจ้ง ${toNotify} คนให้จ่ายเงินแล้ว`).then(refresh).catch(() => undefined)}>
            แจ้ง {toNotify} คนที่วางแล้วให้จ่ายเงิน
          </button>
        </div>
      )}

      {(['A', 'B', 'door'] as const)
        .filter((z) => orders.data?.items.some((o) => o.zone === z && o.status !== 'cancelled' && o.status !== 'rejected'))
        .map((z) => (
          <section key={z}>
            <h2 className="pad-x">📍 {ZONE_LABELS[z]}</h2>
            <div className="list">
              {orders.data!.items
                .filter((o) => o.zone === z && o.status !== 'cancelled' && o.status !== 'rejected')
                .sort((a, b) => a.number - b.number)
                .map((o) => (
                  <article key={o.id} className="order-card seller">
                    <Link to={`/order/${o.id}`} className="row-between">
                      <b>#{o.number} · {o.buyer.nickname} ห้อง {o.buyer.room}</b>
                      <span className={`pill ${o.payment?.status === 'confirmed' ? 'pill-ok' : o.payment?.status === 'slip_uploaded' ? 'pill-act' : 'pill-wait'}`}>
                        {o.payment?.status === 'confirmed' ? 'จ่ายแล้ว' : o.payment?.status === 'slip_uploaded' ? 'รอตรวจสลิป' : o.payRequestedAt ? 'ยังไม่จ่าย' : o.droppedAt ? `วางแล้ว ช่อง ${o.slot}` : 'ยังไม่วาง'}
                      </span>
                    </Link>
                    <ul className="lines">
                      {o.items.map((i, k) => (
                        <li key={k}><b>{i.qty}×</b> {i.name}{i.options.length > 0 && <span className="note"> · {i.options.map((x) => x.name).join(', ')}</span>}</li>
                      ))}
                    </ul>
                    <SellerOrderActions order={o} onChange={refresh} compact />
                  </article>
                ))}
            </div>
          </section>
        ))}

      <section className="pad">
        <button
          className="btn btn-outline"
          disabled={busy}
          onClick={() => run(() => api(`/my/shop/rounds/${round.id}/finish`, { body: {} }), 'จบรอบแล้ว').then(() => nav('/seller/rounds/new', { replace: true })).catch(() => undefined)}
        >
          จบรอบ แล้วตั้งรอบถัดไป
        </button>
      </section>
    </main>
  );
}
