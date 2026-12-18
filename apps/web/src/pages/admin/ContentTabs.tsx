import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Loading } from '../../components/ui';
import { ApiFailure, api } from '../../lib/api';
import { toast, useApi } from '../../lib/hooks';
import { adminAction, announceAdminChange, ErrorLine, money, Pager, Pill, SearchBox, useAdminChanges, useInspect, when } from './kit';
import { DataTable, usePagedList } from './Tabs';

type Who = { id: string; nickname: string; status?: string };
const after = (ok: boolean) => { if (ok) announceAdminChange(); };

// ───── shops ─────

type ShopRow = { id: string; name: string; category: string; status: string; gpBps: number; suspendedAt: string | null; owner: Who; _count: { orders: number; reviews: number } };

export function ShopsTab({ initialFilter }: { initialFilter: string }) {
  const list = usePagedList<ShopRow>('/admin/shops', { status: initialFilter || 'all' });
  const inspect = useInspect();
  return <section className="admin-panel">
    <div className="admin-tools"><SearchBox value={list.q} onChange={list.setQ} placeholder="ค้นหาชื่อร้านหรือชื่อเจ้าของ" />
      <select aria-label="สถานะร้าน" value={list.filters.status} onChange={(e) => list.setFilter('status', e.target.value)}>
        <option value="all">ทุกร้าน</option><option value="active">เปิดอยู่</option><option value="paused">พักร้าน</option><option value="suspended">ถูกระงับ</option></select></div>
    {list.error ? <ErrorLine error={list.error} reload={list.reload} /> : !list.data ? <Loading /> : <>
      <DataTable headers={['ร้านค้า', 'หมวด', 'เจ้าของร้าน', 'สถานะ', 'GP', 'ออเดอร์สะสม', 'รีวิว']} rows={list.data.items.map((s) => ({
        key: s.id, muted: !!s.suspendedAt,
        cells: [<button className="admin-link" onClick={() => inspect('shop', s.id)}>{s.name}</button>, s.category,
          <button className="admin-link" onClick={() => inspect('user', s.owner.id)}>{s.owner.nickname}</button>,
          s.suspendedAt ? <Pill status="suspended" /> : <Pill status={s.status} />, `${s.gpBps / 100}%`, s._count.orders, s._count.reviews],
      }))} />
      <Pager page={list.page} total={list.data.total} pageSize={list.data.pageSize} setPage={list.setPage} />
    </>}
  </section>;
}

// ───── market listings ─────

type ListingRow = { id: string; title: string; kind: string; category: string; status: string; priceSatang: number; qty: number; createdAt: string; seller: Who; _count: { orders: number; reports: number } };

export function ListingsTab() {
  const list = usePagedList<ListingRow>('/admin/listings', { status: 'all' });
  const inspect = useInspect();
  return <section className="admin-panel">
    <div className="admin-tools"><SearchBox value={list.q} onChange={list.setQ} placeholder="ค้นหาชื่อประกาศหรือผู้ขาย" />
      <select aria-label="สถานะประกาศ" value={list.filters.status} onChange={(e) => list.setFilter('status', e.target.value)}>
        <option value="all">ทุกสถานะ</option><option value="active">ขายอยู่</option><option value="pending">รอดำเนินการ</option><option value="sold">ขายหมด</option><option value="closed">ปิดแล้ว</option><option value="hidden">ถูกซ่อน</option></select></div>
    {list.error ? <ErrorLine error={list.error} reload={list.reload} /> : !list.data ? <Loading /> : <>
      <DataTable headers={['ประกาศ', 'ประเภท', 'ผู้ขาย', 'ราคา', 'คงเหลือ', 'สถานะ', 'ร้องเรียน', 'ลงเมื่อ', '']} rows={list.data.items.map((l) => ({
        key: l.id, muted: l.status === 'hidden',
        cells: [<Link to={`/market/item/${l.id}`} target="_blank" rel="noreferrer">{l.title}</Link>, l.kind === 'preorder' ? 'พรีออเดอร์ / ฝากหิ้ว' : 'ของมือสอง',
          <button className="admin-link" onClick={() => inspect('user', l.seller.id)}>{l.seller.nickname}</button>, money(l.priceSatang), l.qty, <Pill status={l.status} />,
          l._count.reports || '—', when(l.createdAt),
          l.status === 'hidden'
            ? <button className="admin-link" onClick={() => void adminAction(`คืนประกาศ "${l.title}"`, `/admin/listings/${l.id}/unhide`, {}, { note: 'ประกาศจะกลับไปสถานะก่อนถูกซ่อน', ok: 'คืนประกาศแล้ว' }).then(after)}>คืนประกาศ</button>
            : <button className="admin-link bad" onClick={() => void adminAction(`ซ่อนประกาศ "${l.title}"`, `/admin/listings/${l.id}/hide`, {}, { danger: true, confirm: 'ซ่อนประกาศ', note: 'ผู้ขายจะได้รับแจ้งพร้อมเหตุผล', ok: 'ซ่อนประกาศแล้ว' }).then(after)}>ซ่อน</button>],
      }))} />
      <Pager page={list.page} total={list.data.total} pageSize={list.data.pageSize} setPage={list.setPage} />
    </>}
  </section>;
}

