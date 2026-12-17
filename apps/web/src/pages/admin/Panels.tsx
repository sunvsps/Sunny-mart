import { useState } from 'react';
import { Loading } from '../../components/ui';
import { ApiFailure, api, apiUrl } from '../../lib/api';
import { toast, useApi } from '../../lib/hooks';
import { adminAction, announceAdminChange, askText, auditLabel, ErrorLine, money, Pill, reportReason, ReportStatus, showSlip, useInspect, UserStatus, when } from './kit';

type Person = { id: string; nickname: string; status?: string };

function PanelHead({ title, close, children }: { title: string; close: () => void; children?: React.ReactNode }) {
  return <header className="admin-drawer-head"><div><h2>{title}</h2>{children}</div><button className="admin-btn ghost" onClick={close} aria-label="ปิด">ปิด ✕</button></header>;
}
const PersonLink = ({ person }: { person: Person | null | undefined }) => {
  const inspect = useInspect();
  if (!person) return <>—</>;
  return <button className="admin-link" onClick={() => inspect('user', person.id)}>{person.nickname}</button>;
};

// ───── order ─────

const steps = { placedAt: 'สั่งซื้อ', acceptedAt: 'ร้านรับรายการ', droppedAt: 'ส่งมอบ', payRequestedAt: 'แจ้งชำระเงิน', slipAt: 'ส่งสลิป', completedAt: 'สำเร็จ', cancelledAt: 'ยกเลิก' } as const;
type OrderDetail = Record<keyof typeof steps, string | null> & {
  id: string; number: number; status: string; endedAt: string | null; cancelReason: string | null; totalSatang: number; gpSatang: number; zone: string; note: string | null;
  shop: { id: string; name: string } | null; listing: { id: string; title: string } | null; buyer: Person & { room: string }; seller: Person | null;
  payment: { status: string; method: string; hasSlip: boolean; confirmedAt: string | null } | null;
  items: { name: string; qty: number; unitPriceSatang: number }[];
  reports: { id: string; reason: string; status: string }[];
  canCancel: boolean; canConfirmPayment: boolean;
};

export function OrderPanel({ id, close }: { id: string; close: () => void }) {
  const { data, error, reload } = useApi<OrderDetail>('/admin/orders/' + id);
  const inspect = useInspect();
  const after = async (ok: boolean) => { if (ok) { await reload(); announceAdminChange(); } };
  if (error) return <><PanelHead title="ออเดอร์" close={close} /><ErrorLine error={error} reload={reload} /></>;
  if (!data) return <><PanelHead title="ออเดอร์" close={close} /><Loading /></>;
  const events: { time: string; label: string }[] = (Object.keys(steps) as (keyof typeof steps)[]).flatMap((key) => (data[key] ? [{ time: data[key]!, label: steps[key] }] : []));
  if (data.status === 'rejected' && data.endedAt) events.push({ time: data.endedAt, label: 'ร้านปฏิเสธรายการ' });
  return <>
    <PanelHead title={`ออเดอร์ #${data.number}`} close={close}><Pill status={data.status} /> {data.payment && <Pill status={data.payment.status} />}</PanelHead>
    <div className="admin-drawer-body">
      <dl className="admin-facts">
        <dt>{data.shop ? 'ร้าน' : 'ประกาศ'}</dt><dd>{data.shop ? <button className="admin-link" onClick={() => inspect('shop', data.shop!.id)}>{data.shop.name}</button> : data.listing?.title}</dd>
        <dt>ผู้ขาย</dt><dd><PersonLink person={data.seller} /></dd>
        <dt>ผู้ซื้อ</dt><dd><PersonLink person={data.buyer} /> · ห้อง {data.buyer.room} · ส่งที่ {data.zone === 'door' ? 'หน้าห้อง' : `อาคาร ${data.zone}`}</dd>
        <dt>ยอดรวม</dt><dd>{money(data.totalSatang)}{data.gpSatang > 0 && ` · GP ${money(data.gpSatang)}`}</dd>
        {data.note && <><dt>หมายเหตุลูกค้า</dt><dd>{data.note}</dd></>}
        {data.cancelReason && <><dt>เหตุผลที่ยกเลิก</dt><dd>{data.cancelReason}</dd></>}
      </dl>
      <div className="admin-actions">
        {data.payment?.hasSlip && <button className="admin-btn" onClick={() => void showSlip(data.id, data.number)}>ดูสลิป</button>}
        {data.canConfirmPayment && <button className="admin-btn primary" onClick={() => void adminAction(`ยืนยันว่าได้รับเงินของออเดอร์ #${data.number}`, `/admin/orders/${data.id}/confirm-payment`, {}, { note: 'ใช้เมื่อตรวจสลิปและหลักฐานแล้วว่าเงินเข้าจริง ระบบจะแจ้งทั้งผู้ซื้อและผู้ขาย', ok: 'ยืนยันการชำระเงินแล้ว' }).then(after)}>ยืนยันว่าได้รับเงิน</button>}
        {data.canCancel && <button className="admin-btn danger" onClick={() => void adminAction(`ยกเลิกออเดอร์ #${data.number}`, `/admin/orders/${data.id}/cancel`, {}, { danger: true, confirm: 'ยกเลิกออเดอร์', note: 'ผู้ซื้อและผู้ขายจะได้รับแจ้งพร้อมเหตุผลนี้', ok: 'ยกเลิกออเดอร์แล้ว' }).then(after)}>ยกเลิกออเดอร์</button>}
      </div>
      <h3>รายการสั่งซื้อ</h3>
      <ul className="admin-list">{data.items.map((item, i) => <li key={i}>{item.qty} × {item.name} <span>{money(item.unitPriceSatang)} / ชิ้น</span></li>)}</ul>
      <h3>ลำดับเหตุการณ์</h3>
      <ol className="admin-timeline">{events.sort((a, b) => a.time.localeCompare(b.time)).map((e) => <li key={e.label}><b>{e.label}</b> {when(e.time)}</li>)}</ol>
      <h3>เรื่องร้องเรียน ({data.reports.length})</h3>
      {data.reports.length ? <ul className="admin-list">{data.reports.map((r) => <li key={r.id}>{reportReason(r.reason)} <ReportStatus status={r.status} /></li>)}</ul> : <p className="admin-muted">ไม่มี</p>}
    </div>
  </>;
}

