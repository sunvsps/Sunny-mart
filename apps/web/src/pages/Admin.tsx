import { REPORT_REASONS, formatThaiDateTime, type Paged } from '@sunnymart/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Loading } from '../components/ui';
import { adminTokenStore, ApiFailure, api, fetchBlob } from '../lib/api';
import { toast, useAction, useApi } from '../lib/hooks';

import { AdminOrderDetail } from './AdminOrderDetail';
import { AdminPerformance } from './AdminPerformance';
import { AdminDirectory } from './AdminDirectory';

const sections = {
  health: 'ภาพรวมวันนี้', orders: 'ออเดอร์และการชำระเงิน', reports: 'เรื่องร้องเรียน',
  performance: 'ยอดขายและรายงาน', shops: 'ร้านค้า', users: 'สมาชิก', system: 'สถานะระบบ', audit: 'ประวัติการทำงาน',
} as const;
type Section = keyof typeof sections;

type Health = { ordersToday: number; openShops: number; slipsWaiting: number; openReports: number; otpToday: number; otpFailRate: number; otpAlert: boolean; newUsers: number; dbMs: number; uptimeSeconds: number; requests: number; errors: number };
type ReportRow = { result: string | null; postId: string | null; bookingId: string | null; id: string; reason: keyof typeof REPORT_REASONS; detail: string | null; status: string; createdAt: string; reporter: { nickname: string }; order: { id: string; number: number; shop: { name: string } | null } | null; listing: { id: string; title: string; status: string } | null; post: { id: string; title: string; deletedAt: string | null } | null };
type UserRow = { id: string; nickname: string; status: string; role: string; phoneMasked: string; unpaidStrikes: number; shops: { name: string }[]; room: string; deletedAt: string | null; deletedProfile: { nickname?: string; room?: string; building?: string; email?: string | null; lineId?: string | null; promptpayId?: string | null; bankName?: string | null; bankAccountName?: string | null; unpaidStrikes?: number } | null; trades: { id: string; number: number; role: 'buyer' | 'seller'; what: string; status: string; payment: string | null; totalSatang: number; placedAt: string; reports: number }[] };
type AuditRow = { id: string; action: string; targetType: string; targetId: string | null; reason: string | null; at: string; actor: string; after: unknown };

const askReason = (what: string) => {
  const r = prompt(`เหตุผลที่${what} (บันทึกใน audit log)`);
  return r && r.trim().length >= 3 ? r.trim() : null;
};