// ───── board ─────

const POST_TAGS: Record<string, string> = { q: 'ถามตอบ', news: 'ข่าวสาร', lost: 'ของหาย', rev: 'รีวิว', act: 'กิจกรรม' };
type PostRow = { id: string; title: string; tag: string; createdAt: string; deletedAt: string | null; hiddenByAdmin: boolean; author: Who; _count: { comments: number; reports: number; likes: number } };

export function BoardTab() {
  const list = usePagedList<PostRow>('/admin/posts', { state: 'visible' });
  const inspect = useInspect();
  return <section className="admin-panel">
    <div className="admin-tools"><SearchBox value={list.q} onChange={list.setQ} placeholder="ค้นหาหัวข้อ เนื้อหา หรือผู้เขียน" />
      <select aria-label="สถานะกระทู้" value={list.filters.state} onChange={(e) => list.setFilter('state', e.target.value)}>
        <option value="visible">แสดงอยู่</option><option value="hidden">ซ่อน / ลบแล้ว</option><option value="all">ทั้งหมด</option></select></div>
    {list.error ? <ErrorLine error={list.error} reload={list.reload} /> : !list.data ? <Loading /> : <>
      <DataTable headers={['หัวข้อ', 'หมวด', 'ผู้เขียน', 'ความคิดเห็น', 'ถูกใจ', 'ร้องเรียน', 'โพสต์เมื่อ', 'สถานะ']} rows={list.data.items.map((p) => ({
        key: p.id, muted: !!p.deletedAt,
        cells: [<button className="admin-link" onClick={() => inspect('post', p.id)}>{p.title}</button>, POST_TAGS[p.tag] ?? p.tag,
          <button className="admin-link" onClick={() => inspect('user', p.author.id)}>{p.author.nickname}</button>, p._count.comments, p._count.likes, p._count.reports || '—', when(p.createdAt),
          p.deletedAt ? <span className="admin-pill bad">{p.hiddenByAdmin ? 'แอดมินซ่อน' : 'เจ้าของลบ'}</span> : <span className="admin-pill ok">แสดงอยู่</span>],
      }))} />
      <Pager page={list.page} total={list.data.total} pageSize={list.data.pageSize} setPage={list.setPage} />
    </>}
  </section>;
}

// ───── services and bookings ─────

type Provider = { id: string; name: string; category: string; owner: Who & { status: string }; packages: { id: string; name: string; minutes: number; priceSatang: number }[]; bookings: number; openBookings: number };
type BookingRow = { id: string; number: number; startAt: string; minutes: number; priceSatang: number; packageName: string; status: string; buyer: Who; provider: { id: string; name: string; owner: Who } };
const SERVICE_CATEGORIES: Record<string, string> = { ac: 'ล้างแอร์', maid: 'แม่บ้าน', swim: 'สอนว่ายน้ำ', ot: 'กายภาพ / OT', trainer: 'เทรนเนอร์' };

