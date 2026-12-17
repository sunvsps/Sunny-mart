/* Shared building blocks for the main ตลาดลูกบ้าน screens (prototype index.html). */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/lang';
import { Ic } from './icons';
import { type NavIconName } from '../components/navIcons';
import { TabBar, useToPayCount } from '../components/TabBar';

/** Swipeable photo strip at a fixed square size; tapping a photo opens it full screen. */
export function PhotoGallery({ urls, alt, children }: { urls: string[]; alt: string; children?: ReactNode }) {
  const { L } = useLang();
  const [i, setI] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <div className="photo-gallery">
        <div className="pg-track" onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {urls.map((url, n) => (
            <button type="button" key={url} className="pg-slide" onClick={() => setOpen(n)} aria-label={L(`ดูรูปที่ ${n + 1} เต็มจอ`, `View photo ${n + 1} full screen`)}>
              <img src={url} alt={`${alt} ${n + 1}/${urls.length}`} />
            </button>
          ))}
        </div>
        {urls.length > 1 && <span className="pg-count">{i + 1}/{urls.length}</span>}
        {children}
      </div>
      {open !== null && <PhotoViewer urls={urls} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Full-screen photo viewer: photo centred on black, swipe between photos, × or Esc to close. */
export function PhotoViewer({ urls, start, onClose }: { urls: string[]; start: number; onClose: () => void }) {
  const { L } = useLang();
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(start);
  useEffect(() => {
    const el = track.current;
    if (el) el.scrollLeft = start * el.clientWidth;
  }, [start]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = overflow; };
  }, [onClose]);
  return (
    <div className="ix">
      <div className="photo-viewer" role="dialog" aria-modal="true" aria-label={L('ดูรูป', 'Photos')}>
        <div className="pv-track" ref={track} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {urls.map((url) => (
            <div className="pv-slide" key={url}>
              <img src={url} alt="" />
            </div>
          ))}
        </div>
        <button type="button" className="pv-close" onClick={onClose} aria-label={L('ปิด', 'Close')}>×</button>
        {urls.length > 1 && <span className="pv-count">{i + 1} / {urls.length}</span>}
      </div>
    </div>
  );
}

/** Page root for the main screens: scopes main.css. */
export const Ix = ({ children }: { children: ReactNode }) => <div className="ix">{children}</div>;

/** Sticky title bar with a back arrow (prototype `bar()`). `back` is a path, or "<" for history back. */
export function Bar({ title, back, right, sub }: { title: ReactNode; back: string; right?: ReactNode; sub?: ReactNode }) {
  const nav = useNavigate();
  const { L } = useLang();
  return (
    <div className="bar">
      <button className="ib" aria-label={L('กลับ', 'Back')} onClick={() => (back === '<' ? (history.length > 1 ? nav(-1) : nav('/')) : nav(back))}>
        <Ic n="back" />
      </button>
      <h2>
        {title}
        {sub && <small>{sub}</small>}
      </h2>
      {right}
    </div>
  );
}

type NavItem = [to: string, icon: NavIconName, th: string, en: string, badge?: number];

/** Footer for each section (prototype `NAVS`). */
export function Footer({ items, label }: { items: NavItem[]; label?: string }) {
  const { L } = useLang();
  return <TabBar label={label ?? L('เมนูหลัก', 'Main menu')} tabs={items.map(([to, icon, th, en, badge]) => ({ to, icon, label: L(th, en), badge }))} />;
}

/** Footer of the main screens: หน้าแรก · รายการ · ฉัน. */
export function MainFooter() {
  const toPay = useToPayCount();
  return (
    <Footer
      items={[
        ['/', 'home', 'หน้าแรก', 'Home'],
        ['/orders', 'orders', 'รายการ', 'Orders', toPay],
        ['/me', 'me', 'ฉัน', 'Me'],
      ]}
    />
  );
}

/** Bottom sheet or centred dialog (prototype `.ov` + `.sheet`). */
/**
 * iOS Safari does not shrink the layout viewport when the on-screen keyboard opens, so a
 * bottom sheet pinned with `position: fixed; bottom: 0` ends up hidden behind the keyboard.
 * Track the visual viewport (the part actually visible) so the overlay can follow it.
 */
