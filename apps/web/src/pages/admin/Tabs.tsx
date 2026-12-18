import type { ReactNode } from 'react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loading } from '../../components/ui';
import { ApiFailure, api } from '../../lib/api';
import { toast, useApi } from '../../lib/hooks';
import { adminAction, askText, auditLabel, ErrorLine, money, Pager, Pill, reportReason, ReportStatus, SearchBox, showSlip, useAdminChanges, useInspect, UserStatus, when } from './kit';

export type Section = 'health' | 'orders' | 'reports' | 'shops' | 'listings' | 'board' | 'services' | 'reviews' | 'users' | 'broadcast' | 'performance' | 'system' | 'audit';
type Paged<T> = { items: T[]; total: number; pageSize: number };

export function DataTable({ headers, rows, empty = 'ไม่พบรายการตามเงื่อนไขนี้' }: { headers: string[]; rows: { key: string; cells: ReactNode[]; muted?: boolean }[]; empty?: string }) {
  if (!rows.length) return <p className="admin-muted admin-empty">{empty}</p>;
  return <div className="admin-table-wrap"><table><thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r) => <tr key={r.key} className={r.muted ? 'muted' : ''}>{r.cells.map((c, i) => <td key={i} data-label={headers[i]}>{c ?? '—'}</td>)}</tr>)}</tbody></table></div>;
}

/** List state shared by the paged tabs: page, search and filters, refetched after any admin change. */
export function usePagedList<T>(base: string, initial: Record<string, string>) {
  const [page, setPage] = useState(1);
  const [q, setQState] = useState('');
  const [filters, setFilters] = useState(initial);
  const params = new URLSearchParams({ page: String(page), q, ...filters });
  const result = useApi<Paged<T>>(`${base}?${params}`, { quiet: true });
  useAdminChanges(result.reload);
  const setQ = useCallback((v: string) => { setQState(v); setPage(1); }, []);
  const setFilter = (key: string, value: string) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); };
  return { ...result, page, setPage, q, setQ, filters, setFilter };
}

// ───── overview ─────

type Health = {
  ordersToday: number; openShops: number; suspendedShops: number; slipsWaiting: number; disputed: number; stalePending: number; staleSlips: number;
  openReports: number; staleReports: number; otpToday: number; otpFailRate: number; otpAlert: boolean; newUsers: number;
  dbMs: number; uptimeSeconds: number; startedAt: string; requests: number; errors: number; pushEnabled: boolean;
};

export function HealthTab({ navigate }: { navigate: (section: Section, filter?: string) => void }) {
  const { data, error, reload } = useApi<Health>('/admin/health', { pollMs: 60_000, quiet: true });
  useAdminChanges(reload);
  if (error) return <ErrorLine error={error} reload={reload} />;
  if (!data) return <Loading />;
  const tasks: [string, number, Section, string?, boolean?][] = [
    ['ออเดอร์ที่ร้านยังไม่รับเกิน 15 นาที', data.stalePending, 'orders', 'stale', true],
    ['ร้านแจ้งว่าไม่ได้รับเงิน (ข้อโต้แย้ง)', data.disputed, 'orders', 'disputed', true],
    ['สลิปที่ร้านยังไม่ตรวจเกิน 1 วัน', data.staleSlips, 'orders', 'slips', true],
    ['เรื่องร้องเรียนใหม่ที่ยังไม่มีคนรับเกิน 2 วัน', data.staleReports, 'reports', 'open', true],
    ['เรื่องร้องเรียนที่ยังเปิดอยู่', data.openReports, 'reports'],
    ['ออเดอร์ที่ส่งสลิปแล้ว รอร้านตรวจ', data.slipsWaiting, 'orders', 'slips'],
    ['ร้านที่ถูกระงับ', data.suspendedShops, 'shops', 'suspended'],
  ];
  return <section>
    <div className="admin-kpis">
      {([['ออเดอร์วันนี้', data.ordersToday, 'orders', 'all'], ['ร้านที่เปิดอยู่', data.openShops, 'shops', 'active'],
        ['สมาชิกใหม่วันนี้', data.newUsers, 'users', 'all'], ['เรื่องร้องเรียนค้าง', data.openReports, 'reports', '']] as const)
        .map(([text, value, section, filter]) => <button key={text} onClick={() => navigate(section, filter)}><span>{text}</span><strong>{value}</strong></button>)}
    </div>
    <div className="admin-panel"><h2>งานที่ต้องติดตาม</h2>
      {tasks.map(([text, count, section, filter, urgent]) => <button key={text} className={`admin-task ${urgent && count > 0 ? 'urgent' : ''}`} onClick={() => navigate(section, filter)}>
        {text} <b>{count} รายการ ›</b></button>)}
      {!data.pushEnabled && <button className="admin-task urgent" onClick={() => navigate('system')}>ยังไม่ได้ตั้งค่า Push ลูกบ้านเปิดแจ้งเตือนบนมือถือไม่ได้ <b>วิธีตั้งค่า ›</b></button>}
      <button className={`admin-task ${data.otpAlert ? 'urgent' : ''}`} onClick={() => navigate('system')}>การส่งรหัส OTP และ API <b>{data.otpAlert ? 'ตรวจสอบ OTP' : 'ปกติ'} ›</b></button>
    </div>
  </section>;
}

