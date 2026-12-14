import { REPORT_REASONS, formatThaiDateTime, type Paged } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loading, Segmented, TopBar } from '../components/ui';
import { api } from '../lib/api';
import { toast, useAction, useApi } from '../lib/hooks';

type Health = { ordersToday: number; openShops: number; slipsWaiting: number; openReports: number; otpToday: number; otpFailRate: number; otpAlert: boolean; newUsers: number; dbMs: number; uptimeSeconds: number; requests: number; errors: number };
type ReportRow = { id: string; reason: keyof typeof REPORT_REASONS; detail: string | null; status: string; createdAt: string; reporter: { nickname: string; room: string }; order: { id: string; number: number; shop: { name: string } | null } | null; listing: { id: string; title: string; status: string } | null };
type UserRow = { id: string; nickname: string; room: string; status: string; role: string; phoneMasked: string; unpaidStrikes: number; shops: { name: string }[] };
type AuditRow = { id: string; action: string; targetType: string; targetId: string | null; reason: string | null; at: string; actor: string; after: unknown };

const askReason = (what: string) => {
  const r = prompt(`เหตุผลที่${what} (บันทึกใน audit log)`);
  return r && r.trim().length >= 3 ? r.trim() : null;
};

export function AdminPage() {
  const [tab, setTab] = useState<'health' | 'reports' | 'users' | 'audit'>('health');
  return (
    <>
      <TopBar title="แอดมิน" />
      <div className="pad">
        <Segmented label="แอดมิน" value={tab} onChange={setTab} options={[{ value: 'health', label: 'สุขภาพระบบ' }, { value: 'reports', label: 'รายงาน' }, { value: 'users', label: 'สมาชิก' }, { value: 'audit', label: 'Audit log' }]} />
      </div>
      {tab === 'health' && <HealthTab />}
      {tab === 'reports' && <ReportsTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'audit' && <AuditTab />}
    </>
  );
}

function HealthTab() {
  const { data } = useApi<Health>('/admin/health', { pollMs: 60_000 });
  if (!data) return <Loading />;
  return (
    <section className="pad">
      <div className="two">
        <div><b>{data.ordersToday}</b><span>ออเดอร์วันนี้</span></div>
        <div><b>{data.openShops}</b><span>ร้านเปิด</span></div>
        <div><b>{data.slipsWaiting}</b><span>สลิปรอตรวจ</span></div>
        <div><b>{data.openReports}</b><span>รายงานค้าง</span></div>
      </div>
      <div className={`banner ${data.otpAlert ? 'banner-bad' : ''}`}>OTP วันนี้ {data.otpToday} ครั้ง · ไม่สำเร็จ {data.otpFailRate}%{data.otpAlert && ' · เกิน 20% ตรวจผู้ให้บริการ SMS'}</div>
      <p className="note">สมาชิกใหม่วันนี้ {data.newUsers} คน</p>
      <p className="note">ฐานข้อมูลตอบกลับ {data.dbMs} ms · uptime {Math.floor(data.uptimeSeconds / 3600)} ชม. · requests {data.requests} · errors {data.errors}</p>
    </section>
  );
}

function ReportsTab() {
  const { data, reload } = useApi<ReportRow[]>('/admin/reports');
  const { busy, run } = useAction();
  if (!data) return <Loading />;
  const update = (id: string, status: string) => {
    const result = status === 'reviewing' ? null : prompt('ผลการจัดการ (ไม่บังคับ)') ?? '';
    void run(() => api(`/admin/reports/${id}`, { method: 'PATCH', body: { status, result } }), 'อัปเดตแล้ว').then(reload).catch(() => undefined);
  };
  return (
    <section className="sec">
      {data.length === 0 && <p className="note pad">ไม่มีเรื่องค้าง 🎉</p>}
      {data.map((r) => (
        <article key={r.id} className="hc">
          <div className="kv">
            <b>{REPORT_REASONS[r.reason] ?? r.reason}</b>
            <span className="pill">{r.status === 'open' ? 'ใหม่' : 'กำลังดู'}</span>
          </div>
          <div className="note">โดย {r.reporter.nickname} ห้อง {r.reporter.room} · {formatThaiDateTime(r.createdAt)}</div>
          {r.order && <Link to={`/order/${r.order.id}`}>ออเดอร์ #{r.order.number} {r.order.shop?.name}</Link>}
          {r.listing && <Link to={`/listing/${r.listing.id}`}>ประกาศ: {r.listing.title}</Link>}
          {r.detail && <p>{r.detail}</p>}
          <div className="chips small">
            {r.status === 'open' && <button className="chip" disabled={busy} onClick={() => update(r.id, 'reviewing')}>รับเรื่อง</button>}
            <button className="chip" disabled={busy} onClick={() => update(r.id, 'resolved')}>จัดการแล้ว</button>
            <button className="chip" disabled={busy} onClick={() => update(r.id, 'dismissed')}>ไม่ผิดกติกา</button>
            {r.listing && r.listing.status !== 'hidden' && (
              <button className="chip bad" disabled={busy} onClick={() => { const reason = askReason('ซ่อนประกาศ'); if (reason) void run(() => api(`/admin/listings/${r.listing!.id}/hide`, { body: { reason } }), 'ซ่อนประกาศแล้ว').then(reload).catch(() => undefined); }}>ซ่อนประกาศ</button>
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
  const { fetchBlob } = await import('../lib/api');
  try {
    const blob = await fetchBlob(`/admin/orders/${orderId}/slip?reason=${encodeURIComponent(reason)}`);
    window.open(URL.createObjectURL(blob), '_blank');
  } catch {
    toast('ไม่มีสลิปของออเดอร์นี้', 'error');
  }
}

function UsersTab() {
  const [q, setQ] = useState('');
  const { data, reload } = useApi<UserRow[]>(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  const { busy, run } = useAction();
  const [phones, setPhones] = useState<Record<string, string>>({});
  return (
    <section className="sec">
      <input type="search" placeholder="ค้นหาชื่อเล่น เลขห้อง หรือเบอร์ 4 ตัวท้าย" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาสมาชิก" />
      {!data && <Loading />}
      {data?.map((u) => (
        <article key={u.id} className="hc">
          <div className="kv">
            <b>{u.nickname} · ห้อง {u.room}</b>
            <span className={`pill ${u.status === 'active' ? 'pill-ok' : 'pill-bad'}`}>{u.status === 'active' ? 'ใช้งาน' : 'พักบัญชี'}</span>
          </div>
          <div className="note">
            {phones[u.id] ?? u.phoneMasked} {u.role === 'admin' && '· แอดมิน'} {u.shops.length > 0 && `· ร้าน ${u.shops.map((s) => s.name).join(', ')}`} {u.unpaidStrikes > 0 && `· ไม่จ่าย ${u.unpaidStrikes} ครั้ง`}
          </div>
          <div className="chips small">
            {!phones[u.id] && (
              <button className="chip" disabled={busy} onClick={() => { const reason = askReason('เปิดดูเบอร์เต็ม'); if (reason) void run(() => api<{ phone: string }>(`/admin/users/${u.id}/reveal-phone`, { body: { reason } })).then((r) => r && setPhones((p) => ({ ...p, [u.id]: r.phone }))).catch(() => undefined); }}>
                ดูเบอร์เต็ม
              </button>
            )}
            {u.role !== 'admin' && (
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