// ───── member ─────

type TradeRow = { id: string; number: number; status: string; placedAt: string; totalSatang: number; shop: { name: string } | null; listing: { title: string } | null; reports: number };

type UserDetail = {
  id: string; nickname: string; room: string; building: string; status: string; role: string; phoneMasked: string;
  email: string | null; emailVerified: boolean; lineLinked: boolean; unpaidStrikes: number; createdAt: string;
  shops: { id: string; name: string; status: string; suspendedAt: string | null }[]; provider: { id: string; name: string } | null;
  counts: { orders: number; listings: number; posts: number; reports: number; reviews: number };
  recentOrders: TradeRow[]; recentSales: TradeRow[];
  deletedAt: string | null;
  deletedProfile: { nickname?: string; room?: string; building?: string; phoneLast4?: string | null; email?: string | null; lineId?: string | null; promptpayId?: string | null;
    bankName?: string | null; bankAccountName?: string | null; unpaidStrikes?: number; memberSince?: string } | null;
  reportsBy: { id: string; reason: string; status: string; createdAt: string }[];
  history: { id: string; action: string; reason: string | null; at: string; admin: string | null }[];
};

function TradeItem({ o }: { o: TradeRow }) {
  const inspect = useInspect();
  return <li><button className="admin-link" onClick={() => inspect('order', o.id)}>#{o.number}</button> {o.shop?.name ?? o.listing?.title} · {money(o.totalSatang)} · {when(o.placedAt)} <Pill status={o.status} />{o.reports > 0 && <span className="admin-pill bad">ร้องเรียน {o.reports}</span>}</li>;
}