function useVisualViewport(active: boolean) {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!active || !v) return;
    const update = () => setBox({ top: v.offsetTop, height: v.height });
    update();
    v.addEventListener('resize', update);
    v.addEventListener('scroll', update);
    return () => {
      v.removeEventListener('resize', update);
      v.removeEventListener('scroll', update);
      setBox(null);
    };
  }, [active]);
  return box;
}

export function Sheet({ open, onClose, center, children, className }: { open: boolean; onClose: () => void; center?: boolean; children: ReactNode; className?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  const vv = useVisualViewport(open);
  if (!open) return null;
  return (
    <div className="ix">
      <div
        className={`ov ${center ? 'c' : ''}`}
        style={vv ? { top: vv.top, height: vv.height, bottom: 'auto' } : undefined}
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <div className={`sheet ${className ?? ''}`} role="dialog" aria-modal="true">
          {!center && <div className="grab" />}
          {children}
        </div>
      </div>
    </div>
  );
}

export function Avatar({ size = 44, name, src }: { size?: number; name?: string; src?: string | null }) {
  const { me } = useAuth();
  const n = name ?? me?.nickname ?? '';
  const pic = src === undefined ? me?.avatarUrl : src;
  return (
    <div className="av" style={{ width: size, height: size, fontSize: size / 2.4 }}>
      {pic ? <img src={apiUrl(pic)} alt="" /> : n.slice(0, 1)}
    </div>
  );
}

/** Photos are always cropped to 1:1; round is only a circular avatar mask. */
export type CropKind = 'square' | 'round';

/**
 * Pick a photo from the device, then drag and zoom to frame it (prototype `pickSheet` + `drawCrop`).
 * Calls `onDone` with a 1000px-wide JPEG blob and a preview URL.
 */
export function PhotoCrop({ open, onClose, kind, onDone }: { open: boolean; onClose: () => void; kind: CropKind; onDone: (blob: Blob, url: string) => void }) {
  const { L } = useLang();
  const file = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (open && !src) file.current?.click();
  }, [open, src]);
  const close = () => {
    setSrc(null);
    onClose();
  };
  return (
    <>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const r = new FileReader();
          r.onload = () => setSrc(String(r.result));
          r.readAsDataURL(f);
        }}
      />
      {open && !src && (
        <Sheet open onClose={close}>
          <h2>{L('เลือกรูป', 'Choose a photo')}</h2>
          <div className="lst" style={{ margin: '8px -16px 0' }}>
            <button className="li" onClick={() => file.current?.click()}>
              <Ic n="camera" />
              <div className="b">{L('ถ่ายรูปหรือเลือกจากเครื่อง', 'Take or choose a photo')}</div>
            </button>
          </div>
        </Sheet>
      )}
      {open && src && (
        <Cropper
          src={src}
          ratios={[[1, '1:1']]}
          round={kind === 'round'}
          onCancel={close}
          onDone={(b, u) => {
            setSrc(null);
            onDone(b, u);
            onClose();
          }}
        />
      )}
    </>
  );
}