export function SystemTab() {
  const { data, error, reload } = useApi<Health>('/admin/health', { pollMs: 60_000, quiet: true });
  if (error) return <ErrorLine error={error} reload={reload} />;
  if (!data) return <Loading />;
  const up = data.uptimeSeconds >= 86400 ? `${Math.floor(data.uptimeSeconds / 86400)} วัน ${Math.floor((data.uptimeSeconds % 86400) / 3600)} ชั่วโมง` : `${Math.floor(data.uptimeSeconds / 3600)} ชั่วโมง ${Math.floor((data.uptimeSeconds % 3600) / 60)} นาที`;
  return <section className="admin-panel"><h2>บริการที่ต้องติดตาม</h2><dl className="admin-metrics">
    <dt>แจ้งเตือนบนมือถือ (Web Push)</dt><dd>{data.pushEnabled ? 'เปิดใช้งาน' : <>ยังไม่ได้ตั้งค่า · ใส่ VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY และ VAPID_SUBJECT ใน environment ของ API แล้วรีสตาร์ต (สร้างคีย์ด้วย <code>npx web-push generate-vapid-keys</code>)</>}</dd>
    <dt>เวลาตอบกลับฐานข้อมูล</dt><dd>{data.dbMs} ms</dd>
    <dt>API ทำงานต่อเนื่อง</dt><dd>{up} (เริ่ม {when(data.startedAt)})</dd>
    <dt>คำขอ / ข้อผิดพลาด ตั้งแต่ API เริ่มรอบนี้</dt><dd>{data.requests.toLocaleString('th-TH')} / {data.errors.toLocaleString('th-TH')}{data.requests > 0 && ` (${((data.errors / data.requests) * 100).toFixed(1)}%)`}</dd>
    <dt>คำขอ OTP วันนี้</dt><dd>{data.otpToday} ครั้ง</dd>
    <dt>OTP ที่ขอแล้วไม่ได้ใช้</dt><dd>{data.otpFailRate}% {data.otpAlert && '· สูงผิดปกติ ตรวจสอบผู้ให้บริการ SMS'}</dd>
  </dl><p className="admin-muted">ตัวเลขคำขอและข้อผิดพลาดนับในหน่วยความจำของ API และเริ่มนับใหม่ทุกครั้งที่ API รีสตาร์ตหรือ deploy</p></section>;
}

// ───── orders ─────

type OrderRow = { id: string; number: number; placedAt: string; totalSatang: number; status: string; shop: { name: string } | null; listing: { title: string } | null; payment: { status: string } | null; buyer: { nickname: string } };
const QUEUES: [string, string][] = [['all', 'ทุกออเดอร์'], ['stale', 'ร้านยังไม่รับเกิน 15 นาที'], ['disputed', 'แจ้งว่าไม่ได้เงิน'], ['slips', 'รอตรวจสลิป'], ['pending', 'รอรับรายการ'],
  ['accepted', 'รับรายการแล้ว'], ['dropped', 'ส่งแล้ว'], ['completed', 'สำเร็จ'], ['cancelled', 'ยกเลิก / ปฏิเสธ']];

