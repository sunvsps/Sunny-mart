import { formatBaht, type OrderDto } from '@sunnymart/shared';
import QRCode from 'qrcode';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { apiUrl, fetchBlob } from '../lib/api';
import { useCart } from '../lib/cart';
import { setToastImpl } from '../lib/hooks';
import { compressImage } from '../lib/image';
import { Logo } from './Logo';

export const Money = ({ satang }: { satang: number }) => <>{formatBaht(satang)}</>;

export function TopBar({ title, back = true, right }: { title?: ReactNode; back?: boolean; right?: ReactNode }) {
  const nav = useNavigate();
  return (
    <header className="topbar">
      {back ? (
        <button className="icon-btn" aria-label="ย้อนกลับ" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}>
          ‹
        </button>
      ) : (
        <Logo />
      )}
      {title && <h1 className="topbar-title">{title}</h1>}
      <div className="topbar-right">{right}</div>
    </header>
  );
}

export function BottomNav() {
  const { count } = useCart();
  const item = (to: string, icon: string, label: string, badge?: number) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'on' : ''}`}>
      <span className="nav-icon" aria-hidden>
        {icon}
        {!!badge && <span className="badge">{badge}</span>}
      </span>
      {label}
    </NavLink>
  );
  return (
    <nav className="bottom-nav" aria-label="เมนูหลัก">
      {item('/', '🏠', 'หน้าแรก')}
      {item('/cart', '🧺', 'ตะกร้า', count)}
      {item('/orders', '🧾', 'ออเดอร์')}
      {item('/seller', '🏪', 'ร้านของฉัน')}
      {item('/me', '🙂', 'ฉัน')}
    </nav>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet-body">
        <div className="sheet-head">
          {title && <h2>{title}</h2>}
          <button className="icon-btn" aria-label="ปิด" onClick={onClose}>
            ×
          </button>
        </div>
        {open && children}
      </div>
    </dialog>
  );
}

export function Toaster() {
  const [t, setT] = useState<{ msg: string; kind: 'ok' | 'error'; id: number } | null>(null);
  useEffect(() => {
    setToastImpl((msg, kind = 'ok') => setT({ msg, kind, id: Date.now() }));
  }, []);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => setT(null), t.kind === 'error' ? 4000 : 2500);
    return () => clearTimeout(h);
  }, [t]);
  return t ? (
    <div className={`toast ${t.kind}`} role="status" key={t.id}>
      {t.msg}
    </div>
  ) : null;
}

export const ORDER_STATUS_TH: Record<OrderDto['status'], string> = {
  pending: 'รอร้านรับ',
  accepted: 'กำลังทำ',
  dropped: 'วางของแล้ว',
  completed: 'สำเร็จ',
  rejected: 'ร้านปฏิเสธ',
  cancelled: 'ยกเลิก',
};
export const PAY_STATUS_TH = { awaiting_slip: 'รอโอนเงิน', slip_uploaded: 'รอร้านตรวจสลิป', confirmed: 'ร้านได้รับเงินแล้ว', not_received: 'ร้านแจ้งยอดยังไม่เข้า' } as const;

export function orderHeadline(o: OrderDto): { text: string; tone: 'wait' | 'act' | 'ok' | 'bad' } {
  if (o.status === 'completed') return { text: 'สำเร็จ', tone: 'ok' };
  if (o.status === 'cancelled' || o.status === 'rejected') return { text: ORDER_STATUS_TH[o.status], tone: 'bad' };
  if (o.payment && o.payRequestedAt) {
    if (o.payment.status === 'confirmed') return { text: o.status === 'dropped' ? 'สำเร็จ' : 'จ่ายแล้ว รอส่ง', tone: 'ok' };
    if (o.payment.status === 'slip_uploaded') return { text: 'รอร้านตรวจสลิป', tone: 'wait' };
    if (o.payment.status === 'not_received') return { text: 'ยอดยังไม่เข้า', tone: 'act' };
    return { text: 'รอจ่ายเงิน', tone: 'act' };
  }
  if (o.status === 'dropped') return { text: 'วางของแล้ว', tone: 'wait' };
  return { text: ORDER_STATUS_TH[o.status], tone: o.status === 'pending' ? 'wait' : 'wait' };
}

export function StatusPill({ order }: { order: OrderDto }) {
  const h = orderHeadline(order);
  return <span className={`pill pill-${h.tone}`}>{h.text}</span>;
}

/** Camera-first photo picker; compresses before handing the blob over. */
export function PhotoPicker({ value, onChange, label = 'ถ่ายรูป / เลือกรูป', capture }: { value: string | null; onChange: (blob: Blob, preview: string) => void; label?: string; capture?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="photo-picker">
      <button type="button" className={`photo-box ${value ? 'has' : ''}`} onClick={() => ref.current?.click()}>
        {value ? <img src={value} alt="รูปที่เลือก" /> : <span>📷 {label}</span>}
      </button>
      {value && (
        <button type="button" className="btn btn-ghost small" onClick={() => ref.current?.click()}>
          เปลี่ยนรูป
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        {...(capture ? { capture: 'environment' } : {})}
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const blob = await compressImage(f);
          onChange(blob, URL.createObjectURL(blob));
          e.target.value = '';
        }}
      />
    </div>
  );
}

/** Image that needs the auth header (delivery photos, slips). */
export function AuthImage({ path, alt, className }: { path: string; alt: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    fetchBlob(path)
      .then((b) => setSrc((url = URL.createObjectURL(b))))
      .catch(() => setSrc(null));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  return src ? <img src={src} alt={alt} className={className} /> : <div className={`img-ph ${className ?? ''}`}>กำลังโหลดรูป…</div>;
}

export const Img = ({ src, alt, className }: { src: string | null; alt: string; className?: string }) =>
  src ? <img src={apiUrl(src)} alt={alt} className={className} loading="lazy" /> : <div className={`img-ph ${className ?? ''}`} aria-hidden>🍱</div>;

export function QrCode({ payload, size = 240 }: { payload: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    void QRCode.toDataURL(payload, { width: size * 2, margin: 1 }).then(setSrc);
  }, [payload, size]);
  return src ? <img src={src} width={size} height={size} alt="QR PromptPay" className="qr" /> : null;
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden>
        {icon}
      </div>
      <b>{title}</b>
      {children && <div className="note">{children}</div>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode; badge?: number }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
          {!!o.badge && <span className="badge inline">{o.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function Loading() {
  return <div className="loading">กำลังโหลด…</div>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      {message}
      {onRetry && (
        <button className="btn btn-ghost small" onClick={onRetry}>
          ลองใหม่
        </button>
      )}
    </div>
  );
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
