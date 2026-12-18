import { ShareButton } from '../components/ShareButton';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { type ListingDto, type OrderDto, type Paged, type Zone, formatBaht, ZONE_LABELS } from '@sunnymart/shared';
import { api, apiUrl } from '../lib/api';
import { confirmDialog, toast, useAction, useApi, useImagesReady } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useLoginGate } from '../lib/login-gate';
import { useLang } from '../lib/lang';
import { ItemCard } from './Home';
import { Bar, Ix, PhotoGallery, Sheet } from './kit';
import { Ic } from './icons';
import { EmptyState } from '../components/EmptyState';
import { BellLink } from '../components/ui';
import { ChatButton, SectionPage, useBasket } from './Sections';

type Line = { id: string; title: string; price: number; qty: number; zone: Zone };
const CONDITION_LABEL = { new: 'ของใหม่', like_new: 'เหมือนใหม่', good: 'สภาพดี', fair: 'มีตำหนิ' } as const;
export function Market({ mine = false }: { mine?: boolean }) {
  const requireLogin = useLoginGate();
  const { L } = useLang();
  const [q, set] = useState(''),
    [filter, choose] = useState('');
  const { data, error } = useApi<ListingDto[]>(mine ? null : filter === 'favorite' ? '/my/favorites' : '/listings', { quiet: true });
  const items = data?.filter((i) => (!filter || filter === 'favorite' || filter === i.kind) && i.title.toLowerCase().includes(q.trim().toLowerCase()));
  // Hold the skeleton until the photos of the first screenful are decoded, then show cards whole.
  const firstPhotos = data ? data.slice(0, 8).flatMap((l) => (l.photoUrls[0] ? [apiUrl(l.photoUrls[0])] : [])) : error ? [] : null;
  const ready = useImagesReady(mine ? [] : firstPhotos);
  return (
    <SectionPage
      section="market"
      title={mine ? L('ร้านค้าของฉัน', 'My shop') : L('ซื้อขาย', 'Buy & sell')}
      back={mine ? '/market' : '/'}
      right={mine ? <BellLink /> : <><BellLink /><Link className="btn sm y" to="/market/mine">＋ {L('ลงขาย', 'Sell')}</Link></>}
    >
      {mine ? <MyShop /> : <>
      <input type="search" placeholder={L('ค้นหาสินค้า', 'Search listings')} value={q} onChange={(e) => set(e.target.value)} />
      <div className="chips">
        {(
          [
            ['', 'ทั้งหมด', 'All'],
            ['used', 'มีของพร้อมส่ง', 'In stock'],
            ['preorder', 'พรีออเดอร์', 'Pre-order'],
            ['favorite', 'ถูกใจ', 'Favorites'],
          ] as const
        ).map(([k, t, en]) => (
            <button key={k} className={'chip ' + (filter === k ? 'on' : '')} onClick={() => { if (k !== 'favorite' || requireLogin()) choose(k); }}>
            {L(t, en)}
          </button>
        ))}
      </div>
      {!ready ? <MarketGridSkeleton /> : <div className="grid reveal">{error || items?.map((l) => <ItemCard l={l} key={l.id} />)}</div>}
      {ready && items?.length === 0 && <p className="empty">{filter === 'favorite' ? L('ยังไม่มีสินค้าที่ถูกใจ', 'No favorites yet') : L('ยังไม่มีสินค้า', 'No items found')}</p>}
      </>}
    </SectionPage>
  );
}
/** Grey card outlines shaped like ItemCard, enough rows to fill the screen while the market loads. */
function MarketGridSkeleton() {
  return (
    <div className="grid market-skeleton" role="status" aria-label="กำลังโหลดสินค้า">
      {Array.from({ length: 10 }, (_, i) => (
        <div className="card" key={i} aria-hidden="true">
          <i className="sk sk-img" />
          <div className="b"><i className="sk sk-line price" /><i className="sk sk-line" /><i className="sk sk-line short" /></div>
        </div>
      ))}
    </div>
  );
}
type ShopTab = 'todo' | 'active' | 'done' | 'cancel' | 'all';
const monthKey = (iso: string) => new Date(iso).toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
const when = (iso: string) => new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
const todoStatus = (order: OrderDto) => order.status === 'pending' ? 'ใหม่' : order.status === 'accepted' ? 'กำลังนัดรับ' : order.payment?.status === 'slip_uploaded' ? 'รอยืนยันสลิป' : order.payment?.status === 'confirmed' ? 'รอส่งมอบ' : 'รอชำระเงิน';
const SHOP_TABS: readonly (readonly [ShopTab, string])[] = [['todo', 'ต้องจัดการ'], ['active', 'กำลังขาย'], ['done', 'สำเร็จ'], ['cancel', 'ยกเลิก'], ['all', 'ทั้งหมด']];

