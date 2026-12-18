import { useLang } from '../lib/lang';
import { formatBaht, type OrderDto } from '@sunnymart/shared';
import QRCode from 'qrcode';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiUrl, fetchBlob } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCart } from '../lib/cart';
import { setConfirmImpl, setNoticeImpl, setToastImpl, type ConfirmOptions, type Notice } from '../lib/hooks';
import { useGoBack } from '../lib/goBack';
import { compressImage } from '../lib/image';
import { useUnreadCount } from '../lib/inbox';
import { Ic } from '../ix/icons';
import { PhotoViewer } from '../ix/kit';
import { IconBack, IconCart, IconX } from './icons';
import { TabBar, useNewSalesCount, useToPayCount, useUnreadChats } from './TabBar';

export const Money = ({ satang }: { satang: number }) => <>{formatBaht(satang)}</>;

export function TopBar({ title, back = true, right }: { title?: ReactNode; back?: boolean; right?: ReactNode }) {
  const goBack = useGoBack();
  return (
    <div className="bar">
      {back && (
        <button className="ib" aria-label="กลับ" onClick={goBack}>
          <IconBack />
        </button>
      )}
      <h2 style={back ? undefined : { paddingLeft: 6 }}>{title}</h2>
      {right && <div style={{ marginLeft: 'auto' }}>{right}</div>}
    </div>
  );
}

/** Footer of the food section: อาหาร · รถเข็น · รายการ · แชท · ร้านฉัน. */
export function BottomNav() {
  const { L } = useLang();
  // Count cart lines (ข้าวผัด ×3 + ชาเย็น ×1 = 2), the same way the market and services carts count.
  const lines = useCart().shops.reduce((n, s) => n + s.lines.length, 0);
  const toPay = useToPayCount('food');
  const newSales = useNewSalesCount('food');
  const unread = useUnreadChats().food;
  return (
    <TabBar
      label={L('เมนูอาหาร', 'Food menu')}
      tabs={[
        { to: '/food', icon: 'food', label: L('อาหาร', 'Food') },
        { to: '/cart', icon: 'cart', label: L('รถเข็น', 'Cart'), badge: lines },
        { to: '/food/orders', icon: 'orders', label: L('รายการ', 'Orders'), badge: toPay },
        { to: '/food/chat', icon: 'chat', label: L('แชท', 'Chat'), badge: unread },
        { to: '/seller', icon: 'shop', label: L('ร้านฉัน', 'My shop'), badge: newSales },
      ]}
    />
  );
}

/** Floating cart button, shown whenever something is in any basket (prototype `.cfab`). */
export function CartFab({ low }: { low?: boolean }) {
  const { count, totalSatang } = useCart();
  const nav = useNavigate();
  if (!count) return null;
  return (
    <button className={`cfab ${low ? 'low' : ''}`} onClick={() => nav('/cart')} aria-label={`ตะกร้า ${count} รายการ รวม ${formatBaht(totalSatang)}`}>
      <IconCart />
      <i>{count}</i>
      <span>{formatBaht(totalSatang)}</span>
    </button>
  );
}

/** Bottom sheet (prototype `.shade` + `.sheet`). */
export function Sheet({ open, onClose, title, hero, children, foot }: { open: boolean; onClose: () => void; title?: string; hero?: ReactNode; children: ReactNode; foot?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="shade" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label={title}>
        {hero}
        {hero ? (
          <button className="ib x" aria-label="ปิด" onClick={onClose}>
            <IconX />
          </button>
        ) : null}
        <div className="pad">
          {!hero && (
            <div className="kv" style={{ alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>{title}</h2>
              <button className="ib" aria-label="ปิด" onClick={onClose}>
                <IconX />
              </button>
            </div>
          )}
          {children}
        </div>
        {foot}
      </div>
    </div>
  );
}

/** Renders confirmDialog() requests: a centred card in the app's theme instead of the browser's grey box. */
export function ConfirmHost() {
  const [req, setReq] = useState<(ConfirmOptions & { done: (ok: boolean) => void }) | null>(null);
  // Destructive asks start on the safe button, so Enter or a stray tap does not confirm.
  const focusRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setConfirmImpl((o) => new Promise<boolean>((resolve) => setReq((prev) => {
      prev?.done(false);
      return { ...o, done: resolve };
    })));
    return () => setConfirmImpl(null);
  }, []);
  const close = (ok: boolean) => {
    req?.done(ok);
    setReq(null);
  };
  useEffect(() => {
    if (!req) return;
    focusRef.current?.focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      req.done(false);
      setReq(null);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [req]);
  if (!req) return null;
  return (
    <div className="cfm-shade" onClick={(e) => e.target === e.currentTarget && close(false)}>
      <div className="cfm" role="alertdialog" aria-modal="true" aria-labelledby="cfm-t" aria-describedby={req.message ? 'cfm-m' : undefined}>
        <div className={`cfm-ic ${req.danger ? 'bad' : ''}`} aria-hidden="true">{req.danger ? '!' : '?'}</div>
        <h2 id="cfm-t">{req.title}</h2>
        {req.message && <p id="cfm-m">{req.message}</p>}
        <div className="cfm-row">
          <button type="button" ref={req.danger ? focusRef : undefined} className="cfm-b" onClick={() => close(false)}>{req.cancelText ?? 'ไม่ใช่'}</button>
          <button type="button" ref={req.danger ? undefined : focusRef} className={`cfm-b ok ${req.danger ? 'bad' : ''}`} onClick={() => close(true)}>{req.confirmText}</button>
        </div>
      </div>
    </div>
  );
}

export function Toaster() {
  const [t, setT] = useState<{ msg: string; kind: 'ok' | 'error'; id: number } | null>(null);
  useEffect(() => {
    setToastImpl((msg, kind = 'ok') => setT({ msg, kind, id: Date.now() }));
  }, []);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => setT(null), t.kind === 'error' ? 4000 : 2200);
    return () => clearTimeout(h);
  }, [t]);
  return t ? (
    <div className={`toast ${t.kind === 'error' ? 'error' : ''}`} role="status" key={t.id}>
      {t.msg}
    </div>
  ) : null;
}

