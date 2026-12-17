import { REPORT_REASONS, formatThaiDateTime } from '@sunnymart/shared';
import { createContext, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiFailure, api, fetchBlob } from '../../lib/api';
import { toast } from '../../lib/hooks';

// ───── labels ─────

export const STATUS_LABELS: Record<string, string> = {
  // orders
  pending: 'รอรับรายการ', accepted: 'รับแล้ว', dropped: 'ส่งแล้ว', completed: 'สำเร็จ', cancelled: 'ยกเลิก', rejected: 'ปฏิเสธ',
  // payments
  awaiting_slip: 'รอสลิป', slip_uploaded: 'รอตรวจสลิป', confirmed: 'ยืนยันแล้ว', not_received: 'แจ้งว่าไม่ได้เงิน',
  // shops
  open: 'เปิด', busy: 'คิวเต็ม', paused: 'พักร้าน', suspended: 'ถูกระงับ',
  // listings
  active: 'ขายอยู่', sold: 'ขายหมด', closed: 'ปิดแล้ว', hidden: 'ถูกซ่อน',
  // bookings
  done: 'ให้บริการแล้ว', declined: 'ผู้ให้บริการปฏิเสธ',
  // reports
  reviewing: 'กำลังตรวจสอบ', resolved: 'จัดการแล้ว', dismissed: 'ไม่ผิดกติกา',
};
export const label = (status: string | null | undefined) => (status ? STATUS_LABELS[status] ?? status : '—');
const REPORT_STATUS: Record<string, [string, 'ok' | 'warn' | 'bad']> = { open: ['เรื่องใหม่', 'bad'], reviewing: ['กำลังตรวจสอบ', 'warn'], resolved: ['จัดการแล้ว', 'ok'], dismissed: ['ไม่ผิดกติกา', 'ok'] };
export function ReportStatus({ status }: { status: string }) {
  const [text, tone] = REPORT_STATUS[status] ?? [status, 'warn'];
  return <span className={`admin-pill ${tone}`}>{text}</span>;
}
export const reportReason = (reason: string) => REPORT_REASONS[reason as keyof typeof REPORT_REASONS] ?? reason;
export const money = (satang: number) => (satang / 100).toLocaleString('th-TH', { style: 'currency', currency: 'THB' });
export const when = (iso: string | Date | null | undefined) => (iso ? formatThaiDateTime(typeof iso === 'string' ? iso : iso.toISOString()) : '—');

export const AUDIT_LABELS: Record<string, string> = {
  'admin.login': 'แอดมินเข้าสู่ระบบ',
  'admin.view_phone': 'เปิดดูเบอร์โทรเต็ม',
  'admin.view_slip': 'เปิดดูสลิป',
  'admin.report_update': 'อัปเดตเรื่องร้องเรียน',
  'admin.user_suspend': 'พักบัญชีสมาชิก',
  'admin.user_unsuspend': 'คืนสิทธิ์สมาชิก',
  'admin.grant_alerts': 'ตั้งเป็นผู้รับแจ้งเตือนแอดมิน',
  'admin.revoke_alerts': 'เลิกเป็นผู้รับแจ้งเตือนแอดมิน',
  'admin.order_cancel': 'แอดมินยกเลิกออเดอร์',
  'admin.payment_confirm': 'แอดมินยืนยันการชำระเงิน',
  'admin.shop_suspend': 'ระงับร้าน',
  'admin.shop_unsuspend': 'ปลดระงับร้าน',
  'admin.set_gp': 'ตั้ง GP ร้าน',
  'admin.menu_hide': 'ซ่อนเมนู',
  'admin.menu_restore': 'คืนเมนู',
  'admin.listing_hide': 'ซ่อนประกาศ',
  'admin.listing_unhide': 'คืนประกาศ',
  'admin.post_hide': 'ซ่อนกระทู้',
  'admin.post_restore': 'คืนกระทู้',
  'admin.comment_hide': 'ซ่อนความคิดเห็น',
  'admin.comment_unhide': 'คืนความคิดเห็น',
  'admin.booking_cancel': 'แอดมินยกเลิกการจอง',
  'admin.review_hide': 'ซ่อนรีวิว',
  'admin.review_unhide': 'คืนรีวิว',
  'admin.broadcast': 'ส่งประกาศถึงลูกบ้าน',
  'admin.grant': 'ตั้งแอดมิน (สคริปต์)',
  'user.auto_suspend': 'ระบบพักบัญชีอัตโนมัติ (ไม่จ่ายเงิน)',
  'report.create': 'ลูกบ้านส่งเรื่องร้องเรียน',
  'payment.confirm': 'ร้านยืนยันรับเงิน',
  'payment.not_received': 'ร้านแจ้งว่ายอดยังไม่เข้า',
  'order.reject': 'ร้านปฏิเสธออเดอร์',
  'order.cancel_by_buyer': 'ลูกค้ายกเลิกออเดอร์',
  'order.cancel_unpaid': 'ร้านปิดออเดอร์ที่ไม่จ่ายเงิน',
  'post.update': 'แก้ไขกระทู้',
  'post.delete': 'เจ้าของลบกระทู้',
  'comment.update': 'แก้ไขความคิดเห็น',
  'comment.delete': 'เจ้าของลบความคิดเห็น',
  'shop.create': 'เปิดร้านใหม่',
  'shop.mode_change': 'ร้านเปลี่ยนโหมด',
  'auth.login': 'ลูกบ้านเข้าสู่ระบบ',
  'user.register': 'สมัครสมาชิก',
  'user.update_profile': 'แก้ไขโปรไฟล์',
  'user.change_email': 'เปลี่ยนอีเมล',
  'user.change_phone': 'เปลี่ยนเบอร์โทร',
  'user.delete_profile': 'ลบบัญชี',
  'listing.create': 'ลงประกาศใหม่',
  'listing.update': 'แก้ไขประกาศ',
  'listing.status': 'เปลี่ยนสถานะประกาศ',
  'listing.delete': 'ลบประกาศ',
  'menu.create': 'เพิ่มเมนู',
  'menu.delete': 'ลบเมนู',
  'menu.import': 'นำเข้าเมนู',
  'round.create': 'เปิดรอบส่ง',
  'round.finish': 'ปิดรอบส่ง',
  'round.notify_pay': 'แจ้งจ่ายเงินทั้งรอบ',
  'order.create': 'สั่งซื้อ',
  'order.accept': 'ร้านรับออเดอร์',
  'order.drop': 'ร้านส่งมอบ',
  'order.auto_reject': 'ระบบปฏิเสธออเดอร์อัตโนมัติ',
  'payment.slip_upload': 'ลูกค้าส่งสลิป',
};
export const auditLabel = (action: string) => AUDIT_LABELS[action] ?? action;