export function ServicesTab() {
  const providers = useApi<Provider[]>('/admin/services', { quiet: true });
  useAdminChanges(providers.reload);
  const list = usePagedList<BookingRow>('/admin/bookings', { status: 'all' });
  const inspect = useInspect();
  return <>
    <section className="admin-panel"><h2>ผู้ให้บริการ</h2>
      {providers.error ? <ErrorLine error={providers.error} reload={providers.reload} /> : !providers.data ? <Loading /> :
        <DataTable empty="ยังไม่มีผู้ให้บริการ" headers={['บริการ', 'หมวด', 'เจ้าของ', 'แพ็กเกจ', 'การจองทั้งหมด', 'รอ / ยืนยันแล้ว']} rows={providers.data.map((p) => ({
          key: p.id, muted: p.owner.status !== 'active',
          cells: [p.name, SERVICE_CATEGORIES[p.category] ?? p.category, <button className="admin-link" onClick={() => inspect('user', p.owner.id)}>{p.owner.nickname}{p.owner.status !== 'active' && ' (พักบัญชี)'}</button>,
            p.packages.map((k) => `${k.name} ${money(k.priceSatang)}`).join(', '), p.bookings, p.openBookings],
        }))} />}
      <p className="admin-muted">หากต้องการหยุดผู้ให้บริการ ให้พักบัญชีเจ้าของ บริการจะหายจากหน้าบริการทันที</p>
    </section>
    <section className="admin-panel"><h2>การจอง</h2>
      <div className="admin-tools"><select aria-label="สถานะการจอง" value={list.filters.status} onChange={(e) => list.setFilter('status', e.target.value)}>
        <option value="all">ทุกสถานะ</option><option value="pending">รอยืนยัน</option><option value="confirmed">ยืนยันแล้ว</option><option value="done">ให้บริการแล้ว</option><option value="declined">ปฏิเสธ</option><option value="cancelled">ยกเลิก</option></select></div>
      {list.error ? <ErrorLine error={list.error} reload={list.reload} /> : !list.data ? <Loading /> : <>
        <DataTable headers={['การจอง', 'นัดเวลา', 'บริการ', 'ผู้จอง', 'ราคา', 'สถานะ', '']} rows={list.data.items.map((b) => ({
          key: b.id,
          cells: [`#${b.number}`, `${when(b.startAt)} (${b.minutes} นาที)`, `${b.provider.name} · ${b.packageName}`,
            <button className="admin-link" onClick={() => inspect('user', b.buyer.id)}>{b.buyer.nickname}</button>, money(b.priceSatang),
            <Pill status={b.status === 'confirmed' ? 'confirmed' : b.status} tone={b.status === 'pending' ? 'warn' : ['cancelled', 'declined'].includes(b.status) ? 'bad' : 'ok'} />,
            ['pending', 'confirmed'].includes(b.status) && <button className="admin-link bad" onClick={() => void adminAction(`ยกเลิกการจอง #${b.number}`, `/admin/bookings/${b.id}/cancel`, {}, { danger: true, confirm: 'ยกเลิกการจอง', note: 'ผู้จองและผู้ให้บริการจะได้รับแจ้งพร้อมเหตุผล', ok: 'ยกเลิกการจองแล้ว' }).then(after)}>ยกเลิก</button>],
        }))} />
        <Pager page={list.page} total={list.data.total} pageSize={list.data.pageSize} setPage={list.setPage} />
      </>}
    </section>
  </>;
}

// ───── reviews ─────

type ReviewRow = { id: string; rating: number; text: string | null; tags: string[]; photoUrls: string[]; reply: string | null; createdAt: string; hiddenAt: string | null; reviewer: Who; shop: { id: string; name: string } | null; order: { id: string; number: number; listing: { title: string } | null } };

export function ReviewsTab() {
  const list = usePagedList<ReviewRow>('/admin/reviews', { state: 'visible', rating: '0' });
  const inspect = useInspect();
  return <section className="admin-panel">
    <div className="admin-tools">
      <select aria-label="สถานะรีวิว" value={list.filters.state} onChange={(e) => list.setFilter('state', e.target.value)}><option value="visible">แสดงอยู่</option><option value="hidden">ซ่อนแล้ว</option><option value="all">ทั้งหมด</option></select>
      <select aria-label="คะแนน" value={list.filters.rating} onChange={(e) => list.setFilter('rating', e.target.value)}><option value="0">ทุกคะแนน</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} ดาว</option>)}</select></div>
    {list.error ? <ErrorLine error={list.error} reload={list.reload} /> : !list.data ? <Loading /> : <>
      <DataTable empty="ไม่พบรีวิว" headers={['คะแนน', 'รีวิว', 'ร้าน / ประกาศ', 'ผู้รีวิว', 'เมื่อ', '']} rows={list.data.items.map((r) => ({
        key: r.id, muted: !!r.hiddenAt,
        cells: [`${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}`,
          <>{r.text || <span className="admin-muted">(ไม่มีข้อความ)</span>}{r.tags.length > 0 && <span className="admin-muted"> · {r.tags.join(', ')}</span>}{r.reply && <><br /><span className="admin-muted">ร้านตอบ: {r.reply}</span></>}</>,
          r.shop ? <button className="admin-link" onClick={() => inspect('shop', r.shop!.id)}>{r.shop.name}</button> : r.order.listing?.title,
          <button className="admin-link" onClick={() => inspect('user', r.reviewer.id)}>{r.reviewer.nickname}</button>, when(r.createdAt),
          r.hiddenAt
            ? <button className="admin-link" onClick={() => void adminAction('คืนรีวิว', `/admin/reviews/${r.id}/unhide`, {}, { ok: 'คืนรีวิวแล้ว' }).then(after)}>คืนรีวิว</button>
            : <button className="admin-link bad" onClick={() => void adminAction('ซ่อนรีวิว', `/admin/reviews/${r.id}/hide`, {}, { danger: true, confirm: 'ซ่อนรีวิว', note: 'รีวิวจะหายจากหน้าร้านและไม่นับในคะแนนเฉลี่ย', ok: 'ซ่อนรีวิวแล้ว' }).then(after)}>ซ่อน</button>],
      }))} />
      <Pager page={list.page} total={list.data.total} pageSize={list.data.pageSize} setPage={list.setPage} />
    </>}
  </section>;
}