export function UserPanel({ id, close }: { id: string; close: () => void }) {
  const { data, error, reload } = useApi<UserDetail>('/admin/users/' + id);
  const inspect = useInspect();
  const [phone, setPhone] = useState('');
  const after = async (ok: boolean) => { if (ok) { await reload(); announceAdminChange(); } };
  if (error) return <><PanelHead title="สมาชิก" close={close} /><ErrorLine error={error} reload={reload} /></>;
  if (!data) return <><PanelHead title="สมาชิก" close={close} /><Loading /></>;
  const revealPhone = async () => {
    const reason = await askText({ title: `เปิดดูเบอร์เต็มของ ${data.nickname}`, label: 'เหตุผล (บันทึกในประวัติการทำงาน)', confirm: 'เปิดดูเบอร์' });
    if (!reason) return;
    try { setPhone((await api<{ phone: string }>(`/admin/users/${data.id}/reveal-phone`, { body: { reason } })).phone); await reload(); }
    catch (e) { toast(e instanceof ApiFailure ? e.message : 'เปิดดูเบอร์ไม่สำเร็จ', 'error'); }
  };
  const suspend = data.status === 'active';
  return <>
    <PanelHead title={data.nickname} close={close}><UserStatus status={data.status} />{data.role === 'admin' && <span className="admin-pill ok">รับแจ้งเตือนแอดมิน</span>}</PanelHead>
    <div className="admin-drawer-body">
      <dl className="admin-facts">
        <dt>ห้อง</dt><dd>{data.room} · อาคาร {data.building}</dd>
        <dt>เบอร์โทร</dt><dd>{phone || data.phoneMasked} {!phone && data.phoneMasked !== '—' && <button className="admin-link" onClick={() => void revealPhone()}>ดูเบอร์เต็ม</button>}</dd>
        <dt>อีเมล</dt><dd>{data.email ? `${data.email}${data.emailVerified ? ' (ยืนยันแล้ว)' : ''}` : '—'}{data.lineLinked && ' · เชื่อม LINE แล้ว'}</dd>
        <dt>สมัครเมื่อ</dt><dd>{when(data.createdAt)}</dd>
        <dt>ไม่จ่ายเงิน</dt><dd>{data.unpaidStrikes} ครั้ง {data.unpaidStrikes > 0 && <span className="admin-muted">(ครบ 2 ครั้งระบบพักบัญชีอัตโนมัติ)</span>}</dd>
        <dt>ร้าน / บริการ</dt><dd>{data.shops.map((s) => <button key={s.id} className="admin-link" onClick={() => inspect('shop', s.id)}>{s.name}{s.suspendedAt && ' (ถูกระงับ)'}</button>)}{data.provider && <span> บริการ {data.provider.name}</span>}{!data.shops.length && !data.provider && '—'}</dd>
        <dt>กิจกรรม</dt><dd>สั่งซื้อ {data.counts.orders} · ประกาศ {data.counts.listings} · กระทู้ {data.counts.posts} · รีวิว {data.counts.reviews} · ร้องเรียน {data.counts.reports}</dd>
      </dl>
      {data.status === 'deleted' && <>
        <h3>ข้อมูลก่อนลบบัญชี{data.deletedAt && ` (ลบเมื่อ ${when(data.deletedAt)})`}</h3>
        {data.deletedProfile ? <dl className="admin-facts">
          <dt>ชื่อเดิม</dt><dd>{data.deletedProfile.nickname ?? '—'}</dd>
          <dt>ห้อง</dt><dd>{data.deletedProfile.room ?? data.room} · อาคาร {data.deletedProfile.building ?? data.building}</dd>
          <dt>เบอร์โทร</dt><dd>{data.deletedProfile.phoneLast4 ? `xxx-xxx-${data.deletedProfile.phoneLast4}` : '—'} <span className="admin-muted">(กด "ดูเบอร์เต็ม" ด้านบนได้)</span></dd>
          <dt>อีเมล / LINE</dt><dd>{data.deletedProfile.email ?? '—'} · {data.deletedProfile.lineId ?? '—'}</dd>
          <dt>บัญชีรับเงิน</dt><dd>{[data.deletedProfile.promptpayId && `พร้อมเพย์ ${data.deletedProfile.promptpayId}`, data.deletedProfile.bankName && `${data.deletedProfile.bankName} (${data.deletedProfile.bankAccountName ?? ''})`].filter(Boolean).join(' · ') || '—'}</dd>
          <dt>ไม่จ่ายเงินตอนลบ</dt><dd>{data.deletedProfile.unpaidStrikes ?? 0} ครั้ง</dd>
          {data.deletedProfile.memberSince && <><dt>เป็นสมาชิกตั้งแต่</dt><dd>{when(data.deletedProfile.memberSince)}</dd></>}
        </dl> : <p className="admin-muted">ไม่มีข้อมูลก่อนลบ (ลบก่อนระบบเริ่มเก็บ หรือเกิน 1 ปีแล้ว)</p>}
      </>}
      {data.status !== 'deleted' && <div className="admin-actions">
        <button className={`admin-btn ${suspend ? 'danger' : 'primary'}`} onClick={() => void adminAction(suspend ? `พักบัญชี ${data.nickname}` : `คืนสิทธิ์ ${data.nickname}`, `/admin/users/${data.id}/status`, { status: suspend ? 'suspended' : 'active' },
          { danger: suspend, confirm: suspend ? 'พักบัญชี' : 'คืนสิทธิ์', note: suspend ? 'ผู้ใช้จะถูกออกจากระบบทุกเครื่องทันที และร้าน/ประกาศของเขาจะไม่แสดง' : 'คืนสิทธิ์และล้างจำนวนครั้งที่ไม่จ่ายเงิน', ok: 'อัปเดตแล้ว' }).then(after)}>{suspend ? 'พักบัญชี' : 'คืนสิทธิ์'}</button>
        {data.status === 'active' && <button className="admin-btn" onClick={() => void adminAction(data.role === 'admin' ? `เลิกส่งแจ้งเตือนแอดมินให้ ${data.nickname}` : `ตั้ง ${data.nickname} เป็นผู้รับแจ้งเตือนแอดมิน`, `/admin/users/${data.id}/role`, { role: data.role === 'admin' ? 'member' : 'admin' },
          { note: 'ผู้รับแจ้งเตือนจะได้รับแจ้งในแอปเมื่อมีเรื่องร้องเรียนใหม่ และเห็นทางลัดไปหน้าแอดมิน แต่ยังต้องเข้าสู่ระบบด้วยบัญชีแอดมินเพื่อจัดการ', ok: 'อัปเดตแล้ว' }).then(after)}>{data.role === 'admin' ? 'เลิกรับแจ้งเตือนแอดมิน' : 'ตั้งเป็นผู้รับแจ้งเตือนแอดมิน'}</button>}
      </div>}
      <h3>ออเดอร์ล่าสุดที่สั่ง</h3>
      {data.recentOrders.length ? <ul className="admin-list">{data.recentOrders.map((o) => <TradeItem key={o.id} o={o} />)}</ul> : <p className="admin-muted">ยังไม่เคยสั่ง</p>}
      <h3>ออเดอร์ล่าสุดที่ขาย</h3>
      {data.recentSales.length ? <ul className="admin-list">{data.recentSales.map((o) => <TradeItem key={o.id} o={o} />)}</ul> : <p className="admin-muted">ยังไม่เคยขาย</p>}
      <h3>เรื่องที่เขาร้องเรียน</h3>
      {data.reportsBy.length ? <ul className="admin-list">{data.reportsBy.map((r) => <li key={r.id}>{reportReason(r.reason)} · {when(r.createdAt)} <ReportStatus status={r.status} /></li>)}</ul> : <p className="admin-muted">ไม่มี</p>}
      <h3>ประวัติที่แอดมินและระบบทำกับบัญชีนี้</h3>
      {data.history.length ? <ul className="admin-list">{data.history.map((h) => <li key={h.id}><b>{auditLabel(h.action)}</b> · {when(h.at)}{h.admin && ` · โดย ${h.admin}`}{h.reason && <><br /><span className="admin-muted">เหตุผล: {h.reason}</span></>}</li>)}</ul> : <p className="admin-muted">ไม่มี</p>}
    </div>
  </>;
}

