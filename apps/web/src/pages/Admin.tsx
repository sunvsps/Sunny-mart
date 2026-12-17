import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Loading } from '../components/ui';
import { adminTokenStore, ApiFailure, api } from '../lib/api';
import { AdminPerformance } from './AdminPerformance';
import { BoardTab, BroadcastTab, ListingsTab, ReviewsTab, ServicesTab, ShopsTab } from './admin/ContentTabs';
import { InspectContext, ModalHost, openModal, type Inspect } from './admin/kit';
import { OrderPanel, PostPanel, ShopPanel, UserPanel } from './admin/Panels';
import { AuditTab, HealthTab, OrdersTab, ReportsTab, SystemTab, UsersTab, type Section } from './admin/Tabs';

const NAV: { group: string; items: [Section, string][] }[] = [
  { group: 'งานประจำวัน', items: [['health', 'ภาพรวมวันนี้'], ['orders', 'ออเดอร์และการชำระเงิน'], ['reports', 'เรื่องร้องเรียน']] },
  { group: 'ดูแลเนื้อหา', items: [['shops', 'ร้านค้า'], ['listings', 'ประกาศซื้อขาย'], ['board', 'กระทู้ลูกบ้าน'], ['services', 'บริการและการจอง'], ['reviews', 'รีวิว']] },
  { group: 'ลูกบ้าน', items: [['users', 'สมาชิก'], ['broadcast', 'ประกาศถึงลูกบ้าน']] },
  { group: 'รายงานและระบบ', items: [['performance', 'ยอดขายและรายงาน'], ['system', 'สถานะระบบ'], ['audit', 'ประวัติการทำงาน']] },
];
const TITLES = Object.fromEntries(NAV.flatMap((g) => g.items)) as Record<Section, string>;

/** Renew the 1-hour admin token well before it runs out while the console stays open. */
const REFRESH_EVERY_MS = 20 * 60_000;

export function AdminPage() {
  const [adminUser, setAdminUser] = useState<string | null>(null);
  const [checking, setChecking] = useState(Boolean(adminTokenStore.get()));
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!adminTokenStore.get()) return;
    void api<{ username: string }>('/admin/session').then((s) => setAdminUser(s.username)).catch(() => adminTokenStore.set(null)).finally(() => setChecking(false));
  }, []);

  // A 401 anywhere in the console clears the token: go straight back to the login screen and say why.
  useEffect(() => adminTokenStore.subscribe((token) => {
    if (token) return;
    setAdminUser((was) => {
      if (was) setNotice('หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบอีกครั้ง');
      return null;
    });
  }), []);

  useEffect(() => {
    if (!adminUser) return;
    const renew = () => void api<{ accessToken: string }>('/admin/session/refresh', { method: 'POST' }).then((r) => adminTokenStore.set(r.accessToken)).catch(() => undefined);
    const t = setInterval(renew, REFRESH_EVERY_MS);
    return () => clearInterval(t);
  }, [adminUser]);

  if (checking) return <div className="admin-login-page"><Loading /></div>;
  if (!adminUser) return <AdminLogin notice={notice} onIn={(name) => { setNotice(''); setAdminUser(name); }} />;
  return <AdminConsole adminUser={adminUser} signOut={() => { setNotice(''); adminTokenStore.set(null); }} />;
}