// ───── modal host: dialogs and side panels without window.prompt / window.open ─────

type Render = (close: () => void) => ReactNode;
type Entry = { id: number; render: Render; panel: boolean; onClose?: () => void };
let pushModal: ((entry: Omit<Entry, 'id'>) => void) | null = null;
let modalSeq = 0;

/** `onClose` runs however the modal closes (button, Escape or a click outside). */
export function openModal(render: Render, opts: { panel?: boolean; onClose?: () => void } = {}) {
  pushModal?.({ render, panel: !!opts.panel, onClose: opts.onClose });
}

export function ModalHost() {
  const [stack, setStack] = useState<Entry[]>([]);
  useEffect(() => {
    pushModal = (entry) => setStack((s) => [...s, { ...entry, id: ++modalSeq }]);
    return () => { pushModal = null; };
  }, []);
  useEffect(() => {
    const top = stack.at(-1);
    if (!top) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      top.onClose?.();
      setStack((s) => s.filter((x) => x.id !== top.id));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stack]);
  return <>{stack.map((m) => {
    const close = () => { m.onClose?.(); setStack((s) => s.filter((x) => x.id !== m.id)); };
    return <div key={m.id} className="admin-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className={m.panel ? 'admin-panel-drawer' : 'admin-modal'} role="dialog" aria-modal="true">{m.render(close)}</div>
    </div>;
  })}</>;
}

type AskOptions = { title: string; label?: string; placeholder?: string; confirm?: string; danger?: boolean; optional?: boolean; multiline?: boolean; initial?: string; type?: 'text' | 'number'; note?: string };

/** Asks for a reason (or any short text). Resolves null when cancelled. Reasons need 3+ characters, like the API. */
export function askText(opts: AskOptions): Promise<string | null> {
  return new Promise((resolve) => {
    let answer: string | null = null;
    openModal((close) => <AskForm opts={opts} onDone={(v) => { answer = v; close(); }} />, { onClose: () => resolve(answer) });
  });
}
export const askReason = (what: string, opts: Partial<AskOptions> = {}) =>
  askText({ title: what, label: 'เหตุผล (บันทึกในประวัติการทำงาน)', placeholder: 'เช่น ตรวจสอบตามเรื่องร้องเรียน #…', confirm: 'ยืนยัน', ...opts });

function AskForm({ opts, onDone }: { opts: AskOptions; onDone: (v: string | null) => void }) {
  const [value, setValue] = useState(opts.initial ?? '');
  const [error, setError] = useState('');
  const id = useId();
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!opts.optional && v.length < 3) return setError('กรุณาพิมพ์อย่างน้อย 3 ตัวอักษร');
    onDone(v);
  };
  const Field = opts.multiline ? 'textarea' : 'input';
  return <form onSubmit={submit} className="admin-form">
    <h2 id={id}>{opts.title}</h2>
    {opts.note && <p className="admin-muted">{opts.note}</p>}
    {opts.label && <label htmlFor={id + 'f'}>{opts.label}{opts.optional && ' (ไม่บังคับ)'}</label>}
    <Field id={id + 'f'} ref={ref} value={value} placeholder={opts.placeholder} maxLength={opts.multiline ? 500 : 200} type={opts.multiline ? undefined : opts.type ?? 'text'}
      onChange={(e) => { setValue(e.target.value); setError(''); }} aria-invalid={!!error} rows={opts.multiline ? 4 : undefined} />
    {error && <p className="admin-error" role="alert">{error}</p>}
    <div className="admin-form-actions">
      <button type="button" className="admin-btn ghost" onClick={() => onDone(null)}>ยกเลิก</button>
      <button className={`admin-btn ${opts.danger ? 'danger' : 'primary'}`}>{opts.confirm ?? 'ยืนยัน'}</button>
    </div>
  </form>;
}