/** The seller's market shop in one list: orders to handle, listings on sale, sales that went through,
 * orders that were called off, and every listing. */
function MyShop() {
  const { run, busy } = useAction();
  const listings = useApi<ListingDto[]>('/my/listings', { quiet: true });
  const active = useApi<Paged<OrderDto>>('/orders?scope=seller&kind=market&tab=active&pageSize=100', { pollMs: 15000, quiet: true });
  const past = useApi<Paged<OrderDto>>('/orders?scope=seller&kind=market&tab=past&pageSize=100', { quiet: true });
  const [picked, setTab] = useState<ShopTab | null>(null);
  const todo = active.data?.items ?? [];
  // Until the seller picks a tab, open on what needs doing, or on what is for sale when nothing does.
  const tab: ShopTab = picked ?? (active.data && !todo.length ? 'active' : 'todo');
  const all = listings.data ?? [];
  const onSale = all.filter((l) => l.status === 'active' || l.status === 'pending');
  const done = (past.data?.items ?? []).filter((o) => o.status === 'completed');
  const called = (past.data?.items ?? []).filter((o) => o.status !== 'completed');
  const at = (o: OrderDto) => o.completedAt ?? o.cancelledAt ?? o.placedAt;
  const thisMonth = monthKey(new Date().toISOString());
  const monthDone = done.filter((o) => monthKey(at(o)) === thisMonth);
  const soldListings = all.filter((l) => l.status === 'sold' && !done.some((o) => o.listing?.id === l.id));
  const counts: Record<ShopTab, number> = { todo: todo.length, active: onSale.length, done: done.length + soldListings.length, cancel: called.length, all: all.length };
  const subtitle = { todo: `${todo.length} ออเดอร์ที่ต้องจัดการ`, active: `${onSale.length} ประกาศที่กำลังขาย`, done: 'ขายสำเร็จแล้ว', cancel: 'ยกเลิกหรือปฏิเสธ', all: `${all.length} ประกาศ` }[tab];
  const byMonth = (rows: OrderDto[]) => {
    const groups = new Map<string, OrderDto[]>();
    for (const o of rows) groups.set(monthKey(at(o)), [...(groups.get(monthKey(at(o))) ?? []), o]);
    return [...groups];
  };
  const orderCard = (o: OrderDto, right: React.ReactNode, sub: string, off = false) => (
    <Link className={`market-order-card ${off ? 'off' : ''}`} key={o.id} to={`/order/${o.id}`}>
      <img src={o.listing?.photoUrl ? apiUrl(o.listing.photoUrl) : ''} alt="" />
      <span className="market-order-copy"><b>{o.listing?.title ?? o.items[0]?.name} × {o.items.reduce((n, i) => n + i.qty, 0)}</b><small>{sub}</small><strong>{formatBaht(o.totalSatang)}</strong></span>
      {right}
    </Link>
  );
  const pastCard = (o: OrderDto) => orderCard(o,
    <span className={`order-state ${o.status === 'completed' ? 'done' : 'off'}`}>{o.status === 'completed' ? '✓ สำเร็จ' : o.status === 'rejected' ? 'ปฏิเสธ' : 'ยกเลิก'}</span>,
    `${o.buyer.nickname} · ห้อง ${o.buyer.room} · ${when(at(o))}`, o.status !== 'completed');
  const listingCard = (listing: ListingDto) => {
    const waiting = todo.filter((o) => o.listing?.id === listing.id);
    return <article className="box listing-manage" key={listing.id}>
      <button type="button" className="listing-delete" aria-label={`ลบประกาศ ${listing.title}`} disabled={busy} onClick={async () => {
        if (!(await confirmDialog({ title: 'ลบประกาศนี้?', message: `“${listing.title}” จะถูกลบออกจากตลาด`, confirmText: 'ลบประกาศ', cancelText: 'ไม่ลบ', danger: true }))) return;
        void run(async () => { await api(`/my/listings/${listing.id}`, { method: 'DELETE' }); await listings.reload(); }, 'ลบประกาศแล้ว').catch(() => {});
      }}><Ic n="trash" style={{ width: 19, height: 19 }} /></button>
      <Link to={`/market/item/${listing.id}`} state={{ from: '/market/mine' }} className="listing-manage-main">
        <img src={listing.photoUrls[0] ? apiUrl(listing.photoUrls[0]) : ''} alt="" />
        <span className="listing-manage-info"><b>{listing.title}</b><small>{listing.category} · {listing.kind === 'preorder' ? 'พรีออเดอร์' : listing.condition ? CONDITION_LABEL[listing.condition] : 'พร้อมส่ง'}{listing.status === 'active' ? ` · ${listing.qty} ชิ้น` : ''}</small><strong>{formatBaht(listing.priceSatang)}</strong></span>
      </Link>
      {waiting.length === 1 && waiting[0] && <Link className="listing-orders-waiting" to={`/order/${waiting[0].id}`}><i aria-hidden="true" /><span>1 ออเดอร์{todoStatus(waiting[0])}</span>ดูออเดอร์ ›</Link>}
      {waiting.length > 1 && <button type="button" className="listing-orders-waiting" onClick={() => setTab('todo')}><i aria-hidden="true" /><span>{waiting.length} ออเดอร์ที่ต้องจัดการ</span>ดูออเดอร์ ›</button>}
      <div className="listing-manage-actions">
        <Link className="btn g sm" to={`/market/item/${listing.id}`} state={{ from: '/market/mine' }}>ดูประกาศ</Link>
        {listing.status === 'active' && <Link className="btn g sm" to={`/sell/edit/${listing.id}`}>แก้ไข</Link>}
      </div>
    </article>;
  };
  const loading = (r: { data?: unknown; error?: string | null }) => !r.data && !r.error && <p className="empty">กำลังโหลด…</p>;
  const failed = (r: { error?: string | null }) => r.error && <p className="err">{r.error}</p>;
  return (
    <>
      <Link className="btn y" style={{ marginBottom: 12 }} to="/sell/new">＋ ลงขายสินค้า</Link>
      <div className="market-owner-heading"><div><h3>รายการของคุณ</h3><small>{subtitle}</small></div></div>
      <div className="chips market-status-tabs" role="tablist" aria-label="รายการของคุณ">
        {SHOP_TABS.map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} className={`chip ${tab === key ? 'on' : ''}`} onClick={() => setTab(key)}>
          {label}{key === 'todo' && counts.todo ? <em className="chip-alert">{counts.todo}</em> : <span>{counts[key]}</span>}
        </button>)}
      </div>
      <section className="market-orders-section">
        {tab === 'todo' && <>
          {failed(active)}{loading(active)}
          {todo.map((o) => {
            const st = todoStatus(o);
            return orderCard(o, <span className={`order-state ${o.status === 'pending' ? 'new' : ''}`}>{st}</span>, `${o.buyer.nickname} · ห้อง ${o.buyer.room} · ${when(o.placedAt)}`);
          })}
          {active.data && !todo.length && <p className="empty">ยังไม่มีออเดอร์ที่ต้องจัดการ</p>}
        </>}
        {(tab === 'active' || tab === 'all') && <>
          {failed(listings)}{loading(listings)}
          <div className="listing-manage-list">{(tab === 'active' ? onSale : all).map(listingCard)}</div>
          {listings.data && !(tab === 'active' ? onSale : all).length && <p className="empty">{tab === 'active' ? 'ยังไม่มีประกาศที่กำลังขาย' : 'ยังไม่มีประกาศ'}</p>}
        </>}
        {tab === 'done' && <>
          {past.data && <div className="sales-sum">
            <div><small>ขายได้เดือนนี้</small><b>{formatBaht(monthDone.reduce((n, o) => n + o.totalSatang - o.gpSatang, 0))}</b></div>
            <div><small>ออเดอร์สำเร็จเดือนนี้</small><b>{monthDone.length}</b></div>
          </div>}
          {failed(past)}{loading(past)}
          {byMonth(done).map(([month, list]) => <div key={month} className="sales-month"><h4>{month}</h4>{list.map(pastCard)}</div>)}
          {!!soldListings.length && <div className="sales-month"><h4>ประกาศที่ขายแล้ว</h4><div className="listing-manage-list">{soldListings.map(listingCard)}</div></div>}
          {past.data && listings.data && !done.length && !soldListings.length && <p className="empty">ยังไม่มีรายการที่ขายสำเร็จ</p>}
        </>}
        {tab === 'cancel' && <>
          {failed(past)}{loading(past)}
          {byMonth(called).map(([month, list]) => <div key={month} className="sales-month"><h4>{month}</h4>{list.map(pastCard)}</div>)}
          {past.data && !called.length && <p className="empty">ไม่มีออเดอร์ที่ถูกยกเลิก</p>}
        </>}
      </section>
    </>
  );
}