export function Cropper({ src, ratios, round, onCancel, onDone }: { src: string; ratios: [number, string][]; round?: boolean; onCancel: () => void; onDone: (blob: Blob, url: string) => void }) {
  const { L } = useLang();
  const [r, setR] = useState(ratios[0]![0]);
  const [z, setZ] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<[number, number] | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  // The photo at "cover" size for the frame (zoom 1): whatever spills past the frame can be dragged into view.
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [frame, setFrame] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setFrame({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [r]);
  const cover = nat && frame ? Math.max(frame.w / nat.w, frame.h / nat.h) : 0;
  const shown = nat && cover ? { w: nat.w * cover, h: nat.h * cover } : null;
  useEffect(() => { setPos((p) => clamp(p.x, p.y)); }, [shown?.w, shown?.h]); // eslint-disable-line react-hooks/exhaustive-deps
  const distance = () => {
    const pts = [...pointers.current.values()];
    return pts.length >= 2 ? Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y) : 0;
  };
  const clamp = (x: number, y: number, zoom = z) => {
    if (!shown || !frame) return { x: 0, y: 0 };
    const mx = Math.max(0, (shown.w * zoom - frame.w) / 2);
    const my = Math.max(0, (shown.h * zoom - frame.h) / 2);
    return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  };
  const out = () =>
    new Promise<Blob | null>((res) => {
      const el = box.current!;
      const W = 1000;
      const H = Math.round(W / r);
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = W;
        cv.height = H;
        const g = cv.getContext('2d')!;
        const k = W / el.clientWidth;
        const s0 = Math.max(W / img.naturalWidth, H / img.naturalHeight) * z;
        const dw = img.naturalWidth * s0;
        const dh = img.naturalHeight * s0;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, W, H);
        g.drawImage(img, W / 2 + pos.x * k - dw / 2, H / 2 + pos.y * k - dh / 2, dw, dh);
        cv.toBlob((b) => res(b), 'image/jpeg', 0.85);
      };
      img.onerror = () => res(null);
      img.src = src;
    });
  return (
    <Sheet open onClose={onCancel}>
      <h2>{L('ครอปรูป', 'Crop photo')}</h2>
      <p className="hint" style={{ margin: 0 }}>
        {L('ลากเพื่อเลื่อน ใช้นิ้วสองนิ้วบีบเข้า-ออกเพื่อซูม', 'Drag to move, pinch in or out with two fingers to zoom')}
      </p>
      <div
        ref={box}
        className={`crop ${round ? 'round' : ''}`}
        style={{ aspectRatio: String(r) }}
        onPointerDown={(e) => {
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointers.current.size === 2) pinch.current = { distance: distance(), zoom: z };
          drag.current = [e.clientX - pos.x, e.clientY - pos.y];
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch.current && pointers.current.size === 2) {
            const d = distance();
            if (d > 0) {
              const nz = Math.max(1, Math.min(3, pinch.current.zoom * d / pinch.current.distance));
              setZ(nz);
              setPos((p) => clamp(p.x, p.y, nz));
            }
          } else if (drag.current) {
            setPos(clamp(e.clientX - drag.current[0], e.clientY - drag.current[1]));
          }
        }}
        onPointerUp={(e) => { pointers.current.delete(e.pointerId); pinch.current = null; drag.current = null; }}
        onPointerCancel={(e) => { pointers.current.delete(e.pointerId); pinch.current = null; drag.current = null; }}
      >
        <img
          src={src}
          alt=""
          onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          style={shown ? { width: shown.w, height: shown.h, transform: `translate(-50%,-50%) translate(${pos.x}px,${pos.y}px) scale(${z})` } : { visibility: 'hidden' }}
        />
        <div className="g" />
      </div>
      {ratios.length > 1 && (
        <div className="seg" style={{ marginBottom: 10 }}>
          {ratios.map(([v, t]) => (
            <button
              key={t}
              className={Math.abs(r - v) < 0.01 ? 'on' : ''}
              onClick={() => {
                setR(v);
                setPos({ x: 0, y: 0 });
              }}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="btns">
        <button className="btn g" onClick={onCancel}>
          {L('ยกเลิก', 'Cancel')}
        </button>
        <button
          className="btn y"
          onClick={async () => {
            const b = await out();
            if (b) onDone(b, URL.createObjectURL(b));
          }}
        >
          <Ic n="check" />
          {L('ใช้รูปนี้', 'Use photo')}
        </button>
      </div>
    </Sheet>
  );
}

/** "2 ชม." / "2h" since a time. */
export function useAgo() {
  const { L } = useLang();
  return (iso: string) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (m < 1) return L('เมื่อกี้', 'just now');
    if (m < 60) return L(`${m} นาที`, `${m}m`);
    if (m < 1440) return L(`${Math.floor(m / 60)} ชม.`, `${Math.floor(m / 60)}h`);
    return L(`${Math.floor(m / 1440)} วัน`, `${Math.floor(m / 1440)}d`);
  };
}

