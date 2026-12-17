import { formatBaht, formatThaiTime, type ListingDto, type OrderDto, type Paged, type ShopCardDto } from '@sunnymart/shared';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, apiUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useLoginGate } from '../lib/login-gate';
import { useAction, useApi, useImagesReady } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { InstallApp } from '../components/InstallApp';
import { ActiveBanner } from '../pages/Home';
import { Ic, TileArt, art } from './icons';
import { Ix, MainFooter, useAgo } from './kit';
import type { PostCardDto } from './cards';
import { BellLink } from '../components/ui';
import { useNewSalesCount, useUnreadChats } from '../components/TabBar';

/** Marketplace card (prototype `itemCard`). */
export function ItemCard({ l }: { l: ListingDto }) {
  const { L } = useLang();
  const { me } = useAuth();
  const requireLogin = useLoginGate();
  const ago = useAgo();
  const { busy, run } = useAction();
  const [favorite, setFavorite] = useState(l.isFavorited);
  const [interestCount, setInterestCount] = useState(l.interestCount);
  useEffect(() => { setFavorite(l.isFavorited); setInterestCount(l.interestCount); }, [l.isFavorited, l.interestCount]);
  const toggleFavorite = () => void run(async () => {
    const result = await api<{ isFavorited: boolean; interestCount: number }>(`/listings/${l.id}/favorite`, favorite ? { method: 'DELETE' } : { method: 'PUT' });
    setFavorite(result.isFavorited);
    setInterestCount(result.interestCount);
  }, favorite ? L('นำออกจากรายการถูกใจแล้ว', 'Removed from favorites') : L('บันทึกในรายการถูกใจแล้ว', 'Added to favorites')).catch(() => undefined);
  return (
    <div className="market-card-wrap">
      <Link className="card" to={`/market/item/${l.id}`}>
        <img src={l.photoUrls[0] ? apiUrl(l.photoUrls[0]) : art('box', '#2f6fde')} alt="" />
        <div className="b">
          <div className="price">{formatBaht(l.priceSatang)}</div>
          <h3>{l.title}</h3>
          <div className="market-card-footer">
            <div className="meta market-age">{ago(l.createdAt)}{interestCount > 0 && <> · {interestCount} {L('คนสนใจ', 'interested')}</>}</div>
            {l.kind === 'preorder' && <span className="preb">{L('พรีออเดอร์', 'Pre-order')}</span>}
          </div>
        </div>
      </Link>
      {me?.id !== l.seller.id && <button type="button" className={`market-favorite ${favorite ? 'on' : ''}`} aria-label={favorite ? L('นำออกจากรายการถูกใจ', 'Remove from favorites') : L('บันทึกเป็นรายการถูกใจ', 'Save to favorites')} aria-pressed={favorite} disabled={busy} onClick={() => { if (requireLogin()) toggleFavorite(); }}><Ic n={favorite ? 'heartF' : 'heart'} /></button>}
    </div>
  );
}

/** Food shop card with three dishes, for the home strip (prototype `.fs`). */
function FoodShopCard({ s }: { s: ShopCardDto }) {
  const pic = s.photoUrl ?? s.topItems[0]?.photoUrl ?? null;
  return (
    <Link className="home-food-card" to={`/shop/${s.id}`}>
      <img className="home-food-photo" src={pic ? apiUrl(pic) : art('dish', '#e8792f')} alt="" />
      <h3>{s.name}</h3>
      <div className="meta">
        <span className="stars">★</span> {s.rating ? s.rating.avg.toFixed(1) : 'ใหม่'} · {s.category}
      </div>
    </Link>
  );
}

/** Grey stand-ins for the home rows, shaped like FoodShopCard, ItemCard and the trending list. */
function HomeShopsSkeleton() {
  return <>
    <div className="hm" aria-hidden="true"><i className="sk sk-hm" /><i className="sk sk-hm" /></div>
    <div className="strip hs sk-strip" aria-hidden="true">
      {[0, 1, 2].map((i) => <div className="home-food-card" key={i}><i className="sk home-food-photo" /><i className="sk sk-line" /><i className="sk sk-line short" /></div>)}
    </div>
  </>;
}
function HomeItemsSkeleton() {
  return <div className="strip hi sk-strip" aria-hidden="true">
    {[0, 1, 2].map((i) => <div className="card" key={i}><i className="sk sk-img" /><div className="b"><i className="sk sk-line price" /><i className="sk sk-line" /><i className="sk sk-line short" /></div></div>)}
  </div>;
}

