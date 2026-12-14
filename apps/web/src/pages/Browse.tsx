import { type ListingDto, type ShopCardDto } from '@sunnymart/shared';
import { useEffect, useState } from 'react';
import { PostRow, ProviderRow, type PostCardDto, type ProviderCardDto } from '../ix/cards';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ListingCard, ModeList, ShopCard, ShopResults, isSnack } from '../components/cards';
import { IconBack, IconSearch } from '../components/icons';
import { Loading, TopBar } from '../components/ui';
import { useApi } from '../lib/hooks';

const TITLE: Record<string, string> = { food: 'ร้านอาหาร', snack: 'ขนม & เบเกอรี่', used: 'เฟอร์นิเจอร์ & ของใช้', pre: 'พรีออเดอร์ / ฝากหิ้ว' };
const POPULAR: Record<string, string[]> = {
  food: ['กะเพรา', 'ข้าวมันไก่', 'ส้มตำ', 'ชาไทย'],
  snack: ['บราวนี่', 'คุกกี้', 'เค้ก', 'ขนมปัง'],
  used: ['โซฟา', 'โต๊ะ', 'ชั้นวาง', 'พัดลม', 'จักรยาน'],
  pre: ['ญี่ปุ่น', 'เกาหลี', 'ขนมปัง'],
};

function useDebounced(v: string, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d.trim();
}

/** Category page from the home tiles (prototype `vSect`). */
export function BrowsePage() {
  const { kind = 'food' } = useParams();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const isShop = kind === 'food' || kind === 'snack';
  const qs = dq ? `q=${encodeURIComponent(dq)}` : '';
  const shops = useApi<ShopCardDto[]>(isShop ? `/shops?${qs}` : null);
  const listings = useApi<ListingDto[]>(isShop ? null : `/listings?kind=${kind === 'pre' ? 'preorder' : 'used'}&${qs}`);
  const ss = (shops.data ?? []).filter((s) => (kind === 'snack' ? isSnack(s) : !isSnack(s)));
  const ph = kind === 'used' ? 'หาเฟอร์นิเจอร์ ของใช้' : kind === 'pre' ? 'หาของฝากหิ้ว พรีออเดอร์' : 'สั่งอะไรดี?';

  return (
    <>
      <TopBar title={TITLE[kind] ?? ''} />
      <div className="fsearch">
        <IconSearch />
        <input type="search" placeholder={ph} value={q} onChange={(e) => setQ(e.target.value)} aria-label={ph} />
      </div>
      {!dq && (
        <div className="chips" style={{ paddingTop: 2 }}>
          {(POPULAR[kind] ?? []).map((t) => (
            <button key={t} className="chip" onClick={() => setQ(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="sec">
        {isShop ? (
          shops.loading && !shops.data ? (
            <Loading />
          ) : dq ? (
            <ShopResults q={dq} shops={ss} />
          ) : kind === 'food' ? (
            <ModeList shops={ss} />
          ) : ss.length ? (
            ss.map((s) => <ShopCard key={s.id} shop={s} />)
          ) : (
            <div className="empty">ยังไม่มีร้าน</div>
          )
        ) : listings.loading && !listings.data ? (
          <Loading />
        ) : (
          <>
            {dq && <p className="meta" style={{ margin: '4px 0 12px' }}>พบ {listings.data?.length ?? 0} รายการ</p>}
            {listings.data?.length ? (
              <div className="grid">
                {listings.data.map((l) => (
                  <ListingCard key={l.id} l={l} />
                ))}
              </div>
            ) : (
              <div className="empty">{dq ? `ไม่พบ “${dq}” ลองคำอื่นดูครับ` : 'ยังไม่มีของลงขาย'}</div>
            )}
          </>
        )}
      </div>
    </>
  );
}

const RECENT_KEY = 'sm.recent';

/** Full-screen search (prototype `vSearch`). */
export function SearchPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const providers = useApi<ProviderCardDto[]>('/services');
  const posts = useApi<PostCardDto[]>('/posts');
  const dq = useDebounced(q);
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[]);
  const shops = useApi<ShopCardDto[]>(dq ? `/shops?q=${encodeURIComponent(dq)}` : null);
  const listings = useApi<ListingDto[]>(dq ? `/listings?q=${encodeURIComponent(dq)}` : null);
  useEffect(() => {
    if (!dq) return;
    const next = [dq, ...recent.filter((r) => r !== dq)].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    const t = setTimeout(() => setRecent(next), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);
  const ss = (shops.data ?? []).filter((s) => !open || s.orderable);

  return (
    <>
      <div className="sbar2">
        <button className="ib" aria-label="กลับ" onClick={() => nav(-1)}>
          <IconBack />
        </button>
        <div className="sbox">
          <IconSearch />
          <input type="search" placeholder="สั่งอะไรดี?" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" autoComplete="off" autoFocus />
        </div>
      </div>
      <div className="chips" style={{ paddingTop: 6 }}>
        <button className={`chip ${open ? 'on' : ''}`} onClick={() => setOpen(!open)}>
          เปิดอยู่ตอนนี้
        </button>
      </div>
      {dq ? (
        <div className="sec">
          <div className="ix">
            {providers.data?.filter(p => [p.name, p.description, ...p.packages.map(x => x.name)].join(' ').toLowerCase().includes(dq.toLowerCase())).map(p => <ProviderRow key={p.id} p={p} />)}
            {posts.data?.filter(p => (p.title + ' ' + p.body).toLowerCase().includes(dq.toLowerCase())).map(p => <PostRow key={p.id} p={p} />)}
          </div>
          {shops.loading && !shops.data ? <Loading /> : <ShopResults q={dq} shops={ss} />}
          {!!listings.data?.length && (
            <>
              <h2>เฟอร์นิเจอร์ ของใช้ และพรีออเดอร์</h2>
              <div className="grid">
                {listings.data.map((l) => (
                  <ListingCard key={l.id} l={l} />
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="sec">
          <h2>ค้นหายอดนิยม</h2>
          <div className="chips2">
            {['ข้าวมันไก่', 'กะเพรา', 'ส้มตำ', 'ไก่ย่าง', 'ชาไทย', 'บราวนี่', 'โซฟา', 'จักรยาน'].map((t) => (
              <button key={t} className="chip" onClick={() => setQ(t)}>
                {t}
              </button>
            ))}
          </div>
          {!!recent.length && (
            <>
              <h2>ค้นหาล่าสุด</h2>
              <div className="chips2">
                {recent.map((t) => (
                  <button key={t} className="chip" onClick={() => setQ(t)}>
                    {t}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