export function MarketItem() {
  const { id } = useParams(),
    location = useLocation(),
    { me } = useAuth(),
    requireLogin = useLoginGate(),
    { L, lang } = useLang(),
    nav = useNavigate(),
    { busy, run } = useAction();
  const { items, add, remove } = useBasket<Line>('market');
  const saved = items.find((i) => i.id === id);
  const [qty, setQty] = useState(saved?.qty ?? 1),
    [selection, setZone] = useState<Zone | undefined>(saved?.zone),
    [confirming, setConfirming] = useState(false);
  const { data: l, error } = useApi<ListingDto>('/listings/' + id, { quiet: true });
  const [favorite, setFavorite] = useState(false),
    [interestCount, setInterestCount] = useState(0);
  useEffect(() => {
    if (l) { setFavorite(l.isFavorited); setInterestCount(l.interestCount); }
  }, [l?.id, l?.isFavorited, l?.interestCount]);
  const from = (location.state as { from?: string } | null)?.from;
  const back = from === '/market/mine' || from === '/market/cart' || from?.startsWith('/order/') ? from : '/market';
  const zone = selection && l?.pickup.includes(selection) ? selection : l?.pickup[0];
  const closed = !!l?.closeAt && Date.parse(l.closeAt) <= Date.now();
  const active = l && l.status === 'active' && l.qty > 0 && !closed;
  const mine = !!l && l.seller.id === me?.id;
  const inBasket = !!saved;
  const unavailable: [string, string] | null = !l || active
    ? null
    : l.status === 'sold' || l.qty < 1
      ? ['ขายแล้ว', 'Sold']
      : l.status === 'pending'
        ? ['มีคนจองแล้ว', 'Reserved']
        : ['ปิดรับแล้ว', 'Closed'];
  const fmt = (iso: string) => new Date(iso).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
  const zoneName = (z: Zone) => L(ZONE_LABELS[z], z === 'door' ? 'Lobby' : 'Building ' + z);
  const toggleFavorite = () => {
    if (!l) return;
    void run(async () => {
      const result = await api<{ isFavorited: boolean; interestCount: number }>(`/listings/${l.id}/favorite`, favorite ? { method: 'DELETE' } : { method: 'PUT' });
      setFavorite(result.isFavorited);
      setInterestCount(result.interestCount);
    }, favorite ? L('นำออกจากรายการถูกใจแล้ว', 'Removed from favorites') : L('บันทึกในรายการถูกใจแล้ว', 'Added to favorites')).catch(() => undefined);
  };
  // The price agreed in chat replaces the listed one for this buyer.
  const unit = l ? l.myPriceSatang ?? l.priceSatang : 0;
  const placeOrder = () => {
    if (!l || !zone) return;
    void run(async () => {
      const o = await api<OrderDto>('/listings/' + l.id + '/order', { body: { qty, zone } });
      remove(l.id);
      setConfirming(false);
      nav('/order/' + o.id);
    }, L('ส่งคำสั่งซื้อแล้ว รอผู้ขายกดรับ', 'Order sent, waiting for the seller')).catch(() => undefined);
  };
  return (
    <Ix>
      <Bar
        title={L('รายละเอียดสินค้า', 'Item details')}
        back={back}
        right={
          <>
            {l && <ShareButton title={l.title} path={`/market/item/${l.id}`} />}
            <Link className="ib t" to="/market/cart">
              {L('รถเข็น', 'Cart')} ({items.length})
            </Link>
          </>
        }
      />
      {error ? (
        <EmptyState
          icon="cart"
          title={L('ไม่พบประกาศนี้', 'Listing not found')}
          hint={L('ผู้ขายอาจลบหรือปิดประกาศไปแล้ว', 'The seller may have removed it')}
          action={<Link className="btn y" to="/market">{L('ดูของอื่น', 'Browse items')}</Link>}
        />
      ) : (l && zone && (
          <div className="section-body mitem">
            <PhotoGallery urls={l.photoUrls.map(apiUrl)} alt={l.title}>
              {unavailable && <span className="mitem-sold">{L(...unavailable)}</span>}
            </PhotoGallery>
            <div className="mitem-head">
              <h2>{l.title}</h2>
              <b className="price mitem-price">
                {l.myPriceSatang != null ? <><s className="mitem-was">{formatBaht(l.priceSatang)}</s> {formatBaht(l.myPriceSatang)}</> : formatBaht(l.priceSatang)}
              </b>
              {l.myPriceSatang != null && <span className="pill agreed">🤝 {L('ราคาที่ตกลงกับผู้ขายในแชท', 'Price agreed with the seller in chat')}</span>}
              <div className="mitem-tags">
                <span className="pill">{l.kind === 'preorder' ? L('พรีออเดอร์', 'Pre-order') : l.condition ? CONDITION_LABEL[l.condition] : L('พร้อมส่ง', 'In stock')}</span>
                {l.category && <span className="pill">{l.category}</span>}
                {active && <span className="pill">{L(`เหลือ ${l.qty} ชิ้น`, `${l.qty} left`)}</span>}
              </div>
              <div className="listing-interest-row">
                {!mine && <button type="button" className={`favorite-action ${favorite ? 'on' : ''}`} aria-pressed={favorite} disabled={busy} onClick={() => { if (requireLogin()) toggleFavorite(); }}><Ic n={favorite ? 'heartF' : 'heart'} />{favorite ? L('ถูกใจแล้ว', 'Saved') : L('เก็บไว้ดู', 'Save')}</button>}
                {interestCount > 0 && <span>{interestCount} {L('คนสนใจ', 'interested')}</span>}
              </div>
            </div>

            <div className="box mitem-seller">
              <span className="inbox-av" aria-hidden="true">{l.seller.nickname.charAt(0).toUpperCase()}</span>
              <span className="mitem-seller-name">
                <b>{l.seller.nickname}</b>
                <small>{mine ? L('ประกาศของคุณ', 'Your listing') : L('ลูกบ้านในคอนโด · ผู้ขาย', 'Neighbour · seller')}</small>
              </span>
              {!mine && <ChatButton section="market" id={l.id} compact />}
            </div>

            {(l.description || l.closeAt || l.deliverAt) && (
              <div className="box mitem-desc">
                {l.description && <p>{l.description}</p>}
                {l.closeAt && <div className="kv"><span>{L('ปิดรับ', 'Closes')}</span><b>{fmt(l.closeAt)}</b></div>}
                {l.deliverAt && <div className="kv"><span>{L('ส่งของ', 'Delivery')}</span><b>{fmt(l.deliverAt)}</b></div>}
              </div>
            )}

            {unavailable ? (
              <div className="box y mitem-closed">
                <b>{L(...unavailable)}</b>
                <small>{L('ของชิ้นนี้สั่งไม่ได้แล้ว ลองดูของชิ้นอื่นจากเพื่อนบ้าน', 'This item can no longer be ordered. Have a look at other items.')}</small>
                <Link className="btn g sm" to="/market">{L('ดูของอื่น', 'Browse items')}</Link>
              </div>
            ) : mine ? (
              <div className="btns">
                <Link className="btn g" to="/market/mine">{L('จัดการประกาศ', 'Manage listings')}</Link>
                <Link className="btn y" to={`/sell/edit/${id}`}>{L('แก้ไขสินค้า', 'Edit item')}</Link>
              </div>
            ) : (
              <>
                <div>
                  <div className="mitem-label">{L('รับของที่ไหน', 'Where to pick up')}</div>
                  <div className="chips mitem-zones" role="radiogroup" aria-label={L('จุดรับสินค้า', 'Pickup')}>
                    {l.pickup.map((z) => (
                      <button key={z} type="button" role="radio" aria-checked={zone === z} className={`chip ${zone === z ? 'on' : ''}`} onClick={() => setZone(z)}>
                        {zoneName(z)}{z === me?.building ? L(' · ตึกฉัน', ' · mine') : ''}
                      </button>
                    ))}
                  </div>
                </div>
                {l.qty > 1 && (
                  <div className="mitem-qty">
                    <span className="mitem-label">{L('จำนวน', 'Quantity')}</span>
                    <div className="qty">
                      <button aria-label={L('ลด', 'Less')} disabled={qty <= 1} onClick={() => setQty(qty - 1)}>−</button>
                      <span>{qty}</span>
                      <button aria-label={L('เพิ่ม', 'More')} disabled={qty >= Math.min(l.qty, 99)} onClick={() => setQty(qty + 1)}>+</button>
                    </div>
                  </div>
                )}
                <p className="note mitem-how">{L('ยังไม่ต้องจ่ายตอนสั่ง ผู้ขายกดรับออเดอร์ก่อน แล้วจ่ายเมื่อได้ของ โอนตรงถึงผู้ขาย', 'No payment yet. The seller accepts first, then you pay when you get the item.')}</p>
                <div className="mitem-bar">
                  <button
                    className="btn g"
                    onClick={() => {
                      add({ id: l.id, price: unit, title: l.title, zone, qty });
                      toast(inBasket ? L('อัปเดตรถเข็นแล้ว', 'Cart updated') : L('ใส่รถเข็นแล้ว', 'Added to cart'));
                    }}
                  >
                    {inBasket ? L('อัปเดตรถเข็น', 'Update cart') : L('ใส่รถเข็น', 'Add to cart')}
                  </button>
                  <button className="btn y" disabled={busy || qty > l.qty} onClick={() => { if (requireLogin()) setConfirming(true); }}>
                    {L('สั่งซื้อ', 'Buy')} · {formatBaht(unit * qty)}
                  </button>
                </div>
              </>
            )}
            <Sheet open={confirming} onClose={() => setConfirming(false)}>
              <h2>{L('ยืนยันคำสั่งซื้อ', 'Confirm order')}</h2>
              <div className="box">
                <div className="kv"><span>{l.title}{qty > 1 ? ` × ${qty}` : ''}</span><b>{formatBaht(unit * qty)}</b></div>
                <div className="kv"><span>{L('ผู้ขาย', 'Seller')}</span><span>{l.seller.nickname}</span></div>
                <div className="kv"><span>{L('รับของที่', 'Pick up at')}</span><span>{zoneName(zone)}</span></div>
              </div>
              <ol className="mitem-steps">
                <li>{L('ผู้ขายกดรับออเดอร์', 'The seller accepts')}</li>
                <li>{L('ผู้ขายส่งมอบของ แล้วแจ้งวิธีจ่าย', 'The seller hands it over and shares how to pay')}</li>
                <li>{L('คุณโอนเงินและแนบสลิปในหน้าออเดอร์', 'You pay and attach the slip on the order')}</li>
              </ol>
              <div className="btns">
                <button className="btn g" onClick={() => setConfirming(false)}>{L('ยังก่อน', 'Not yet')}</button>
                <button className="btn y" disabled={busy} onClick={placeOrder}>{busy ? L('กำลังส่ง…', 'Sending…') : L('ยืนยันสั่งซื้อ', 'Place order')}</button>
              </div>
            </Sheet>
          </div>
        ))}
    </Ix>
  );
}
export function MarketCart() {
  const { items, remove } = useBasket<Line>('market'),
    { L } = useLang(),
    nav = useNavigate(),
    requireLogin = useLoginGate(),
    { busy, run } = useAction();
  const [listings, setListings] = useState<Record<string, ListingDto | null>>({});
  const [confirm, setConfirm] = useState<string | null>(null);
  const ids = items.map((i) => i.id).join(',');
  useEffect(() => {
    let live = true;
    void Promise.all(items.map((i) => api<ListingDto>('/listings/' + i.id).then((l) => [i.id, l] as const, () => [i.id, null] as const)))
      .then((rows) => { if (live) setListings(Object.fromEntries(rows)); });
    return () => { live = false; };
  }, [ids]);
  const drop = (line: Line) => {
    remove(line.id);
    toast(L(`เอา “${line.title}” ออกจากรถเข็นแล้ว`, `Removed “${line.title}”`));
  };
  const goneOf = (line: Line) => {
    if (!(line.id in listings)) return null;
    const l = listings[line.id];
    if (!l) return L('ประกาศนี้ไม่มีแล้ว', 'No longer listed');
    const closed = !!l.closeAt && Date.parse(l.closeAt) <= Date.now();
    return l.status === 'sold' || l.qty < 1 ? L('ขายแล้ว', 'Sold')
      : l.status === 'pending' ? L('มีคนจองแล้ว', 'Reserved')
        : l.status !== 'active' || closed ? L('ปิดรับแล้ว', 'Closed') : null;
  };
  // One group per seller, so everything from the same neighbour can be ordered in one go.
  const groups = new Map<string, { name: string; lines: Line[] }>();
  for (const line of items) {
    const l = listings[line.id];
    const key = l?.seller.id ?? (line.id in listings ? 'gone' : 'loading');
    const name = l?.seller.nickname ?? (key === 'gone' ? L('ไม่มีแล้ว', 'Gone') : '');
    groups.set(key, { name, lines: [...(groups.get(key)?.lines ?? []), line] });
  }
  const ready = (lines: Line[]) => lines.filter((line) => line.id in listings && !goneOf(line));
  const open = confirm ? groups.get(confirm) : undefined;
  const orderAll = (lines: Line[]) => void run(async () => {
    for (const line of lines) {
      await api<OrderDto>('/listings/' + line.id + '/order', { body: { qty: line.qty, zone: line.zone } });
      remove(line.id);
    }
    setConfirm(null);
    nav('/market/orders');
  }, L('ส่งคำสั่งซื้อแล้ว รอผู้ขายรับ', 'Orders sent. Waiting for the seller')).catch(() => undefined);
  return (
    <SectionPage section="market" title={L('รถเข็น', 'Cart')} back="/market">
      {items.length > 0 && (
        <p className="mcart-hint">
          {L(`${items.length} รายการ จาก ${[...groups.keys()].filter((k) => k !== 'gone' && k !== 'loading').length || 1} ผู้ขาย · จ่ายกับผู้ขายแต่ละคนแยกกัน`, `${items.length} items · you pay each seller separately`)}
        </p>
      )}
      {[...groups].map(([key, g]) => {
        const ok = ready(g.lines);
        const total = ok.reduce((n, line) => n + line.price * line.qty, 0);
        return (
          <section key={key} className="mcart-group">
            {g.name && <h3 className="mcart-seller">{key === 'gone' ? g.name : L(`จาก ${g.name}`, `From ${g.name}`)}</h3>}
            {g.lines.map((line) => (
              <CartLine key={line.id} line={line} listing={listings[line.id]} gone={goneOf(line)} onRemove={() => drop(line)} />
            ))}
            {key !== 'gone' && key !== 'loading' && ok.length > 1 && (
              <button className="btn y mcart-all" onClick={() => { if (requireLogin()) setConfirm(key); }}>
                {L(`สั่งทั้งหมดจาก ${g.name}`, `Order all from ${g.name}`)} · {formatBaht(total)}
              </button>
            )}
          </section>
        );
      })}
      {!items.length && (
        <EmptyState
          icon="cart"
          title={L('ยังไม่มีของในรถเข็น', 'Your cart is empty')}
          hint={L('ดูของที่เพื่อนบ้านลงขาย แล้วกดเพิ่มลงรถเข็น', 'Browse what neighbours are selling and add it to your cart')}
          action={<Link className="btn y" to="/market">{L('ดูของขาย', 'Browse items')}</Link>}
        />
      )}
      <Sheet open={!!open} onClose={() => setConfirm(null)}>
        {open && <>
          <h2>{L(`สั่งทั้งหมดจาก ${open.name}`, `Order all from ${open.name}`)}</h2>
          <div className="box">
            {ready(open.lines).map((line) => (
              <div className="kv" key={line.id}><span>{line.title}{line.qty > 1 ? ` × ${line.qty}` : ''} · {ZONE_LABELS[line.zone]}</span><b>{formatBaht(line.price * line.qty)}</b></div>
            ))}
            <div className="kv"><b>{L('รวม', 'Total')}</b><b>{formatBaht(ready(open.lines).reduce((n, line) => n + line.price * line.qty, 0))}</b></div>
          </div>
          <p className="meta">{L(`ส่งเป็น ${ready(open.lines).length} ออเดอร์ แยกตามชิ้น ยังไม่ต้องจ่ายตอนนี้`, `Sent as ${ready(open.lines).length} orders, one per item. Nothing to pay yet.`)}</p>
          <ol className="mitem-steps">
            <li>{L('ผู้ขายกดรับออเดอร์', 'The seller accepts')}</li>
            <li>{L('ผู้ขายส่งมอบของ แล้วแจ้งวิธีจ่าย', 'The seller hands it over and shares how to pay')}</li>
            <li>{L('คุณโอนเงินและแนบสลิปในหน้าออเดอร์', 'You pay and attach the slip on the order')}</li>
          </ol>
          <div className="btns">
            <button className="btn g" onClick={() => setConfirm(null)}>{L('ยังก่อน', 'Not yet')}</button>
            <button className="btn y" disabled={busy} onClick={() => orderAll(ready(open.lines))}>{busy ? L('กำลังส่ง…', 'Sending…') : L('ยืนยันสั่งซื้อ', 'Place orders')}</button>
          </div>
        </>}
      </Sheet>
    </SectionPage>
  );
}