/** หน้าแรกของแอป: four small category buttons, then one side-swipe row per category. */
export function HomePage() {
  const { me } = useAuth();
  const { L, lang } = useLang();
  const [installBannerDismissed, setInstallBannerDismissed] = useState(() => {
    try { return localStorage.getItem('install-banner-dismissed') === '1'; }
    catch { return false; }
  });
  function dismissInstallBanner() {
    setInstallBannerDismissed(true);
    try { localStorage.setItem('install-banner-dismissed', '1'); } catch { /* Storage may be unavailable. */ }
  }
  const nav = useNavigate();
  const [hm, setHm] = useState<'now' | 'round'>('now');
  const [q, setQ] = useState('');
  const shops = useApi<ShopCardDto[]>('/shops', { pollMs: 60_000 });
  const listings = useApi<ListingDto[]>('/listings');
  const posts = useApi<PostCardDto[]>('/posts?sort=hot&limit=3');
  const active = useApi<Paged<OrderDto>>(me ? '/orders?scope=buyer&tab=active&pageSize=10' : null, { pollMs: 20_000 });

  const all = shops.data ?? [];
  const nNow = all.filter((s) => s.mode === 'now' && s.orderable).length;
  const nPre = all.filter((s) => s.mode === 'round' && s.openRound).length;
  const sh = all.filter((s) => (hm === 'now' ? s.mode === 'now' && s.status !== 'paused' : s.mode === 'round' && s.openRound));
  const items = [...(listings.data ?? []).filter((l) => l.kind === 'preorder'), ...(listings.data ?? []).filter((l) => l.kind === 'used')];
  // The rows below the category tiles wait as skeletons until every list is in and the first cards'
  // photos are decoded, then appear together.
  const fetched = (r: { data: unknown; error: string | null }) => !!(r.data || r.error);
  const firstPhotos = fetched(shops) && fetched(listings) && fetched(posts)
    ? [...sh.slice(0, 4).map((s) => s.photoUrl ?? s.topItems[0]?.photoUrl), ...items.slice(0, 4).map((l) => l.photoUrls[0])].filter((u): u is string => !!u).map(apiUrl)
    : null;
  const ready = useImagesReady(firstPhotos);
  // Seller work waiting in each section, the same numbers as the ร้านฉัน tab inside that section.
  const foodSales = useNewSalesCount('food');
  const marketSales = useNewSalesCount('market');
  const sellerTodo: Partial<Record<string, number>> = { food: foodSales, market: marketSales };
  const qt = [
    ['/food', 'food', 't1', L('อาหาร', 'Food')],
    ['/market', 'market', 't2', L('ซื้อขาย', 'Buy & sell')],
    ['/svc', 'svc', 't3', L('บริการ', 'Services')],
    ['/board', 'com', 't4', L('กระทู้', 'Community')],
  ] as const;
  /** Home rows show the first few; the rest live on each section's own page. */
  const HOME_SHOPS = 10;
  const HOME_ITEMS = 10;
  const seeAll = (to: string, rest: string) => (
    <Link className="home-seeall" to={to}>
      <span aria-hidden="true">→</span>
      <b>{L('ดูทั้งหมด', 'See all')}</b>
      <small>{rest}</small>
    </Link>
  );
  const more = (to: string) => <button className="home-more" aria-label={L('ดูทั้งหมด', 'See all')} onClick={() => nav(to)}>→</button>;

  return (
    <Ix>
      <div className="home-page">
      <header className="top">
        <div className="r">
          <div className="home-brand">
            <div className="logo">{L('ตลาดลูกบ้าน', 'Talat Luk Baan')}</div>
            <small>Life Sathorn Sierra Condo</small>
          </div>
          <div className="home-header-actions">
            {!me ? <Link className="btn y sm" to="/login" state={{ from: '/' }}>{L('เข้าสู่ระบบ', 'Sign in')}</Link> :
            <BellLink />}
          </div>
        </div>
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <Ic n="search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('ค้นหาอาหาร ของ บริการ กระทู้', 'Search food, items, services, posts')} aria-label="search" />
          {q && <button type="button" className="search-clear" aria-label={L('ล้างคำค้นหา', 'Clear search')} onClick={() => setQ('')}>×</button>}
        </form>
      </header>
      <ActiveBanner orders={active.data?.items ?? []} />
      {me && <UnreadChatsCard />}
      {me && !installBannerDismissed && <InstallApp lang={lang} variant="banner" onDismiss={dismissInstallBanner} />}
      <nav className="qt" aria-label={L('หมวด', 'Categories')}>
        {qt.map(([to, k, c, t]) => (
          <button
            key={to}
            className={c}
            disabled={k === 'svc'}
            onClick={() => nav(to)}
            aria-label={sellerTodo[k] ? `${t} (${L(`ร้านของคุณมี ${sellerTodo[k]} ออเดอร์ต้องจัดการ`, `${sellerTodo[k]} shop orders to handle`)})` : undefined}
          >
            <TileArt k={k} />
            <span>{t}{k === 'svc' && <small>Coming Soon</small>}</span>
            {!!sellerTodo[k] && <i className="qt-bdg" aria-hidden="true">{sellerTodo[k]! > 9 ? '9+' : sellerTodo[k]}</i>}
          </button>
        ))}
      </nav>

      <section className="sec">
        <h2>
          {L('ร้านอาหารในคอนโด', 'Condo restaurants')}
          {more('/food')}
        </h2>
        {!ready ? <HomeShopsSkeleton /> : <div className="reveal">
        <div className="hm">
          <button className={hm === 'now' ? 'on' : ''} onClick={() => setHm('now')}>
            <b>{L('สั่งได้เลย', 'Order now')}</b>
            <small>
              {L('ทำทันที', 'Now')} {nNow} {L('ร้าน', 'shops')}
            </small>
          </button>
          <button className={hm === 'round' ? 'on' : ''} onClick={() => setHm('round')}>
            <b>{L('พรีออเดอร์ รอบส่ง', 'Pre-order rounds')}</b>
            <small>
              {L('สั่งล่วงหน้า', 'Ahead')} {nPre} {L('ร้าน', 'shops')}
            </small>
          </button>
        </div>
        <div className="strip hs">
          {sh.slice(0, HOME_SHOPS).map((s) => (
            <FoodShopCard key={s.id} s={s} />
          ))}
          {sh.length > HOME_SHOPS && seeAll('/food', L(`อีก ${sh.length - HOME_SHOPS} ร้าน`, `${sh.length - HOME_SHOPS} more shops`))}
          {shops.data && !sh.length && <p className="hint">{L('ยังไม่มีร้านในแบบนี้', 'No shops here yet')}</p>}
        </div>
        </div>}
      </section>

      <section className="sec">
        <h2>
          {L('ซื้อขาย', 'Buy & sell')}
          {more('/market')}
        </h2>
        {!ready ? <HomeItemsSkeleton /> : <div className="strip hi reveal">
          {items.slice(0, HOME_ITEMS).map((l) => (
            <ItemCard key={l.id} l={l} />
          ))}
          {items.length > HOME_ITEMS && seeAll('/market', L(`อีก ${items.length - HOME_ITEMS} ชิ้น`, `${items.length - HOME_ITEMS} more items`))}
          {listings.data && !items.length && <p className="hint">{L('ยังไม่มีของลงขาย', 'Nothing listed yet')}</p>}
        </div>}
      </section>

      <section className="sec">
        <h2 className="home-trending-heading">
          <Link to="/board">{L('กระทู้มาแรงในคอนโด', 'Trending posts')} <Ic n="chev" /></Link>
        </h2>
        <div className="home-trending-list">
          {!ready && [0, 1, 2].map((i) => <i className="sk sk-line" key={i} aria-hidden="true" />)}
          {ready && (posts.data ?? []).map((p) => (
            <Link className="home-trending-post" key={p.id} to={`/board/${p.id}`}>
              <span aria-hidden="true">🔥</span>
              <span className="home-trending-title">{p.title}</span>
              <span className="home-trending-comments" aria-label={`${p.comments} ${L('ความคิดเห็น', 'comments')}`}><Ic n="cmt" /> {p.comments}</span>
            </Link>
          ))}
          {ready && posts.data && !posts.data.length && <p className="hint">{L('ยังไม่มีกระทู้', 'No posts yet')}</p>}
        </div>
      </section>
      <MainFooter />
      </div>
    </Ix>
  );
}

/** "You have new messages" on the home page, so a buyer's question is not missed. */
function UnreadChatsCard() {
  const { L } = useLang();
  const u = useUnreadChats();
  const total = u.food + u.market + u.service;
  if (!total) return null;
  // Go straight to the section with messages; the busiest one when there are several.
  const to = u.market >= u.food && u.market >= u.service ? '/market/chat' : u.food >= u.service ? '/food/chat' : '/svc/chat';
  return (
    <Link className="box unread-chats" to={to}>
      <Ic n="chat" />
      <span>
        <b>{L(`มีข้อความใหม่ ${total} ข้อความ`, `${total} new message${total > 1 ? 's' : ''}`)}</b>
        <small>{[u.food && L(`อาหาร ${u.food}`, `Food ${u.food}`), u.market && L(`ตลาด ${u.market}`, `Market ${u.market}`), u.service && L(`บริการ ${u.service}`, `Services ${u.service}`)].filter(Boolean).join(' · ')}</small>
      </span>
      <em>{L('เปิดอ่าน', 'Open')} ›</em>
    </Link>
  );
}