// ───── announcements ─────

type Sent = { id: string; at: string; title: string; body: string; audience: string; sent: number; adminUsername: string };
const AUDIENCE: Record<string, string> = { all: 'ลูกบ้านทุกคน', A: 'อาคาร A', B: 'อาคาร B' };

export function BroadcastTab() {
  const history = useApi<Sent[]>('/admin/broadcasts', { quiet: true });
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState('all');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirming) return setConfirming(true);
    setBusy(true);
    try {
      const r = await api<{ sent: number }>('/admin/broadcast', { body: { title, body, audience } });
      toast(`ส่งประกาศถึง ${r.sent} คนแล้ว`);
      setTitle(''); setBody(''); setConfirming(false);
      await history.reload();
    } catch (err) {
      toast(err instanceof ApiFailure ? err.message : 'ส่งประกาศไม่สำเร็จ', 'error');
    } finally { setBusy(false); }
  };
  return <>
    <section className="admin-panel"><h2>ส่งประกาศใหม่</h2>
      <form className="admin-form" onSubmit={(e) => void submit(e)}>
        <label htmlFor="bc-title">หัวข้อ</label>
        <input id="bc-title" required minLength={3} maxLength={80} value={title} onChange={(e) => { setTitle(e.target.value); setConfirming(false); }} placeholder="เช่น แจ้งปิดน้ำวันเสาร์" />
        <label htmlFor="bc-body">ข้อความ</label>
        <textarea id="bc-body" required minLength={3} maxLength={300} rows={4} value={body} onChange={(e) => { setBody(e.target.value); setConfirming(false); }} placeholder="รายละเอียด ไม่เกิน 300 ตัวอักษร" />
        <span className="admin-muted">{body.length}/300</span>
        <label htmlFor="bc-aud">ส่งถึง</label>
        <select id="bc-aud" value={audience} onChange={(e) => { setAudience(e.target.value); setConfirming(false); }}>{Object.entries(AUDIENCE).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        {confirming && <p className="admin-banner warn">ส่งแจ้งเตือนในแอปและบนมือถือถึง{AUDIENCE[audience]}ที่บัญชียังใช้งานอยู่ ส่งแล้วยกเลิกไม่ได้ กดอีกครั้งเพื่อยืนยัน</p>}
        <div className="admin-form-actions"><button className="admin-btn primary" disabled={busy}>{busy ? 'กำลังส่ง…' : confirming ? 'ยืนยันส่งประกาศ' : 'ส่งประกาศ'}</button></div>
      </form>
    </section>
    <section className="admin-panel"><h2>ประกาศที่ส่งแล้ว</h2>
      {history.error ? <ErrorLine error={history.error} reload={history.reload} /> : !history.data ? <Loading /> :
        <DataTable empty="ยังไม่เคยส่งประกาศ" headers={['เมื่อ', 'หัวข้อ', 'ข้อความ', 'ส่งถึง', 'จำนวน', 'โดย']} rows={history.data.map((b) => ({
          key: b.id, cells: [when(b.at), b.title, b.body, AUDIENCE[b.audience] ?? b.audience, `${b.sent} คน`, b.adminUsername],
        }))} />}
    </section>
  </>;
}
