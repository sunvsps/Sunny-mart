// Local design preview. All data and actions stay in this browser session.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IconNeighbourhood } from './components/icons';
import { Ic, TileArt } from './ix/icons';
import './styles.css';
import './main.css';
import './green-theme.css';

type Category = 'food' | 'market' | 'svc' | 'com';
type Entry = { id: string; category: Category; name: string; meta: string; image?: string; price?: number; preorder?: boolean };
const categories = [
  ['food', 't1', 'อาหาร'],
  ['market', 't2', 'ซื้อขาย'],
  ['svc', 't3', 'บริการ'],
  ['com', 't4', 'กระทู้'],
] as const;
const entries: Entry[] = [
  { id: 'coffee', category: 'food', name: 'กาแฟบ้านเพื่อน', meta: '4.8 · เครื่องดื่ม', image: 'coffee.jpg', price: 65 },
  { id: 'noodles', category: 'food', name: 'ครัวลูกบ้าน', meta: '4.9 · อาหารตามสั่ง', image: 'noodles.jpg', price: 80 },
  { id: 'rice', category: 'food', name: 'ข้าวกล่องรอบเที่ยง', meta: 'พรีออเดอร์ · ส่งรอบเที่ยง', image: 'rice.jpg', price: 75, preorder: true },
  { id: 'lamp', category: 'market', name: 'โคมไฟตั้งโต๊ะ', meta: 'นัดรับที่ล็อบบี้', image: 'market-lamp.svg', price: 250 },
  { id: 'chair', category: 'market', name: 'เก้าอี้ไม้', meta: 'สภาพดี · รับที่ตึก A', image: 'market-chair.svg', price: 350 },
  { id: 'plant', category: 'market', name: 'กระถางเซรามิก', meta: 'รับที่ตึก B', image: 'market-pot.svg', price: 90 },
  { id: 'clean', category: 'svc', name: 'บริการทำความสะอาดห้อง', meta: 'บริการตัวอย่าง', price: 300 },
  { id: 'plants', category: 'svc', name: 'รับดูแลต้นไม้', meta: 'บริการตัวอย่าง', price: 150 },
  { id: 'parcel', category: 'com', name: 'พัสดุรับได้ที่ล็อบบี้กี่โมงครับ', meta: 'กระทู้ตัวอย่าง · 3 ความคิดเห็น' },
  { id: 'garden', category: 'com', name: 'แนะนำร้านกาแฟใกล้คอนโด', meta: 'กระทู้ตัวอย่าง · 5 ความคิดเห็น' },
];
const currentRoute = () => window.location.hash.slice(1) || '/';
const go = (route: string) => { window.location.hash = route; };
const labelFor = (category: Category) => categories.find(([key]) => key === category)![2];
function EntryCard({ entry }: { entry: Entry }) {
  return (
    <a className={entry.category === 'food' ? 'home-food-card' : 'card preview-entry'} href={`#/item/${entry.id}`}>
      {entry.image ? <img className={entry.category === 'food' ? 'home-food-photo' : ''} src={`/demo-images/${entry.image}`} alt="" /> :
        <div className="preview-placeholder"><TileArt k={entry.category} /></div>}
      <div className={entry.category === 'food' ? '' : 'b'}>
        <h3>{entry.name}</h3>
        <div className="meta">{entry.meta}</div>
        {entry.price != null && <strong className="price">฿{entry.price}</strong>}
      </div>
    </a>
  );
}
function Preview() {
  const [route, setRoute] = useState(currentRoute);
  const [mode, setMode] = useState<'now' | 'pre'>('now');
  const [query, setQuery] = useState('');
  const [orders, setOrders] = useState<Entry[]>([]);
  useEffect(() => {
    const changed = () => {
      const next = currentRoute();
      setRoute(next);
      if (next !== '/search') setQuery('');
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const category = categories.find(([key]) => route === `/category/${key}`)?.[0];
  const selected = route.startsWith('/item/') ? entries.find(e => e.id === route.slice(6)) : undefined;
  const search = route === '/search';
  const home = route === '/';
  const food = entries.filter(e => e.category === 'food' && Boolean(e.preorder) === (mode === 'pre'));
  const results = entries.filter(e => (e.name + e.meta + labelFor(e.category)).toLowerCase().includes(query.toLowerCase().trim()));
  const showCards = (list: Entry[]) => list.length ? <div className="preview-grid">{list.map((e, index) => <EntryCard key={`${e.id}-${index}`} entry={e} />)}</div> : <p className="hint">ยังไม่มีรายการ</p>;
  const section = (title: string, cat: Category, list: Entry[]) => (
    <section className="sec">
      <h2>{title}<a className="preview-more" aria-label={`ดูทั้งหมด ${labelFor(cat)}`} href={`#/category/${cat}`}>→</a></h2>
      <div className={cat === 'food' ? 'strip hs' : 'strip hi'}>{list.map(e => <EntryCard key={e.id} entry={e} />)}</div>
    </section>
  );
  function addOrder(entry: Entry) {
    setOrders(old => [...old, entry]);
    go('/orders');
  }
  return (
    <div id="app">
      <div className="ix">
        <div className="home-page">
          {home ? <>
            <header className="top">
              <div className="r"><div className="home-brand"><IconNeighbourhood /><div className="logo">ตลาดลูกบ้าน</div><small>Life Sathorn Sierra Condo</small></div></div>
              <form className="search" onSubmit={e => { e.preventDefault(); go('/search'); }}>
                <Ic n="search" /><input aria-label="ค้นหา" placeholder="ค้นหาอาหาร ของ บริการ กระทู้" value={query} onChange={e => setQuery(e.target.value)} /><button className="preview-search-submit" type="submit">ค้นหา</button>
              </form>
            </header>
            <nav className="qt" aria-label="หมวดหมู่">
              {categories.map(([kind, color, label]) => <button className={color} key={kind} onClick={() => go(`/category/${kind}`)}><TileArt k={kind} /><span>{label}</span></button>)}
            </nav>
            <section className="sec">
              <h2>ร้านอาหารในคอนโด<a className="preview-more" href="#/category/food" aria-label="ดูร้านอาหารทั้งหมด">→</a></h2>
              <div className="hm">
                <button className={mode === 'now' ? 'on' : ''} onClick={() => setMode('now')}><b>สั่งได้เลย</b><small>ทำทันที ได้ของใน 20-45 นาที</small></button>
                <button className={mode === 'pre' ? 'on' : ''} onClick={() => setMode('pre')}><b>พรีออเดอร์ รอบส่ง</b><small>สั่งล่วงหน้า ส่งตามเวลา</small></button>
              </div>
              <div className="strip hs">{food.map(e => <EntryCard key={e.id} entry={e} />)}</div>
            </section>
            {section('ซื้อขาย', 'market', entries.filter(e => e.category === 'market'))}
            {section('บริการ', 'svc', entries.filter(e => e.category === 'svc'))}
            {section('กระทู้', 'com', entries.filter(e => e.category === 'com'))}
          </> : <>
            <header className="bar">
              <button className="ib" aria-label="กลับหน้าแรก" onClick={() => go('/')}><Ic n="back" /></button>
              <h2>{category ? labelFor(category) : selected?.name ?? (search ? 'ค้นหา' : route === '/orders' ? 'รายการตัวอย่าง' : route === '/me' ? 'ฉัน' : 'ไม่พบรายการ')}</h2>
            </header>
            <div className="section-body">
              {category && showCards(entries.filter(e => e.category === category))}
              {search && <><input autoFocus aria-label="ค้นหารายการ" placeholder="พิมพ์คำค้นหา" value={query} onChange={e => setQuery(e.target.value)} />{showCards(results)}</>}
              {selected && <article className="box preview-detail">
                {selected.image && <img src={`/demo-images/${selected.image}`} alt="" />}
                <h2>{selected.name}</h2><p>{selected.meta}</p>
                {selected.price != null && <><strong className="price">฿{selected.price}</strong><button className="btn y" onClick={() => addOrder(selected)}>เพิ่มในรายการตัวอย่าง</button></>}
                {selected.category === 'com' && <p>นี่คือตัวอย่างหน้ากระทู้สำหรับดูธีมสี</p>}
              </article>}
              {route === '/orders' && (orders.length ? showCards(orders) : <p className="hint">ยังไม่มีรายการตัวอย่าง ลองเลือกอาหารหรือสินค้าในหน้าแรก</p>)}
              {route === '/me' && <><div className="box"><h2>โปรไฟล์ตัวอย่าง</h2><p>หน้านี้ใช้ดูธีมสีโดยไม่ต้องเข้าสู่ระบบ</p></div><a className="btn y" href="./">ไปยังแอปจริง / เข้าสู่ระบบ</a></>}
            </div>
          </>}
          <nav className="nav" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }} aria-label="เมนูหลัก">
            {([['/', 'home', 'หน้าแรก'], ['/orders', 'list', 'รายการ'], ['/me', 'user', 'ฉัน']] as const).map(([path, icon, label]) =>
              <button className={route === path ? 'on' : ''} aria-current={route === path ? 'page' : undefined} key={path} onClick={() => go(path)}><Ic n={icon} /><span>{label}</span></button>)}
          </nav>
        </div>
      </div>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Preview />);