// ───── shop ─────

type ShopDetail = {
  id: string; name: string; category: string; photoUrl: string | null; bio: string | null; mode: string; status: string; gpBps: number;
  suspendedAt: string | null; suspendReason: string | null; createdAt: string; owner: Person & { room: string };
  menu: { id: string; name: string; priceSatang: number; soldOut: string; archivedAt: string | null }[];
  counts: { orders: number; reviews: number; completed: number; hiddenReviews: number }; rating: { avg: number; count: number } | null;
};

export function ShopPanel({ id, close }: { id: string; close: () => void }) {
  const { data, error, reload } = useApi<ShopDetail>('/admin/shops/' + id);
  const after = async (ok: boolean) => { if (ok) { await reload(); announceAdminChange(); } };
  if (error) return <><PanelHead title="ร้านค้า" close={close} /><ErrorLine error={error} reload={reload} /></>;
  if (!data) return <><PanelHead title="ร้านค้า" close={close} /><Loading /></>;
  const setGp = async () => {
    const value = await askText({ title: `ตั้ง GP ของ ${data.name}`, label: 'GP (%) 0–10', type: 'number', initial: String(data.gpBps / 100), confirm: 'ถัดไป', note: 'ช่วงทดลองใช้ GP 0% ค่านี้มีผลกับออเดอร์ใหม่เท่านั้น', optional: true });
    if (value === null) return;
    const pct = Number(value);
    if (!Number.isFinite(pct) || pct < 0 || pct > 10) return void askText({ title: 'GP ต้องอยู่ระหว่าง 0 ถึง 10%', confirm: 'ตกลง', optional: true });
    await after(await adminAction(`ตั้ง GP ${pct}% ให้ ${data.name}`, `/admin/shops/${data.id}/gp`, { gpBps: Math.round(pct * 100) }, { ok: 'ตั้ง GP แล้ว' }));
  };
  return <>
    <PanelHead title={data.name} close={close}>{data.suspendedAt ? <Pill status="suspended" /> : <Pill status={data.status} />}</PanelHead>
    <div className="admin-drawer-body">
      {data.suspendedAt && <p className="admin-banner bad">ระงับเมื่อ {when(data.suspendedAt)} · {data.suspendReason}</p>}
      <dl className="admin-facts">
        <dt>เจ้าของร้าน</dt><dd><PersonLink person={data.owner} /> · ห้อง {data.owner.room}</dd>
        <dt>หมวด / โหมด</dt><dd>{data.category} · {data.mode === 'round' ? 'รอบส่ง (พรีออเดอร์)' : 'สั่งได้ทันที'}</dd>
        <dt>GP</dt><dd>{data.gpBps / 100}% <button className="admin-link" onClick={() => void setGp()}>เปลี่ยน</button></dd>
        <dt>ออเดอร์</dt><dd>ทั้งหมด {data.counts.orders} · สำเร็จ {data.counts.completed}</dd>
        <dt>คะแนนรีวิว</dt><dd>{data.rating ? `${data.rating.avg} จาก ${data.rating.count} รีวิว` : '—'}{data.counts.hiddenReviews > 0 && ` · ซ่อนแล้ว ${data.counts.hiddenReviews}`}</dd>
        {data.bio && <><dt>แนะนำร้าน</dt><dd>{data.bio}</dd></>}
        <dt>เปิดร้านเมื่อ</dt><dd>{when(data.createdAt)}</dd>
      </dl>
      <div className="admin-actions">
        {data.suspendedAt
          ? <button className="admin-btn primary" onClick={() => void adminAction(`ปลดระงับ ${data.name}`, `/admin/shops/${data.id}/unsuspend`, {}, { note: 'ร้านจะยังพักอยู่ เจ้าของร้านกดเปิดร้านเองเมื่อพร้อม', ok: 'ปลดระงับแล้ว' }).then(after)}>ปลดระงับร้าน</button>
          : <button className="admin-btn danger" onClick={() => void adminAction(`ระงับ ${data.name}`, `/admin/shops/${data.id}/suspend`, {}, { danger: true, confirm: 'ระงับร้าน', note: 'ร้านจะหายจากหน้าตลาดทันที เจ้าของร้านเปิดเองไม่ได้จนกว่าแอดมินจะปลดระงับ ออเดอร์ที่ค้างอยู่ยังดำเนินต่อได้', ok: 'ระงับร้านแล้ว' }).then(after)}>ระงับร้าน</button>}
      </div>
      <h3>เมนู ({data.menu.filter((m) => !m.archivedAt).length} แสดงอยู่)</h3>
      <ul className="admin-list">{data.menu.map((m) => <li key={m.id} className={m.archivedAt ? 'muted' : ''}>
        {m.name} · {money(m.priceSatang)} {m.archivedAt ? <span className="admin-pill bad">ซ่อน/ลบแล้ว</span> : m.soldOut !== 'no' && <span className="admin-pill warn">หมด</span>}
        {m.archivedAt
          ? <button className="admin-link" onClick={() => void adminAction(`คืนเมนู ${m.name}`, `/admin/menu/${m.id}/restore`, {}, { ok: 'คืนเมนูแล้ว' }).then(after)}>คืนเมนู</button>
          : <button className="admin-link bad" onClick={() => void adminAction(`ซ่อนเมนู ${m.name}`, `/admin/menu/${m.id}/hide`, {}, { danger: true, confirm: 'ซ่อนเมนู', ok: 'ซ่อนเมนูแล้ว' }).then(after)}>ซ่อน</button>}
      </li>)}</ul>
    </div>
  </>;
}

