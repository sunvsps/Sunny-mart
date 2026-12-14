import { formatBaht, formatThaiTime, type ListingDto, type ShopCardDto } from '@sunnymart/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { useLang } from '../lib/lang';
import foodIcon from './categories/food.webp';
import marketIcon from './categories/market.webp';
import servicesIcon from './categories/services.webp';
import communityIcon from './categories/community.webp';
import { Ic, art } from './icons';
import { Footer, Ix, MAIN_NAV, useAgo } from './kit';
import { PostRow, ProviderRow, type PostCardDto, type ProviderCardDto } from './cards';

/** Marketplace card (prototype `itemCard`). */
export function ItemCard({ l }: { l: ListingDto }) {
  const { L } = useLang();
  const ago = useAgo();
  return (
    <Link className="card" to={`/market/item/${l.id}`}>
      <img src={l.photoUrls[0] ? apiUrl(l.photoUrls[0]) : art('box', '#2f6fde')} alt="" />
      <div className="b">
        {l.kind === 'preorder' && <span className="preb">{L('พรีออเดอร์', 'Pre-order')}</span>}
        <div className="price">{formatBaht(l.priceSatang)}</div>
        <h3>{l.title}</h3>
        <div className="meta">
          {L('ตึก ', 'Bldg ')}
          {l.seller.room.slice(0, 1)} · {ago(l.createdAt)}
        </div>
      </div>
    </Link>
  );
}

/** Food shop card with three dishes, for the home strip (prototype `.fs`). */
function FoodShopCard({ s }: { s: ShopCardDto }) {
  const { L } = useLang();
  const pic = s.photoUrl ?? s.topItems[0]?.photoUrl ?? null;
  return (
    <div className="box fs">
      <Link className="seller" to={`/shop/${s.id}`}>
        <img src={pic ? apiUrl(pic) : art('dish', '#e8792f')} alt="" />
        <div>
          <h3>{s.name}</h3>
          <div className="meta">
            {s.rating && (
              <>
                <span className="stars">
                  <Ic n="star" />
                </span>
                {s.rating.avg} ({s.rating.count}) ·{' '}
              </>
            )}
            {L('ห้อง', 'Rm')} {s.ownerRoom}
          </div>
          <div className="meta">
            {s.orderable ? <b style={{ color: 'var(--ok)' }}>{L('เปิดอยู่', 'Open')}</b> : <b style={{ color: 'var(--acc)' }}>{L('ปิดอยู่', 'Closed')}</b>} · {s.menuCount} {L('เมนู', 'items')}
          </div>
          <span className="pill">
            {s.mode === 'round'
              ? s.openRound
                ? `${L('ปิดรับ', 'Closes')} ${formatThaiTime(s.openRound.cutAt)} · ${L('ส่ง', 'Delivery')} ${formatThaiTime(s.openRound.deliverAt)}`
                : L('ยังไม่เปิดรอบ', 'No open round')
              : L('สั่งได้เลย', 'Order now')}
          </span>
        </div>
      </Link>
      <div className="fm">
        {s.topItems.slice(0, 3).map((m) => (
          <Link key={m.id} to={`/shop/${s.id}`}>
            <img src={apiUrl(m.photoUrl)} alt="" />
            <span>{m.name}</span>
            <b>{formatBaht(m.priceSatang)}</b>
          </Link>
        ))}
      </div>
    </div>
  );
}