/** One item in the market cart: photo, title, seller, pickup and price, with its live listing
 * status so an item that has sold or closed since it was added cannot be ordered. */
function CartLine({ line, listing: l, gone, onRemove }: { line: Line; listing: ListingDto | null | undefined; gone: string | null; onRemove: () => void }) {
  const { L } = useLang();
  const photo = l?.photoUrls[0];
  return (
    <article className={'box mcart-item' + (gone ? ' gone' : '')}>
      <Link className="mcart-main" to={'/market/item/' + line.id} state={{ from: '/market/cart' }}>
        {photo ? <img className="mcart-th" src={apiUrl(photo)} alt="" /> : <span className="mcart-th" aria-hidden="true" />}
        <span className="mcart-info">
          <b>{line.title}</b>
          <small>
            {l ? L(`จาก ${l.seller.nickname} · `, `from ${l.seller.nickname} · `) : ''}
            {L('รับที่', 'Pick up')} {ZONE_LABELS[line.zone]}
          </small>
          <span className="mcart-price">
            <strong>{formatBaht(line.price * line.qty)}</strong>
            <small>{line.qty > 1 ? `${formatBaht(line.price)} × ${line.qty}` : L('1 ชิ้น', '1 item')}</small>
          </span>
        </span>
      </Link>
      <button type="button" className="mcart-remove" aria-label={L(`เอา ${line.title} ออกจากรถเข็น`, `Remove ${line.title}`)} onClick={onRemove}>
        <Ic n="trash" />
      </button>
      <div className="mcart-actions">
        {gone ? (
          <>
            <span className="pill no">{gone}</span>
            <button type="button" className="btn g sm" onClick={onRemove}>{L('เอาออก', 'Remove')}</button>
          </>
        ) : (
          <Link className="btn y sm" to={'/market/item/' + line.id} state={{ from: '/market/cart' }}>
            {L('สั่งซื้อ', 'Order')}
          </Link>
        )}
      </div>
    </article>
  );
}
