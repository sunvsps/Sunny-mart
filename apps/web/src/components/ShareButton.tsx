import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { toast } from '../lib/hooks';
import { useLang } from '../lib/lang';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SHOP_PATH = new RegExp(`^/shop/(${UUID})(?:\\?item=(${UUID}))?$`, 'i');
const LISTING_PATH = new RegExp(`^/market/item/(${UUID})$`, 'i');

/**
 * Link to an in-app route that works when opened outside the app. A shop, menu item or market
 * listing gets a short link (/s/<shop>[/<item>] or /m/<listing>, the first 8 characters of each id);
 * the web server redirects it and sends LINE users to their own browser. Shared links never carry
 * LINE's openExternalBrowser parameter: inside LINE the app itself offers the phone's browser.
 */
export function shareUrl(path: string, base: string = location.href) {
  const app = new URL('.', base);
  const shop = SHOP_PATH.exec(path);
  const code = (id: string) => id.slice(0, 8).toLowerCase();
  if (shop) return new URL(`s/${code(shop[1]!)}${shop[2] ? `/${code(shop[2])}` : ''}`, app).href;
  const listing = LISTING_PATH.exec(path);
  if (listing) return new URL(`m/${code(listing[1]!)}`, app).href;
  return `${app.origin}${app.pathname}#${path}`;
}

const APP_NAME = 'ตลาดลูกบ้าน';

/** Share button: opens our own share sheet with a message preview and app targets. */
export function ShareButton({ title, path, className = 'ib' }: { title: string; path: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-label="แชร์" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
        </svg>
      </button>
      {open && <ShareSheet title={title} url={shareUrl(path)} onClose={() => setOpen(false)} />}
    </>
  );
}

type Target = { key: string; label: string; bg: string; icon: ReactNode; href?: string; run?: () => void };

function ShareSheet({ title, url, onClose }: { title: string; url: string; onClose: () => void }) {
  const { L } = useLang();
  const message = L(`ลองดู ${title} ใน ${APP_NAME} สิ! ${url}`, `Check out ${title} on ${APP_NAME}! ${url}`);
  const text = encodeURIComponent(message);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', k);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast(L('คัดลอกข้อความแล้ว', 'Message copied'));
      onClose();
    } catch {
      toast(L('คัดลอกข้อความไม่ได้', 'Could not copy the message'), 'error');
    }
  };

  const more = async () => {
    await navigator.share({ title, text: message }).catch(() => undefined);
    onClose();
  };

  const targets: Target[] = [
    { key: 'copy', label: L('คัดลอกข้อความ', 'Copy message'), bg: '#eaf5f6', icon: <IconLink />, run: () => void copy() },
    { key: 'wa', label: 'WhatsApp', bg: '#5dcc70', icon: <IconWhatsApp />, href: `https://wa.me/?text=${text}` },
    {
      key: 'fbm',
      label: 'Messenger',
      bg: 'linear-gradient(225deg,#ff7061 0%,#ff5280 25%,#a033ff 60%,#0695ff 100%)',
      icon: <IconMessenger />,
      href: `fb-messenger://share/?link=${encodeURIComponent(url)}`,
    },
    { key: 'sms', label: L('ข้อความ', 'Messages'), bg: '#5dcc70', icon: <IconBubble />, href: `sms:?&body=${text}` },
    { key: 'line', label: 'LINE', bg: '#5dcc70', icon: <IconLine />, href: `https://line.me/R/share?text=${text}` },
  ];
  if (typeof navigator.share === 'function') {
    targets.push({ key: 'more', label: L('เพิ่มเติม', 'More'), bg: '#eaf5f6', icon: <IconMore />, run: () => void more() });
  }

  return createPortal(
    <div className="shs-ov" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="shs" role="dialog" aria-modal="true" aria-label={L('แชร์', 'Share')}>
        <div className="shs-grab" />
        <div className="shs-preview">
          <b>{L('ตัวอย่างข้อความ', 'Message preview')}</b>
          <p>{message}</p>
        </div>
        <div className="shs-grid">
          {targets.map((t) =>
            t.href ? (
              <a key={t.key} className="shs-t" href={t.href} target="_blank" rel="noopener noreferrer" aria-label={t.label} onClick={onClose}>
                <span style={{ background: t.bg }}>{t.icon}</span>
              </a>
            ) : (
              <button key={t.key} type="button" className="shs-t" aria-label={t.label} onClick={t.run}>
                <span style={{ background: t.bg }}>{t.icon}</span>
              </button>
            ),
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

const svg = { viewBox: '0 0 24 24', width: 30, height: 30, 'aria-hidden': true } as const;

function IconLink() {
  return (
    <svg {...svg} fill="none" stroke="#21403a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </svg>
  );
}

function IconWhatsApp() {
  return (
    <svg {...svg} fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 20.5l1.3-4.4A8.5 8.5 0 1 1 8 19.4z" />
      <path d="M9 8.6c.3-.6.6-.6.9-.6h.5c.2 0 .4 0 .5.4l.7 1.6c.1.2 0 .4-.1.6l-.5.6c-.1.2-.1.3 0 .5a6 6 0 0 0 2.8 2.5c.2.1.4.1.5-.1l.6-.7c.2-.2.4-.2.6-.1l1.6.8c.2.1.3.2.3.4 0 .5-.2 1.2-.7 1.5-.6.4-1.5.6-3-.1a10 10 0 0 1-4.5-4.1c-.6-1.1-.5-2.2-.2-2.8z" fill="#fff" stroke="none" />
    </svg>
  );
}

function IconMessenger() {
  return (
    <svg {...svg} fill="none" stroke="#fff" strokeWidth="1.9" strokeLinejoin="round">
      <path d="M12 3c-5 0-9 3.7-9 8.4 0 2.6 1.2 4.9 3.2 6.4V21l3-1.6c.9.2 1.8.4 2.8.4 5 0 9-3.7 9-8.4S17 3 12 3z" />
      <path d="M7 13.6l3.2-3.4 2.3 1.9 3.5-2-3.2 3.4-2.3-1.9z" fill="#fff" />
    </svg>
  );
}

function IconBubble() {
  return (
    <svg {...svg} fill="#fff">
      <path d="M12 4C6.8 4 3 7.3 3 11.3c0 2.3 1.3 4.3 3.3 5.6-.1 1.2-.7 2.3-1.6 3.1 1.9 0 3.6-.7 4.8-1.8.8.2 1.6.3 2.5.3 5.2 0 9-3.3 9-7.2S17.2 4 12 4z" />
    </svg>
  );
}

function IconLine() {
  return (
    <svg viewBox="0 0 40 40" width="44" height="44" aria-hidden="true">
      <path d="M20 6C11.7 6 5 11.4 5 18c0 5.9 5.3 10.8 12.5 11.8.5.1 1.1.3 1.3.7.1.4.1.9 0 1.3l-.2 1.3c-.1.4-.3 1.5 1.3.8s8.7-5.1 11.8-8.8C33.9 22.6 35 20.4 35 18 35 11.4 28.3 6 20 6z" fill="#fff" />
      <text x="20" y="21.5" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="800" fontSize="8.6" fill="#5dcc70">LINE</text>
    </svg>
  );
}

function IconMore() {
  return (
    <svg {...svg} fill="#21403a">
      <circle cx="5.5" cy="12" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="18.5" cy="12" r="1.9" />
    </svg>
  );
}