export function BellLink() {
  const { me } = useAuth();
  const unread = useUnreadCount();
  if (!me) return null;
  return (
    <Link className="ib bell" to="/notifications" aria-label={unread ? `การแจ้งเตือน (${unread} ยังไม่อ่าน)` : 'การแจ้งเตือน'}>
      <Ic n="bell" />
      {unread > 0 && <span className="bell-n">{unread > 9 ? '9+' : unread}</span>}
    </Link>
  );
}

export function NoticeToaster() {
  const nav = useNavigate();
  const [queue, setQueue] = useState<(Notice & { id: number })[]>([]);
  const current = queue[0];
  useEffect(() => {
    let seq = 0;
    setNoticeImpl((n) => setQueue((q) => (q.length >= 5 ? q : [...q, { ...n, id: Date.now() + seq++ }])));
  }, []);
  useEffect(() => {
    if (!current) return;
    const h = setTimeout(() => setQueue((q) => q.slice(1)), 5000);
    return () => clearTimeout(h);
  }, [current]);
  if (!current) return null;
  const close = () => setQueue((q) => q.slice(1));
  const open = () => {
    current.onOpen?.();
    if (current.href) nav(current.href);
    close();
  };
  return (
    <div className="notice" role="status" aria-live="polite" key={current.id}>
      <button type="button" className="notice-main" onClick={open}>
        <b>{current.title}</b>
        {current.body && <span>{current.body}</span>}
      </button>
      <button type="button" className="notice-x" aria-label="ปิด" onClick={close}>×</button>
    </div>
  );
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
  return <span className={`pill ${{ ok: 'done', bad: 'cancel', act: 'act', wait: 'wait' }[h.tone]}`}>{h.text}</span>;
}

/** Camera-first photo picker; compresses before handing the blob over (prototype `.ph`). */
export function PhotoPicker({ value, onChange, label = 'แตะเพื่อถ่ายรูป / เลือกรูป', capture, style, compact = false }: { value: string | null; onChange: (blob: Blob, preview: string) => void; label?: string; capture?: boolean; style?: CSSProperties; compact?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={compact ? "ph ph-compact" : "ph"} style={style} onClick={() => ref.current?.click()}>
        {value && !compact ? <img src={value} alt="รูปที่เลือก" /> : <span>📷 {value ? "เปลี่ยนรูป" : label}</span>}
      </button>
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
    </>
  )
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
  return src ? <img src={src} alt={alt} className={className} /> : <div className={`ph-img ${className ?? ''}`} style={{ fontSize: 14 }}>กำลังโหลดรูป…</div>;
}

/** A private photo (e.g. a payment slip) shown whole, never cropped; tap to open it full screen and zoom. */
export function ZoomAuthImage({ path, alt }: { path: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let url: string | null = null;
    fetchBlob(path)
      .then((b) => setSrc((url = URL.createObjectURL(b))))
      .catch(() => setSrc(null));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  if (!src) return <div className="ph-img" style={{ fontSize: 14, minHeight: 120 }}>กำลังโหลดรูป…</div>;
  return (
    <>
      <button type="button" className="zoomimg" onClick={() => setOpen(true)} aria-label={`${alt} แตะเพื่อดูเต็มจอ`}>
        <img src={src} alt={alt} />
        <span>🔍 แตะเพื่อขยาย</span>
      </button>
      {open && <PhotoViewer urls={[src]} start={0} onClose={() => setOpen(false)} />}
    </>
  );
}

export function DeliveryPhotoButton({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn g" onClick={() => setOpen(true)}>ดูรูปของที่วาง</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="รูปของที่วาง">
        <div className="delivery-photo-view"><AuthImage path={path} alt="รูปของที่ร้านวางไว้" /></div>
      </Sheet>
    </>
  );
}

export const Img = ({ src, alt, className }: { src: string | null; alt: string; className?: string }) =>
  src ? <img src={apiUrl(src)} alt={alt} className={className} loading="lazy" /> : <div className={`ph-img ${className ?? ''}`} aria-hidden>🍱</div>;

/**
 * Saves a PromptPay QR as an image so a buyer paying from the same phone can pick it in their
 * bank app ("สแกนจากรูป"). Uses the share sheet when the phone offers it, else a download.
 */
export async function saveQrImage(payload: string, name: string) {
  const url = await QRCode.toDataURL(payload, { width: 720, margin: 2 });
  const blob = await (await fetch(url)).blob();
  const file = new File([blob], `${name}.png`, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: name });
      return true;
    } catch {
      // Cancelled share sheet: fall back to a download below.
    }
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}

