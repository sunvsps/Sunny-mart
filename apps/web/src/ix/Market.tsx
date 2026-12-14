import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { type ListingDto, type OrderDto, type Paged, type Zone, formatBaht, ZONE_LABELS } from '@sunnymart/shared';
import { api, apiUrl } from '../lib/api';
import { useAction, useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/lang';
import { ItemCard } from './Home';
import { Bar, Ix } from './kit';
import { ChatButton, SectionPage, useBasket } from './Sections';

type Line = { id: string; title: string; price: number; qty: number; zone: Zone };
export function Market({ mine = false }: { mine?: boolean }) {
  const { L } = useLang(),
    { run, busy } = useAction();
  const [q, set] = useState(''),
    [filter, choose] = useState(''),
    [pay, setPay] = useState('');
  const { data, error } = useApi<ListingDto[]>(mine ? '/my/listings' : '/listings');
  const sales = useApi<Paged<OrderDto>>(mine ? '/orders?scope=seller&kind=market&tab=active' : null, { pollMs: 15000 });
  const items = data?.filter((i) => (!filter || filter === i.kind) && i.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <SectionPage
      section="market"
      title={mine ? L('ร้านค้าของฉัน', 'My shop') : L('ซื้อขาย', 'Buy & sell')}
      back={mine ? '/market' : '/'}
      right={
        <Link className="btn sm y" to={mine ? '/sell/new' : '/market/mine'}>
          {L('+ ลงขาย', '+ Sell')}
        </Link>
      }
    >
      {mine && (
        <>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                async () => {
                  await api('/me/promptpay', { method: 'PUT', body: { promptpayId: pay } });
                  setPay('');
                },
                L('บันทึกแล้ว', 'Saved'),
              ).catch(() => {});
            }}
          >
            <label>
              {L('ตั้งพร้อมเพย์รับเงินก่อนลงขายครั้งแรก', 'Set up PromptPay before selling')}
              <input inputMode="numeric" required value={pay} onChange={(e) => setPay(e.target.value)} placeholder="PromptPay" />
            </label>
            <button disabled={busy} className="btn g">
              {L('บันทึกพร้อมเพย์', 'Save PromptPay')}
            </button>
          </form>
          <h3>{L('ออเดอร์เข้ามา', 'Incoming orders')}</h3>
          {sales.error ||
            sales.data?.items.map((o) => (
              <Link className="row" key={o.id} to={'/order/' + o.id}>
                #{o.number} · {o.listing?.title} · {formatBaht(o.totalSatang)}
              </Link>
            ))}
          {sales.data?.items.length === 0 && <small>{L('ยังไม่มีออเดอร์', 'No orders yet')}</small>}
        </>
      )}
      <input type="search" placeholder={L('ค้นหาสินค้า', 'Search listings')} value={q} onChange={(e) => set(e.target.value)} />
      <div className="chips">
        {(
          [
            ['', 'ทั้งหมด', 'All'],
            ['used', 'ซื้อขายทั่วไป', 'In stock'],
            ['preorder', 'พรีออเดอร์', 'Pre-order'],
          ] as const
        ).map(([k, t, en]) => (
          <button key={k} className={'chip ' + (filter === k ? 'on' : '')} onClick={() => choose(k)}>
            {L(t, en)}
          </button>
        ))}
      </div>
      <div className="grid">{error || items?.map((l) => <ItemCard l={l} key={l.id} />)}</div>
      {items?.length === 0 && <p className="empty">{L('ยังไม่มีสินค้า', 'No items found')}</p>}
    </SectionPage>
  );
}
export function MarketItem() {
  const { id } = useParams(),
    { me } = useAuth(),
    { L, lang } = useLang(),
    nav = useNavigate(),
    { busy, run } = useAction();
  const { items, add, remove } = useBasket<Line>('market');
  const saved = items.find((i) => i.id === id);
  const [qty, setQty] = useState(saved?.qty ?? 1),
    [selection, setZone] = useState<Zone | undefined>(saved?.zone);
  const { data: l, error } = useApi<ListingDto>('/listings/' + id);
  const zone = selection ?? l?.pickup[0];
  const active = l && l.status === 'active' && l.qty > 0 && (!l.closeAt || Date.parse(l.closeAt) > Date.now());
  return (
    <Ix>
      <Bar
        title={L('รายละเอียดสินค้า', 'Item details')}
        back="/market"
        right={
          <Link className="ib t" to="/market/cart">
            {L('รถเข็น', 'Cart')} ({items.length})
          </Link>
        }
      />
      {error ||
        (l && zone && (
          <div className="section-body">
            <div className="strip">
              {l.photoUrls.map((url) => (
                <img key={url} style={{ width: '90%', borderRadius: 16, objectFit: 'cover', aspectRatio: '1' }} src={apiUrl(url)} alt={l.title} />
              ))}
            </div>
            <h2>{l.title}</h2>
            <b className="price">{formatBaht(l.priceSatang)}</b>
            <span>
              {l.seller.nickname} · {l.seller.room} · {L('เหลือ', 'Available')} {l.qty}
            </span>
            {l.description}
            {l.closeAt && (
              <b>
                {L('ปิดรับ', 'Closes')} {new Date(l.closeAt).toLocaleString(lang)}
              </b>
            )}
            {l.deliverAt && (
              <b>
                {L('ส่ง', 'Delivery')} {new Date(l.deliverAt).toLocaleString(lang)}
              </b>
            )}
            {!active ? (
              <p>{L('ปิดรับแล้ว', 'Closed')}</p>
            ) : l.seller.id === me?.id ? (
              <button
                className="btn g"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api('/my/listings/' + id + '/close', { body: {} });
                    nav('/market/mine');
                  }).catch(() => {})
                }
              >
                {L('ปิดประกาศ', 'Close listing')}
              </button>
            ) : (
              <>
                <ChatButton section="market" id={l.id} />
                <label>
                  {L('จุดรับสินค้า', 'Pickup')}
                  <select value={zone} onChange={(e) => setZone(e.target.value as Zone)}>
                    {l.pickup.map((z) => (
                      <option value={z} key={z}>
                        {L(ZONE_LABELS[z], z === 'door' ? 'Lobby' : 'Building ' + z)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="qty">
                  <button disabled={qty <= 1} onClick={() => setQty(qty - 1)}>
                    −
                  </button>
                  {qty}
                  <button disabled={qty >= Math.min(l.qty, 99)} onClick={() => setQty(qty + 1)}>
                    +
                  </button>
                </div>
                <button
                  className="btn g"
                  disabled={qty > l.qty}
                  onClick={() => {
                    add({ id: l.id, price: l.priceSatang, title: l.title, zone, qty });
                    nav('/market/cart');
                  }}
                >
                  {L('ใส่รถเข็น', 'Add to cart')}
                </button>
                <button
                  className="btn y"
                  disabled={busy || qty > l.qty || !l.pickup.includes(zone)}
                  onClick={() =>
                    run(async () => {
                      const o = await api<OrderDto>('/listings/' + id + '/order', { body: { qty, zone } });
                      remove(l.id);
                      nav('/order/' + o.id);
                    }).catch(() => {})
                  }
                >
                  {L('สั่งซื้อ', 'Buy')} · {formatBaht(l.priceSatang * qty)}
                </button>
              </>
            )}
          </div>
        ))}
    </Ix>
  );
}
export function MarketCart() {
  const { items, remove } = useBasket<Line>('market'),
    { L } = useLang();
  return (
    <SectionPage section="market" title={L('รถเข็น', 'Cart')} back="/market">
      {items.map((i) => (
        <div key={i.id} className="stack box">
          <h3>
            {i.title} × {i.qty}
          </h3>
          <b>{formatBaht(i.price * i.qty)}</b>
          <Link to={'/market/item/' + i.id} className="btn y">
            {L('ตรวจสอบและสั่งซื้อ', 'Review & buy')}
          </Link>
          <button className="btn g" onClick={() => remove(i.id)}>
            {L('เอาออก', 'Remove')}
          </button>
        </div>
      ))}
      {!items.length && <p className="empty">{L('รถเข็นว่าง', 'Your cart is empty')}</p>}
    </SectionPage>
  );
}