/** หน้าแรกของแอป: four small category buttons, then one side-swipe row per category. */
export function HomePage() {
  const { me } = useAuth();
  const { L, lang, setLang } = useLang();
  const nav = useNavigate();
  const [hm, setHm] = useState<'now' | 'round'>('now');
  const [q, setQ] = useState('');
  const shops = useApi<ShopCardDto[]>('/shops', { pollMs: 60_000 });
  const listings = useApi<ListingDto[]>('/listings');
  const provs = useApi<ProviderCardDto[]>('/services');
  const posts = useApi<PostCardDto[]>('/posts?sort=hot&limit=3');

  const all = shops.data ?? [];
  const nNow = all.filter((s) => s.mode === 'now' && s.orderable).length;
  const nPre = all.filter((s) => s.mode === 'round' && s.openRound).length;
  const sh = all.filter((s) => (hm === 'now' ? s.mode === 'now' && s.status !== 'paused' : s.mode === 'round' && s.openRound));
  const items = [...(listings.data ?? []).filter((l) => l.kind === 'preorder'), ...(listings.data ?? []).filter((l) => l.kind === 'used')];
  const qt = [
    ['/food', foodIcon, 't1', L('อาหารในคอนโด', 'Food')],
    ['/market', marketIcon, 't2', L('ซื้อขาย', 'Buy & sell')],
    ['/svc', servicesIcon, 't3', L('บริการ', 'Services')],
    ['/board', communityIcon, 't4', L('กระทู้', 'Board')],
  ] as const;
  const more = (to: string) => <button onClick={() => nav(to)}>{L('ดูทั้งหมด', 'See all')}</button>;

  return (
    <Ix>
      <header className="top">
        <div className="r">
          <div className="logo">{L('ตลาดลูกบ้าน', 'Talad Lukbaan')}</div>
          <div className="lang" role="group" aria-label="Language">
            <button className={lang === 'th' ? 'on' : ''} onClick={() => setLang('th')}>
              TH
            </button>
            <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>
              EN
            </button>
          </div>
        </div>
        <p>{L('ซื้อขายกับเพื่อนบ้านในคอนโดเดียวกัน', 'Buy and sell with neighbours in your condo')}</p>
        <span className="condo">
          <Ic n="pin" />
          Life Sathorn Sierra · {L('ห้อง', 'Room')} {me?.room}
        </span>
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <Ic n="search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('ค้นหาอาหาร ของ บริการ กระทู้', 'Search food, items, services, posts')} aria-label="search" />
        </form>
      </header>
      <nav className="qt" aria-label={L('หมวด', 'Categories')}>
        {qt.map(([to, icon, c, t]) => (
          <button key={to} className={c} onClick={() => nav(to)}>
            <img src={icon} alt="" width="52" height="52" />
            <span>{t}</span>
          </button>
        ))}
      </nav>

      <section className="sec">
        <h2>
          {L('ร้านอาหารในคอนโด', 'Food in the condo')}
          {more('/food')}
        </h2>
        <div className="hm">
          <button className={hm === 'now' ? 'on' : ''} onClick={() => setHm('now')}>
            <b>{L('สั่งได้เลย', 'Order now')}</b>
            <small>
              {L('ทำทันที ได้ของใน 20-45 นาที', 'Ready in 20-45 min')} · {nNow} {L('ร้าน', 'shops')}
            </small>
          </button>
          <button className={hm === 'round' ? 'on' : ''} onClick={() => setHm('round')}>
            <b>{L('พรีออเดอร์ รอบส่ง', 'Pre-order rounds')}</b>
            <small>
              {L('สั่งล่วงหน้า ส่งตามเวลา', 'Order ahead, set delivery')} · {nPre} {L('ร้าน', 'shops')}
            </small>
          </button>
        </div>
        <div className="strip hs">
          {sh.map((s) => (
            <FoodShopCard key={s.id} s={s} />
          ))}
          {shops.data && !sh.length && <p className="hint">{L('ยังไม่มีร้านในแบบนี้', 'No shops here yet')}</p>}
        </div>
      </section>

      <section className="sec">
        <h2>
          {L('ซื้อขาย', 'Buy & sell')}
          {more('/market')}
        </h2>
        <div className="strip hi">
          {items.map((l) => (
            <ItemCard key={l.id} l={l} />
          ))}
          {listings.data && !items.length && <p className="hint">{L('ยังไม่มีของลงขาย', 'Nothing listed yet')}</p>}
        </div>
      </section>

      <section className="sec">
        <h2>
          {L('บริการ', 'Services')}
          {more('/svc')}
        </h2>
        <div className="strip">
          {(provs.data ?? []).map((p) => (
            <ProviderRow key={p.id} p={p} />
          ))}
          {provs.data && !provs.data.length && <p className="hint">{L('ยังไม่มีผู้ให้บริการ', 'No providers yet')}</p>}
        </div>
      </section>

      <section className="sec">
        <h2>
          {L('กระทู้มาแรงในคอนโด', 'Trending posts')}
          {more('/board')}
        </h2>
        <div className="strip hp">
          {(posts.data ?? []).map((p) => (
            <PostRow key={p.id} p={p} />
          ))}
          {posts.data && !posts.data.length && <p className="hint">{L('ยังไม่มีกระทู้', 'No posts yet')}</p>}
        </div>
      </section>
      <Footer items={MAIN_NAV} />
    </Ix>
  );
}
