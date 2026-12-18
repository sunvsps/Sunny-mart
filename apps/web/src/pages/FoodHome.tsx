import { shopKinds, type OrderDto, type Paged, type ShopCardDto } from '@sunnymart/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ModeList, ShopResults } from '../components/cards';
import { IconBack, IconSearch } from '../components/icons';
import { BellLink, ErrorBox, ShopListSkeleton } from '../components/ui';
import { apiUrl } from '../lib/api';
import { useApi, useImagesReady } from '../lib/hooks';
import { ActiveBanner } from './Home';

import { useLang } from '../lib/lang';

const KINDS = [
  ['all', 'ทั้งหมด'],
  ['food', 'อาหาร'],
  ['dessert', 'ของหวาน'],
  ['drink', 'เครื่องดื่ม'],
] as const;
const KIND_TH = { food: 'อาหาร', dessert: 'ขนม/เบเกอรี่', drink: 'เครื่องดื่ม' } as const;

/** อาหาร home (prototype food.html `vHome`): search, kind chips, order-now / pre-order tabs. */
export function FoodHomePage() {
  const { L } = useLang();
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [k, setK] = useState<(typeof KINDS)[number][0]>('all');
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const shops = useApi<ShopCardDto[]>(`/shops${dq ? `?q=${encodeURIComponent(dq)}` : ''}`, { pollMs: 60_000, quiet: true });
  const active = useApi<Paged<OrderDto>>('/orders?scope=buyer&tab=active&kind=food&pageSize=10', { pollMs: 20_000 });
  const ss = (shops.data ?? []).filter((s) => k === 'all' || shopKinds(s.category).includes(KIND_TH[k]));
  // Keep the skeleton until the first shop cards' photos are decoded, so pictures and text appear together.
  const firstPhotos = shops.data || shops.error
    ? ss.filter((s) => s.mode === 'now').slice(0, 3).flatMap((s) => [s.photoUrl ?? s.topItems[0]?.photoUrl, ...s.topItems.map((i) => i.photoUrl)]).filter((u): u is string => !!u).map(apiUrl)
    : null;
  const ready = useImagesReady(firstPhotos);
  return (
    <>
      <div className="bar foodbar">
        <Link className="ib" to="/" aria-label="กลับหน้าแรกของแอป">
          <IconBack />
        </Link>
        <h2>{L('อาหาร', 'Food')}</h2>
        <div className="fsearch">
          <IconSearch />
          <input type="search" placeholder={L('สั่งอะไรดี?', 'Search food & drinks')} value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาร้านหรือเมนู" />
        </div>
        <BellLink />
      </div>
      <ActiveBanner orders={active.data?.items ?? []} />
      <div className="chips" style={{ paddingTop: 2 }}>
        {KINDS.map(([v, t]) => (
          <button key={v} className={`chip ${k === v ? 'on' : ''}`} onClick={() => setK(v)}>
            {L(t, { all: 'All', food: 'Food', dessert: 'Desserts', drink: 'Drinks' }[v])}
          </button>
        ))}
      </div>
      <div className="sec">
        {shops.error && <ErrorBox message={shops.error} onRetry={shops.reload} />}
        {shops.loading || !ready ? <ShopListSkeleton /> : shops.error ? null : <div className="reveal">{dq ? <ShopResults q={dq} shops={ss} /> : ss.length ? <ModeList shops={ss} /> : <div className="empty">{L('ยังไม่มีร้านในหมวดนี้', 'No shops in this category')}</div>}</div>}
      </div>
    </>
  );
}