export function QrCode({ payload, size = 240 }: { payload: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    void QRCode.toDataURL(payload, { width: size * 2, margin: 1 }).then(setSrc);
  }, [payload, size]);
  return src ? <img src={src} width={size} height={size} alt="QR PromptPay" className="qr" style={{ width: size, height: size }} /> : null;
}

export function Empty({ title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {title}
      {children && <div className="note" style={{ marginTop: 6 }}>{children}</div>}
    </div>
  );
}

/** Two-way switch (prototype `.seg`); `four` gives the underlined 4-tab strip (`.seg4`). */
export function Segmented<T extends string>({ value, options, onChange, label, four, flash, flashKey }: { value: T; options: { value: T; label: ReactNode; badge?: number }[]; onChange: (v: T) => void; label: string; four?: boolean; flash?: T; flashKey?: number }) {
  return (
    <div className={four ? 'seg4' : 'seg'} role="tablist" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length},1fr)` }}>
      {options.map((o) => (
        <button key={`${o.value}${o.value === flash ? flashKey : ''}`} role="tab" aria-selected={value === o.value} className={`${value === o.value ? 'on' : ''} ${o.value === flash ? 'flash' : ''}`} onClick={() => onChange(o.value)}>
          {o.label}
          {!!o.badge && <> <i>{o.badge}</i></>}
        </button>
      ))}
    </div>
  );
}

export function Loading() {
  return <div className="loading">กำลังโหลด…</div>;
}

/** Grey outlines shaped like ModeList + ShopCard, enough to fill the screen while shops load. */
export function ShopListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="shop-skeleton" role="status" aria-label="กำลังโหลดร้านอาหาร">
      <div className="sk-seg" aria-hidden="true"><i className="sk" /><i className="sk" /></div>
      {Array.from({ length: count }, (_, i) => (
        <div className="sc" key={i} aria-hidden="true">
          <div className="hd">
            <i className="logoimg sk" />
            <div style={{ flex: 1 }}>
              <i className="sk sk-line title" />
              <i className="sk sk-line" />
              <i className="sk sk-line short" />
            </div>
          </div>
          <div className="mini">
            {[0, 1, 2].map((d) => <div key={d}><i className="sk sk-dish" /><i className="sk sk-line short" /></div>)}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="err" role="alert">
      {message}
      {onRetry && (
        <button className="lnk" onClick={onRetry}>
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

/**
 * 10-second "sending your order" countdown, so a mis-tap can be undone (ตลาดลูกบ้าน rule,
 * prototype food.html `startCd`). Calls onSend at 0 or when the buyer taps ส่งเลย.
 */
export function SendCountdown({ open, onCancel, onSend }: { open: boolean; onCancel: () => void; onSend: () => void }) {
  const [n, setN] = useState(10);
  const sent = useRef(false);
  useEffect(() => {
    if (!open) return;
    setN(10);
    sent.current = false;
    const t = setInterval(() => setN((x) => x - 1), 1000);
    return () => clearInterval(t);
  }, [open]);
  useEffect(() => {
    if (open && n <= 0 && !sent.current) {
      sent.current = true;
      onSend();
    }
  }, [open, n, onSend]);
  if (!open) return null;
  return (
    <div className="shade c">
      <div className="sheet cdbox" role="alertdialog" aria-label="กำลังส่งออเดอร์">
        <h2>กำลังส่งออเดอร์ให้ร้าน</h2>
        <p className="meta">กดผิดหรือเปลี่ยนใจ ยกเลิกได้ก่อนนับถึง 0</p>
        <div className="cdr" style={{ '--p': `${Math.max(0, n) * 10}%` } as CSSProperties}>
          <b aria-live="polite">{Math.max(0, n)}</b>
        </div>
        <div className="two">
          <button
            className="btn g"
            onClick={() => {
              sent.current = true;
              onCancel();
            }}
          >
            ยกเลิก
          </button>
          <button
            className="btn y"
            onClick={() => {
              if (sent.current) return;
              sent.current = true;
              onSend();
            }}
          >
            ส่งเลย
          </button>
        </div>
      </div>
    </div>
  );
}