// ───── board post ─────

type PostDetail = {
  id: string; title: string; tag: string; body: string; photoUrls: string[]; createdAt: string; deletedAt: string | null; hiddenByAdmin: boolean; author: Person;
  comments: { id: string; body: string; photoUrls: string[]; createdAt: string; hiddenAt: string | null; deletedAt: string | null; parentId: string | null; author: Person }[];
};

export function PostPanel({ id, close }: { id: string; close: () => void }) {
  const { data, error, reload } = useApi<PostDetail>('/admin/posts/' + id);
  const after = async (ok: boolean) => { if (ok) { await reload(); announceAdminChange(); } };
  if (error) return <><PanelHead title="กระทู้" close={close} /><ErrorLine error={error} reload={reload} /></>;
  if (!data) return <><PanelHead title="กระทู้" close={close} /><Loading /></>;
  return <>
    <PanelHead title={data.title} close={close}>{data.deletedAt ? <span className="admin-pill bad">{data.hiddenByAdmin ? 'แอดมินซ่อน' : 'เจ้าของลบ'}</span> : <span className="admin-pill ok">แสดงอยู่</span>}</PanelHead>
    <div className="admin-drawer-body">
      <p className="admin-muted">โดย <PersonLink person={data.author} /> · {when(data.createdAt)}</p>
      <p className="admin-prose">{data.body || <span className="admin-muted">(ไม่มีเนื้อหา)</span>}</p>
      {data.photoUrls.length > 0 && <div className="admin-photos">{data.photoUrls.map((u) => <img key={u} src={apiUrl(u)} alt="" />)}</div>}
      <div className="admin-actions">
        {!data.deletedAt && <button className="admin-btn danger" onClick={() => void adminAction(`ซ่อนกระทู้ "${data.title}"`, `/admin/posts/${data.id}/hide`, {}, { danger: true, confirm: 'ซ่อนกระทู้', note: 'เจ้าของกระทู้จะได้รับแจ้งพร้อมเหตุผล', ok: 'ซ่อนกระทู้แล้ว' }).then(after)}>ซ่อนกระทู้</button>}
        {data.deletedAt && data.hiddenByAdmin && <button className="admin-btn primary" onClick={() => void adminAction(`คืนกระทู้ "${data.title}"`, `/admin/posts/${data.id}/restore`, {}, { ok: 'คืนกระทู้แล้ว' }).then(after)}>คืนกระทู้</button>}
      </div>
      <h3>ความคิดเห็น ({data.comments.length})</h3>
      {data.comments.length ? <ul className="admin-list">{data.comments.map((c) => <li key={c.id} className={c.hiddenAt || c.deletedAt ? 'muted' : ''}>
        {c.parentId && '↳ '}<PersonLink person={c.author} />: {c.body} <span className="admin-muted">{when(c.createdAt)}</span> {c.hiddenAt && <span className="admin-pill bad">ซ่อนแล้ว</span>}{c.deletedAt && <span className="admin-pill warn">เจ้าของลบ</span>}
        {c.deletedAt ? null : c.hiddenAt
          ? <button className="admin-link" onClick={() => void adminAction('คืนความคิดเห็น', `/admin/comments/${c.id}/unhide`, {}, { ok: 'คืนความคิดเห็นแล้ว' }).then(after)}>คืน</button>
          : <button className="admin-link bad" onClick={() => void adminAction('ซ่อนความคิดเห็น', `/admin/comments/${c.id}/hide`, {}, { danger: true, confirm: 'ซ่อน', ok: 'ซ่อนความคิดเห็นแล้ว' }).then(after)}>ซ่อน</button>}
      </li>)}</ul> : <p className="admin-muted">ไม่มี</p>}
    </div>
  </>;
}