function AdminLogin({ notice, onIn }: { notice: string; onIn: (username: string) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needCode, setNeedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    void api<{ username: string; accessToken: string }>('/auth/admin/login', { body: { username: username.trim(), password, ...(needCode ? { code: code.trim() } : {}) } }, false)
      .then((r) => { adminTokenStore.set(r.accessToken); onIn(r.username); })
      .catch((err) => {
        if (err instanceof ApiFailure && err.code === 'totp_required') { setNeedCode(true); return; }
        setError(err instanceof ApiFailure ? err.message : 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
      })
      .finally(() => setBusy(false));
  };
  return <main className="admin-login-page"><section className="admin-login-card">
    <div className="admin-mark">SM<span> / CONTROL</span></div>
    <p className="admin-eyebrow">SUNNY MART · ADMINISTRATION</p>
    <h1>ยินดีต้อนรับกลับ</h1><p className="admin-subtitle">เข้าสู่ระบบเพื่อจัดการตลาดลูกบ้าน</p>
    {notice && <p className="admin-login-notice" role="status">{notice}</p>}
    <form onSubmit={submit}>
      <label htmlFor="admin-username">Username</label><input id="admin-username" type="text" autoComplete="username" autoCapitalize="none" required value={username} disabled={needCode} onChange={(e) => setUsername(e.target.value)} placeholder="ชื่อผู้ใช้แอดมินของคุณ" />
      <label htmlFor="admin-password">รหัสผ่าน</label><input id="admin-password" type="password" autoComplete="current-password" required value={password} disabled={needCode} onChange={(e) => setPassword(e.target.value)} placeholder="กรอกรหัสผ่าน" />
      {needCode && <>
        <label htmlFor="admin-code">รหัส 6 หลักจากแอปยืนยันตัวตน</label>
        <input id="admin-code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" />
      </>}
      {error && <p className="admin-login-error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'กำลังเข้าสู่ระบบ…' : needCode ? 'ยืนยันรหัส' : 'เข้าสู่ระบบแอดมิน'} <span>→</span></button>
      {needCode && <button type="button" className="admin-login-back" onClick={() => { setNeedCode(false); setCode(''); setError(''); }}>เปลี่ยนบัญชี</button>}
    </form>
    <p className="admin-login-foot">สำหรับผู้ดูแลระบบที่ได้รับอนุญาตเท่านั้น แต่ละคนใช้บัญชีของตัวเอง ทุกการกระทำถูกบันทึกชื่อผู้ทำ</p>
  </section></main>;
}

function AdminConsole({ adminUser, signOut }: { adminUser: string; signOut: () => void }) {
  const [tab, setTab] = useState<Section>('health');
  const [filter, setFilter] = useState('');
  const go = useCallback((section: Section, next = '') => { setFilter(next); setTab(section); window.scrollTo(0, 0); }, []);
  const inspect: Inspect = useCallback((kind, id) => {
    const Panel = { order: OrderPanel, user: UserPanel, shop: ShopPanel, post: PostPanel }[kind];
    openModal((close) => <Panel id={id} close={close} />, { panel: true });
  }, []);
  return <InspectContext.Provider value={inspect}>
    <div className="admin-console">
      <aside className="admin-sidebar"><div className="admin-mark">SM<span> / CONTROL</span></div><p className="admin-eyebrow">SUNNY MART</p><div className="admin-side-title">ศูนย์จัดการ</div>
        <nav aria-label="เมนูแอดมิน">{NAV.map((g) => <div key={g.group} className="admin-nav-group"><p>{g.group}</p>{g.items.map(([key, text]) =>
          <button key={key} aria-current={tab === key ? 'page' : undefined} className={tab === key ? 'active' : ''} onClick={() => go(key)}>{text}</button>)}</div>)}</nav>
        <div className="admin-sidebar-bottom"><p>{adminUser} · ผู้ดูแล</p><button onClick={signOut}>ออกจากระบบ ↗</button></div>
      </aside>
      <main className="admin-main"><header className="admin-header"><div><p className="admin-eyebrow">ADMINISTRATION / {tab.toUpperCase()}</p><h1>{TITLES[tab]}</h1></div><span className="admin-avatar" title={adminUser}>{adminUser.slice(0, 1).toUpperCase()}</span></header>
        <div className="admin-content">
          {tab === 'health' && <HealthTab navigate={go} />}
          {tab === 'orders' && <OrdersTab key={'orders-' + filter} initialQueue={filter} />}
          {tab === 'reports' && <ReportsTab key={'reports-' + filter} initialFilter={filter} />}
          {tab === 'shops' && <ShopsTab key={'shops-' + filter} initialFilter={filter} />}
          {tab === 'listings' && <ListingsTab />}
          {tab === 'board' && <BoardTab />}
          {tab === 'services' && <ServicesTab />}
          {tab === 'reviews' && <ReviewsTab />}
          {tab === 'users' && <UsersTab />}
          {tab === 'broadcast' && <BroadcastTab />}
          {tab === 'performance' && <AdminPerformance />}
          {tab === 'system' && <SystemTab />}
          {tab === 'audit' && <AuditTab />}
        </div>
      </main>
    </div>
    <ModalHost />
  </InspectContext.Provider>;
}