export function AdminPage() {
  const [adminUser, setAdminUser] = useState<string | null>(null);
  const [checking, setChecking] = useState(Boolean(adminTokenStore.get()));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Section>('health');
  const [queue, setQueue] = useState('all');
  useEffect(() => {
    if (!adminTokenStore.get()) return;
    void api<{ username: string }>('/admin/session').then((s) => setAdminUser(s.username)).catch(() => adminTokenStore.set(null)).finally(() => setChecking(false));
  }, []);
  if (checking) return <div className="admin-login-page"><Loading /></div>;
  if (!adminUser) return <main className="admin-login-page"><section className="admin-login-card">
    <div className="admin-mark">SM<span> / CONTROL</span></div>
    <p className="admin-eyebrow">SUNNY MART · ADMINISTRATION</p>
    <h1>ยินดีต้อนรับกลับ</h1><p className="admin-subtitle">เข้าสู่ระบบเพื่อจัดการตลาดลูกบ้าน</p>
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); setBusy(true); setError(''); void api<{ status: string; username: string; accessToken: string }>('/auth/admin/login', { body: { username: username.trim(), password } }, false).then((r) => { adminTokenStore.set(r.accessToken); setAdminUser(r.username); }).catch((err) => setError(err instanceof ApiFailure ? err.message : 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง')).finally(() => setBusy(false)); }}>
      <label htmlFor="admin-username">Username</label><input id="admin-username" type="text" autoComplete="username" autoCapitalize="none" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="sunny@example.com" />
      <label htmlFor="admin-password">รหัสผ่าน</label><input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="กรอกรหัสผ่าน" />
      {error && <p className="admin-login-error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบแอดมิน'} <span>→</span></button>
    </form><p className="admin-login-foot">สำหรับผู้ดูแลระบบที่ได้รับอนุญาตเท่านั้น</p>
  </section></main>;
  return (
    <div className="admin-console">
      <aside className="admin-sidebar"><div className="admin-mark">SM<span> / CONTROL</span></div><p className="admin-eyebrow">SUNNY MART</p><div className="admin-side-title">ศูนย์จัดการ</div>
        <nav aria-label="เมนูแอดมิน">{(Object.keys(sections) as Section[]).map(key =>
          <button key={key} aria-current={tab === key ? 'page' : undefined} className={tab === key ? 'active' : ''}
            onClick={() => { setTab(key); setQueue('all'); }}>{sections[key]}</button>)}</nav>
        <div className="admin-sidebar-bottom"><p>{adminUser} · ผู้ดูแล</p><button onClick={()=>{adminTokenStore.set(null);setAdminUser(null);}}>ออกจากระบบ ↗</button></div>
      </aside><main className="admin-main"><header className="admin-header"><div><p className="admin-eyebrow">ADMINISTRATION / {tab.toUpperCase()}</p><h1>{sections[tab]}</h1></div><span className="admin-avatar">{adminUser.slice(0,1).toUpperCase()}</span></header><div className="admin-content">
      {(tab === 'health' || tab === 'system') && <HealthTab system={tab === 'system'} navigate={(section, filter = 'all') => { setQueue(filter); setTab(section); }} />}
      {tab === 'orders' && <AdminDirectory key={'orders-' + queue} initialQueue={queue} />}
      {tab === 'performance' && <AdminPerformance />}
      {tab === 'shops' && <AdminDirectory key="shops" shops />}
      {tab === 'reports' && <ReportsTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'audit' && <AuditTab />}
      </div></main>
    </div>
  );
}

function HealthTab({ system, navigate }: { system: boolean; navigate: (section: Section, queue?: string) => void }) {
  const { data, error, reload } = useApi<Health>('/admin/health', { pollMs: 60_000 });
  if (error) return <p role="alert">{error} <button onClick={reload}>ลองอีกครั้ง</button></p>;
  if (!data) return <Loading />;
  if (system) return <section className="admin-panel"><h2>บริการที่ต้องติดตาม</h2><dl className="admin-metrics">
    <dt>เวลาตอบกลับฐานข้อมูล</dt><dd>{data.dbMs} ms</dd>
    <dt>ระยะเวลาที่ API ทำงาน</dt><dd>{Math.floor(data.uptimeSeconds / 60)} นาที</dd>
    <dt>คำขอ / ข้อผิดพลาดตั้งแต่เปิด API</dt><dd>{data.requests} / {data.errors}</dd>
    <dt>คำขอ OTP วันนี้</dt><dd>{data.otpToday} ครั้ง</dd>
    <dt>OTP ที่ยังไม่ถูกใช้</dt><dd>{data.otpFailRate}% {data.otpAlert && '· ตรวจสอบการส่งรหัส'}</dd>
  </dl></section>;
  return <section><div className="admin-kpis">
    {([['ออเดอร์วันนี้', data.ordersToday, 'orders'], ['ร้านที่ไม่ได้พัก', data.openShops, 'shops'],
      ['สมาชิกใหม่วันนี้', data.newUsers, 'users'], ['เรื่องร้องเรียนค้าง', data.openReports, 'reports']] as const)
      .map(([label, value, section]) => <button key={label} onClick={() => navigate(section)}><span>{label}</span><strong>{value}</strong></button>)}
    </div><div className="admin-panel"><h2>งานที่ต้องติดตาม</h2>
      <button className="admin-task" onClick={() => navigate('reports')}>เรื่องร้องเรียนใหม่และกำลังตรวจสอบ <b>{data.openReports} เรื่อง ›</b></button>
      <button className="admin-task" onClick={() => navigate('orders', 'slips')}>ออเดอร์ที่ส่งสลิปแล้ว รอร้านตรวจ <b>{data.slipsWaiting} รายการ ›</b></button>
      <button className="admin-task" onClick={() => navigate('orders', 'disputed')}>รายการที่ร้านแจ้งว่าไม่ได้รับเงิน <b>ดูรายการ ›</b></button>
      <button className="admin-task" onClick={() => navigate('system')}>ตรวจสอบการส่ง OTP และ API <b>{data.otpAlert ? 'ตรวจสอบ OTP' : 'ดูสถานะ'} ›</b></button>
    </div></section>;
}

function ReportsTab() {
  const [orderId, setOrderId] = useState('');
  const [filter, setFilter] = useState('');
  const { data, error, loading, reload } = useApi<ReportRow[]>('/admin/reports' + (filter ? '?status=' + filter : ''));
  const { busy, run } = useAction();

  const update = (id: string, status: string) => {
    const result = status === 'reviewing' ? null : prompt('ผลการจัดการ (ไม่บังคับ)');
    if (status !== 'reviewing' && result === null) return;
    void run(() => api(`/admin/reports/${id}`, { method: 'PATCH', body: { status, result } }), 'อัปเดตแล้ว').then(reload).catch(() => undefined);
  };
  return (
    <section className="sec">
      {orderId && <AdminOrderDetail key={orderId} id={orderId} close={() => setOrderId('')} />}
      <select aria-label="สถานะเรื่องร้องเรียน" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">ทุกเรื่องที่ค้าง</option><option value="open">เรื่องใหม่</option><option value="reviewing">กำลังตรวจสอบ</option>
        <option value="resolved">จัดการแล้ว</option><option value="dismissed">ไม่ผิดกติกา</option></select>
      {error && <p role="alert">{error} <button onClick={reload}>ลองอีกครั้ง</button></p>}
      {loading && <Loading />}
      {!loading && !error && data?.length === 0 && <p className="note pad">ไม่พบเรื่องในสถานะนี้</p>}
      {!loading && !error && data?.map((r) => (
        <article key={r.id} className="hc">
          <div className="kv">
            <b>{REPORT_REASONS[r.reason] ?? r.reason}</b>
            <span className="pill">{({open:'ใหม่',reviewing:'กำลังตรวจสอบ',resolved:'จัดการแล้ว',dismissed:'ไม่ผิดกติกา'}[r.status])}</span>
          </div>
          <div className="note">โดย {r.reporter.nickname} · {formatThaiDateTime(r.createdAt)}</div>
          {r.order && <button className="chip" onClick={() => {setOrderId(r.order!.id); window.scrollTo(0,0);}}>เปิดออเดอร์ #{r.order.number} {r.order.shop?.name}</button>}
          {r.listing && <Link to={`/listing/${r.listing.id}`}>ประกาศ: {r.listing.title}</Link>}
          {r.detail && <p>{r.detail}</p>}
          {r.post && (r.post.deletedAt ? <p className="note">กระทู้: {r.post.title} (ถูกลบหรือซ่อนแล้ว)</p> : <Link to={`/board/${r.post.id}`}>กระทู้: {r.post.title}</Link>)}
          {r.bookingId && <p>รายการจองบริการ · {r.bookingId}</p>}
          {r.result && <p>ผลการจัดการ · {r.result}</p>}
          <div className="chips small" hidden={r.status === 'resolved' || r.status === 'dismissed'}>
            {r.status === 'open' && <button className="chip" disabled={busy} onClick={() => update(r.id, 'reviewing')}>รับเรื่อง</button>}
            <button className="chip" disabled={busy} onClick={() => update(r.id, 'resolved')}>จัดการแล้ว</button>
            <button className="chip" disabled={busy} onClick={() => update(r.id, 'dismissed')}>ไม่ผิดกติกา</button>
            {r.listing && r.listing.status !== 'hidden' && (
              <button className="chip bad" disabled={busy} onClick={() => { const reason = askReason('ซ่อนประกาศ'); if (reason) void run(() => api(`/admin/listings/${r.listing!.id}/hide`, { body: { reason } }), 'ซ่อนประกาศแล้ว').then(reload).catch(() => undefined); }}>ซ่อนประกาศ</button>
            )}
            {r.post && !r.post.deletedAt && (
              <button className="chip bad" disabled={busy} onClick={() => { const reason = askReason('ซ่อนกระทู้'); if (reason) void run(() => api(`/admin/posts/${r.post!.id}/hide`, { body: { reason } }), 'ซ่อนกระทู้แล้ว').then(reload).catch(() => undefined); }}>ซ่อนกระทู้</button>
            )}
            {r.order && (
              <button className="chip" onClick={() => { const reason = askReason('เปิดดูสลิป'); if (reason) void openSlip(r.order!.id, reason); }}>ดูสลิป</button>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}

async function openSlip(orderId: string, reason: string) {
  try {
    const blob = await fetchBlob(`/admin/orders/${orderId}/slip?reason=${encodeURIComponent(reason)}`);
    window.open(URL.createObjectURL(blob), '_blank');
  } catch {
    toast('ไม่มีสลิปของออเดอร์นี้', 'error');
  }
}

function UsersTab() {
  const [q, setQ] = useState('');
  const [onlyDeleted, setOnlyDeleted] = useState(false);
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(onlyDeleted ? { deleted: '1' } : {}) }).toString();
  const { data, reload } = useApi<UserRow[]>(`/admin/users${qs ? `?${qs}` : ''}`);
  const { busy, run } = useAction();
  const [phones, setPhones] = useState<Record<string, string>>({});
  return (
    <section className="sec">
      <input type="search" placeholder="ค้นหาชื่อเล่น ห้อง หรือเบอร์ 4 ตัวท้าย" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาสมาชิก" />
      <div className="chips small">
        <button className={`chip ${!onlyDeleted ? 'on' : ''}`} aria-pressed={!onlyDeleted} onClick={() => setOnlyDeleted(false)}>ทั้งหมด</button>
        <button className={`chip ${onlyDeleted ? 'on' : ''}`} aria-pressed={onlyDeleted} onClick={() => setOnlyDeleted(true)}>ลบโปรไฟล์แล้ว</button>
      </div>
      {!data && <Loading />}
      {data?.map((u) => (
        <article key={u.id} className="hc">
          <div className="kv">
            <b>{u.nickname}</b>
            <span className={`pill ${u.status === 'active' ? 'pill-ok' : 'pill-bad'}`}>{u.status === 'active' ? 'ใช้งาน' : u.status === 'deleted' ? 'ลบโปรไฟล์แล้ว' : 'พักบัญชี'}</span>
          </div>
          {u.status === 'deleted' && (
            <div className="note">
              {u.deletedAt && `ลบเมื่อ ${new Date(u.deletedAt).toLocaleString('th-TH')} · `}
              {u.deletedProfile
                ? [
                    `ชื่อเดิม ${u.deletedProfile.nickname ?? '—'}`,
                    `ตึก ${u.deletedProfile.building ?? '—'} ห้อง ${u.deletedProfile.room ?? u.room}`,
                    u.deletedProfile.email && `อีเมล ${u.deletedProfile.email}`,
                    u.deletedProfile.lineId && `LINE ${u.deletedProfile.lineId}`,
                    u.deletedProfile.promptpayId && `พร้อมเพย์ ${u.deletedProfile.promptpayId}`,
                    u.deletedProfile.bankName && `ธนาคาร ${u.deletedProfile.bankName} (${u.deletedProfile.bankAccountName ?? ''})`,
                  ].filter(Boolean).join(' · ')
                : `ห้อง ${u.room}`}
              {u.trades.length > 0 && (
                <details>
                  <summary>ประวัติซื้อขายก่อนลบ {u.trades.length} รายการ{u.trades.some((t) => t.reports > 0) && ` · มีเรื่องร้องเรียน ${u.trades.reduce((n, t) => n + t.reports, 0)}`}</summary>
                  <ul>
                    {u.trades.map((t) => (
                      <li key={`${t.id}-${t.role}`}>
                        #{t.number} {t.role === 'buyer' ? 'ซื้อจาก' : 'ขาย'} {t.what} · {(t.totalSatang / 100).toLocaleString('th-TH')} บาท · {t.status}{t.payment && ` / ${t.payment}`} · {new Date(t.placedAt).toLocaleDateString('th-TH')}{t.reports > 0 && ` · ⚠ ร้องเรียน ${t.reports}`}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
          <div className="note">
            {phones[u.id] ?? u.phoneMasked} {u.role === 'admin' && '· แอดมิน'} {u.shops.length > 0 && `· ร้าน ${u.shops.map((s) => s.name).join(', ')}`} {u.unpaidStrikes > 0 && `· ไม่จ่าย ${u.unpaidStrikes} ครั้ง`}
          </div>
          <div className="chips small">
            {!phones[u.id] && (
              <button className="chip" disabled={busy} onClick={() => { const reason = askReason('เปิดดูเบอร์เต็ม'); if (reason) void run(() => api<{ phone: string }>(`/admin/users/${u.id}/reveal-phone`, { body: { reason } })).then((r) => r && setPhones((p) => ({ ...p, [u.id]: r.phone }))).catch(() => undefined); }}>
                ดูเบอร์เต็ม
              </button>
            )}
            {u.role !== 'admin' && u.status !== 'deleted' && (
              <button className={`chip ${u.status === 'active' ? 'bad' : ''}`} disabled={busy} onClick={() => { const status = u.status === 'active' ? 'suspended' : 'active'; const reason = askReason(status === 'suspended' ? 'พักบัญชี' : 'คืนสิทธิ์'); if (reason) void run(() => api(`/admin/users/${u.id}/status`, { body: { status, reason } }), 'อัปเดตแล้ว').then(reload).catch(() => undefined); }}>
                {u.status === 'active' ? 'พักบัญชี' : 'คืนสิทธิ์'}
              </button>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}

function AuditTab() {
  const [page, setPage] = useState(1);
  const { data } = useApi<Paged<AuditRow>>(`/admin/audit?page=${page}&pageSize=50`);
  if (!data) return <Loading />;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return (
    <section className="box">
      <p className="note">บันทึกนี้แก้หรือลบไม่ได้ เก็บ 1 ปี</p>
      {data.items.map((a) => (
        <div key={a.id} className="audit-row">
          <div className="kv">
            <b>{a.action}</b>
            <span className="note">{formatThaiDateTime(a.at)}</span>
          </div>
          <div className="note">
            {a.actor} → {a.targetType} {a.targetId?.slice(-6)}
            {a.reason && ` · เหตุผล: ${a.reason}`}
          </div>
        </div>
      ))}
      <div className="pager">
        <button className="lnk" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹</button>
        <span>หน้า {page}/{pages}</span>
        <button className="lnk" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>›</button>
      </div>
    </section>
  );
}