/** Ask for a reason, call the API, toast the result. Returns true when it went through. */
export async function adminAction(what: string, path: string, body: Record<string, unknown> = {}, opts: Partial<AskOptions> & { ok?: string } = {}) {
  const reason = await askReason(what, opts);
  if (!reason) return false;
  try {
    await api(path, { body: { ...body, reason } });
    toast(opts.ok ?? 'บันทึกแล้ว');
    return true;
  } catch (e) {
    toast(e instanceof ApiFailure ? e.message : 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง', 'error');
    return false;
  }
}

/** Opens a payment slip inside the console (a pop-up window would be blocked after the reason dialog). */
export async function showSlip(orderId: string, number?: number) {
  const reason = await askReason('เปิดดูสลิป' + (number ? ` ออเดอร์ #${number}` : ''), { confirm: 'เปิดดูสลิป' });
  if (!reason) return;
  try {
    const url = URL.createObjectURL(await fetchBlob(`/admin/orders/${orderId}/slip?reason=${encodeURIComponent(reason)}`));
    openModal((close) => <div className="admin-slip">
      <header className="admin-tools"><h2>สลิป{number ? ` ออเดอร์ #${number}` : ''}</h2><button className="admin-btn ghost" onClick={close}>ปิด</button></header>
      <img src={url} alt="สลิปการโอนเงิน" />
      <p className="admin-muted">การเปิดดูครั้งนี้ถูกบันทึกพร้อมเหตุผลแล้ว</p>
    </div>, { onClose: () => URL.revokeObjectURL(url) });
  } catch {
    toast('ไม่มีสลิปของออเดอร์นี้ หรือสลิปถูกลบตามระยะเวลาเก็บแล้ว', 'error');
  }
}

// ───── inspector: one side panel for an order, member, shop or post from anywhere ─────

export type Inspect = (kind: 'order' | 'user' | 'shop' | 'post', id: string) => void;
export const InspectContext = createContext<Inspect>(() => undefined);
export const useInspect = () => useContext(InspectContext);

/** Re-fetch screens after an action in a panel changed something. */
export const ADMIN_CHANGED = 'sm:admin-changed';
export const announceAdminChange = () => window.dispatchEvent(new Event(ADMIN_CHANGED));
export function useAdminChanges(reload: () => unknown) {
  useEffect(() => {
    const h = () => void reload();
    window.addEventListener(ADMIN_CHANGED, h);
    return () => window.removeEventListener(ADMIN_CHANGED, h);
  }, [reload]);
}

// ───── small pieces ─────

export function Pill({ status, tone }: { status: string; tone?: 'ok' | 'warn' | 'bad' }) {
  const t = tone ?? (['suspended', 'hidden', 'not_received', 'cancelled', 'rejected', 'deleted'].includes(status) ? 'bad'
    : ['pending', 'slip_uploaded', 'open_report', 'reviewing', 'paused'].includes(status) ? 'warn' : 'ok');
  return <span className={`admin-pill ${t}`}>{label(status)}</span>;
}

const USER_STATUS: Record<string, [string, 'ok' | 'warn' | 'bad']> = { active: ['ใช้งาน', 'ok'], suspended: ['พักบัญชี', 'bad'], deleted: ['ลบบัญชีแล้ว', 'bad'] };
export function UserStatus({ status }: { status: string }) {
  const [text, tone] = USER_STATUS[status] ?? [status, 'warn'];
  return <span className={`admin-pill ${tone}`}>{text}</span>;
}

export function Pager({ page, total, pageSize, setPage }: { page: number; total: number; pageSize: number; setPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <footer className="admin-tools admin-pager"><span>{total.toLocaleString('th-TH')} รายการ · หน้า {page}/{pages}</span>
    <button disabled={page <= 1} onClick={() => setPage(page - 1)}>ก่อนหน้า</button>
    <button disabled={page >= pages} onClick={() => setPage(page + 1)}>ถัดไป</button></footer>;
}

export function ErrorLine({ error, reload }: { error: string; reload: () => unknown }) {
  return <p role="alert" className="admin-error">{error} <button className="admin-btn ghost" onClick={() => void reload()}>ลองอีกครั้ง</button></p>;
}

/** Search box that waits for typing to stop before asking the server. */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => { if (text !== value) onChange(text); }, 350);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return <input type="search" value={text} maxLength={80} aria-label={placeholder} placeholder={placeholder} onChange={(e) => setText(e.target.value)} />;
}