export function OrdersTab({ initialQueue }: { initialQueue: string }) {
  const list = usePagedList<OrderRow>('/admin/orders', { queue: initialQueue || 'all' });
  const inspect = useInspect();
  return <section className="admin-panel">
    <div className="admin-tools"><SearchBox value={list.q} onChange={list.setQ} placeholder="ค้นหาเลขออเดอร์ ชื่อร้าน ประกาศ หรือผู้ซื้อ" />
      <select aria-label="กรองออเดอร์" value={list.filters.queue} onChange={(e) => list.setFilter('queue', e.target.value)}>{QUEUES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
    {list.error ? <ErrorLine error={list.error} reload={list.reload} /> : !list.data ? <Loading /> : <>
      <DataTable headers={['ออเดอร์', 'เวลา', 'ร้าน / ประกาศ', 'ผู้ซื้อ', 'ยอดรวม', 'สถานะ', 'การชำระเงิน']} rows={list.data.items.map((o) => ({
        key: o.id,
        cells: [<button className="admin-link" onClick={() => inspect('order', o.id)}>#{o.number}</button>, when(o.placedAt), o.shop?.name ?? o.listing?.title, o.buyer.nickname,
          money(o.totalSatang), <Pill status={o.status} />, o.payment ? <Pill status={o.payment.status} /> : '—'],
      }))} />
      <Pager page={list.page} total={list.data.total} pageSize={list.data.pageSize} setPage={list.setPage} />
    </>}
  </section>;
}

// ───── reports ─────

type Who = { id: string; nickname: string; status: string } | null;
type ReportRow = {
  id: string; reason: string; detail: string | null; evidence: unknown; status: string; result: string | null; createdAt: string;
  reporter: NonNullable<Who>; target: Who;
  order: { id: string; number: number; shop: { name: string } | null } | null;
  listing: { id: string; title: string; status: string } | null;
  post: { id: string; title: string; hidden: boolean } | null;
  booking: { id: string; number: number; status: string; providerName: string } | null;
  /** Optional so an older API build still parses. */
  menuItem?: { id: string; name: string; archived: boolean; shopId: string; shopName: string } | null;
};

export function ReportsTab({ initialFilter }: { initialFilter: string }) {
  const [filter, setFilter] = useState(initialFilter);
  const { data, error, loading, reload } = useApi<ReportRow[]>('/admin/reports' + (filter ? '?status=' + filter : ''), { quiet: true });
  useAdminChanges(reload);
  const inspect = useInspect();
  const after = async (ok: boolean) => { if (ok) await reload(); };
  const update = async (r: ReportRow, status: 'reviewing' | 'resolved' | 'dismissed') => {
    let result: string | null = null;
    if (status !== 'reviewing') {
      result = await askText({ title: status === 'resolved' ? 'ปิดเรื่อง: จัดการแล้ว' : 'ปิดเรื่อง: ไม่ผิดกติกา', label: 'ผลการจัดการ (ผู้แจ้งจะเห็นสถานะที่อัปเดต)', multiline: true, optional: true, confirm: 'ปิดเรื่อง' });
      if (result === null) return;
    }
    try { await api(`/admin/reports/${r.id}`, { method: 'PATCH', body: { status, result } }); toast('อัปเดตแล้ว'); await reload(); }
    catch (e) { toast(e instanceof ApiFailure ? e.message : 'อัปเดตไม่สำเร็จ', 'error'); }
  };
  const evidence = (e: unknown) => (Array.isArray(e) ? e : []).map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
  return <section>
    <div className="admin-tools"><select aria-label="สถานะเรื่องร้องเรียน" value={filter} onChange={(e) => setFilter(e.target.value)}>
      <option value="">ทุกเรื่องที่ยังเปิด</option><option value="open">เรื่องใหม่</option><option value="reviewing">กำลังตรวจสอบ</option>
      <option value="resolved">จัดการแล้ว</option><option value="dismissed">ไม่ผิดกติกา</option></select></div>
    {error && <ErrorLine error={error} reload={reload} />}
    {loading && !data && <Loading />}
    {data?.length === 0 && <p className="admin-muted admin-empty">ไม่พบเรื่องในสถานะนี้</p>}
    <div className="admin-cards">{data?.map((r) => {
      const closed = r.status === 'resolved' || r.status === 'dismissed';
      return <article key={r.id} className="admin-card">
        <header><b>{reportReason(r.reason)}</b><ReportStatus status={r.status} /></header>
        <p className="admin-muted">แจ้งโดย <button className="admin-link" onClick={() => inspect('user', r.reporter.id)}>{r.reporter.nickname}</button> · {when(r.createdAt)}</p>
        {r.target && <p>ผู้ถูกร้องเรียน: <button className="admin-link" onClick={() => inspect('user', r.target!.id)}>{r.target.nickname}</button> {r.target.status !== 'active' && <UserStatus status={r.target.status} />}</p>}
        <p className="admin-ref">
          {r.order && <button className="admin-link" onClick={() => inspect('order', r.order!.id)}>ออเดอร์ #{r.order.number} {r.order.shop?.name}</button>}
          {r.listing && <>ประกาศ: <Link to={`/market/item/${r.listing.id}`} target="_blank">{r.listing.title}</Link> <Pill status={r.listing.status} /></>}
          {r.post && <button className="admin-link" onClick={() => inspect('post', r.post!.id)}>กระทู้: {r.post.title}{r.post.hidden && ' (ซ่อนแล้ว)'}</button>}
          {r.booking && <>การจอง #{r.booking.number} {r.booking.providerName} <Pill status={r.booking.status} /></>}
          {r.menuItem && <button className="admin-link" onClick={() => inspect('shop', r.menuItem!.shopId)}>เมนู: {r.menuItem.name} · {r.menuItem.shopName}{r.menuItem.archived && ' (เอาออกแล้ว)'}</button>}
        </p>
        {r.detail && <blockquote>{r.detail}</blockquote>}
        {evidence(r.evidence).length > 0 && <ul className="admin-list">{evidence(r.evidence).map((e, i) => <li key={i}>หลักฐาน: {e}</li>)}</ul>}
        {r.result && <p>ผลการจัดการ: {r.result}</p>}
        {!closed && <div className="admin-actions">
          {r.status === 'open' && <button className="admin-btn" onClick={() => void update(r, 'reviewing')}>รับเรื่อง</button>}
          <button className="admin-btn primary" onClick={() => void update(r, 'resolved')}>จัดการแล้ว</button>
          <button className="admin-btn" onClick={() => void update(r, 'dismissed')}>ไม่ผิดกติกา</button>
          {r.order && <button className="admin-btn" onClick={() => void showSlip(r.order!.id, r.order!.number)}>ดูสลิป</button>}
          {r.listing && r.listing.status !== 'hidden' && <button className="admin-btn danger" onClick={() => void adminAction(`ซ่อนประกาศ "${r.listing!.title}"`, `/admin/listings/${r.listing!.id}/hide`, {}, { danger: true, confirm: 'ซ่อนประกาศ', ok: 'ซ่อนประกาศแล้ว' }).then(after)}>ซ่อนประกาศ</button>}
          {r.post && !r.post.hidden && <button className="admin-btn danger" onClick={() => void adminAction(`ซ่อนกระทู้ "${r.post!.title}"`, `/admin/posts/${r.post!.id}/hide`, {}, { danger: true, confirm: 'ซ่อนกระทู้', ok: 'ซ่อนกระทู้แล้ว' }).then(after)}>ซ่อนกระทู้</button>}
          {r.target && r.target.status === 'active' && <button className="admin-btn danger" onClick={() => void adminAction(`พักบัญชี ${r.target!.nickname}`, `/admin/users/${r.target!.id}/status`, { status: 'suspended' }, { danger: true, confirm: 'พักบัญชี', note: 'ผู้ใช้จะถูกออกจากระบบทุกเครื่องทันที', ok: 'พักบัญชีแล้ว' }).then(after)}>พักบัญชีผู้ถูกร้องเรียน</button>}
        </div>}
      </article>;
    })}</div>
  </section>;
}

// ───── members ─────

type UserRow = { id: string; nickname: string; room: string; building: string; status: string; role: string; phoneMasked: string; unpaidStrikes: number; shops: { name: string }[]; createdAt: string; deletedAt: string | null; formerNickname: string | null };

export function UsersTab() {
  const list = usePagedList<UserRow>('/admin/users', { status: 'all', building: 'all' });
  const inspect = useInspect();
  return <section className="admin-panel">
    <div className="admin-tools"><SearchBox value={list.q} onChange={list.setQ} placeholder="ค้นหาชื่อเล่น (รวมชื่อเดิมของบัญชีที่ลบ) เลขห้อง หรือเบอร์ 4 ตัวท้าย" />
      <select aria-label="สถานะบัญชี" value={list.filters.status} onChange={(e) => list.setFilter('status', e.target.value)}><option value="all">ทุกสถานะ</option><option value="active">ใช้งาน</option><option value="suspended">พักบัญชี</option><option value="deleted">ลบบัญชีแล้ว</option></select>
      <select aria-label="อาคาร" value={list.filters.building} onChange={(e) => list.setFilter('building', e.target.value)}><option value="all">ทุกอาคาร</option><option value="A">อาคาร A</option><option value="B">อาคาร B</option></select></div>
    {list.error ? <ErrorLine error={list.error} reload={list.reload} /> : !list.data ? <Loading /> : <>
      <DataTable headers={['ชื่อเล่น', 'ห้อง', 'เบอร์', 'สถานะ', 'ร้าน', 'ไม่จ่ายเงิน', 'สมัครเมื่อ']} rows={list.data.items.map((u) => ({
        key: u.id,
        cells: [<><button className="admin-link" onClick={() => inspect('user', u.id)}>{u.formerNickname ?? u.nickname}</button>{u.deletedAt && <><br /><span className="admin-muted">ลบบัญชีเมื่อ {when(u.deletedAt)}</span></>}</>, `${u.room} · ${u.building}`, u.phoneMasked,
          <><UserStatus status={u.status} />{u.role === 'admin' && <span className="admin-pill ok">แจ้งเตือนแอดมิน</span>}</>, u.shops.map((s) => s.name).join(', ') || '—', u.unpaidStrikes || '—', when(u.createdAt)],
      }))} />
      <Pager page={list.page} total={list.data.total} pageSize={list.data.pageSize} setPage={list.setPage} />
    </>}
  </section>;
}

// ───── audit ─────

type AuditRow = { id: string; action: string; targetType: string; targetId: string | null; reason: string | null; at: string; actor: string; ip: string | null };
const AUDIT_GROUPS: [string, string][] = [['', 'ทุกประเภท'], ['admin.', 'การกระทำของแอดมิน'], ['admin.login', 'การเข้าสู่ระบบแอดมิน'], ['admin.view_', 'การเปิดดูข้อมูลส่วนตัว'],
  ['order.', 'ออเดอร์'], ['payment.', 'การชำระเงิน'], ['user.', 'บัญชีสมาชิก (ระบบ)'], ['report.', 'เรื่องร้องเรียน'], ['post.', 'กระทู้']];
const TARGETS: Record<string, string> = { user: 'สมาชิก', order: 'ออเดอร์', shop: 'ร้าน', listing: 'ประกาศ', post: 'กระทู้', comment: 'ความคิดเห็น', review: 'รีวิว', report: 'เรื่องร้องเรียน', booking: 'การจอง', menu_item: 'เมนู', announcement: 'ประกาศถึงลูกบ้าน', admin: 'แอดมิน' };

export function AuditTab() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const { data, error, reload } = useApi<{ items: AuditRow[]; total: number; pageSize: number }>(`/admin/audit?page=${page}&pageSize=50${action ? '&action=' + encodeURIComponent(action) : ''}`, { quiet: true });
  const inspect = useInspect();
  const open = (row: AuditRow) => {
    if (!row.targetId) return null;
    if (row.targetType === 'user' || row.targetType === 'order' || row.targetType === 'shop' || row.targetType === 'post') {
      const kind = row.targetType;
      return <button className="admin-link" onClick={() => inspect(kind, row.targetId!)}>{TARGETS[kind]} …{row.targetId.slice(-6)}</button>;
    }
    return `${TARGETS[row.targetType] ?? row.targetType} …${row.targetId.slice(-6)}`;
  };
  return <section className="admin-panel">
    <div className="admin-tools"><select aria-label="ประเภท" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>{AUDIT_GROUPS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
      <span className="admin-muted">บันทึกนี้แก้หรือลบไม่ได้ และเก็บไว้ 1 ปี</span></div>
    {error ? <ErrorLine error={error} reload={reload} /> : !data ? <Loading /> : <>
      <DataTable headers={['เวลา', 'การกระทำ', 'โดย', 'รายการ', 'เหตุผล']} rows={data.items.map((a) => ({
        key: a.id, cells: [when(a.at), auditLabel(a.action), a.actor, open(a) ?? TARGETS[a.targetType] ?? a.targetType, a.reason ?? '—'],
      }))} />
      <Pager page={page} total={data.total} pageSize={data.pageSize} setPage={setPage} />
    </>}
  </section>;
}
