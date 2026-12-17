import { useEffect, useRef, useState } from 'react';
import { useLang } from '../lib/lang';
import { externalBrowserName, externalBrowserUrl, inLineBrowser, LINE_SHEET_KEY, lineSheetDue } from '../lib/lineBrowser';

/** Shows the page first, then the explaining sheet, so people see the link works. */
const SHEET_DELAY_MS = 1000;

type Step = 'waiting' | 'sheet' | 'bar' | 'closed';

function readDismissed() {
  try {
    return localStorage.getItem(LINE_SHEET_KEY);
  } catch {
    return null;
  }
}

function rememberDismissed() {
  try {
    localStorage.setItem(LINE_SHEET_KEY, String(Date.now()));
  } catch {
    // Private mode: the sheet just shows again next time.
  }
}

/**
 * Only inside LINE's in-app browser, where Google sign-in, installing the app and notifications don't work.
 * First a sheet that explains why to open the phone's own browser; once someone stays in LINE, a bar at the top.
 */
export function LineBrowserBanner() {
  const inLine = inLineBrowser();
  const [step, setStep] = useState<Step>(() => (lineSheetDue(readDismissed()) ? 'waiting' : 'bar'));

  useEffect(() => {
    if (!inLine || step !== 'waiting') return;
    const timer = setTimeout(() => setStep('sheet'), SHEET_DELAY_MS);
    return () => clearTimeout(timer);
  }, [inLine, step]);

  if (!inLine || step === 'waiting' || step === 'closed') return null;
  const stay = () => {
    rememberDismissed();
    setStep('bar');
  };
  return step === 'sheet' ? <LineSheet onStay={stay} /> : <LineBar onClose={() => setStep('closed')} />;
}

function CompassIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  );
}

function OpenButton({ className }: { className: string }) {
  const { L } = useLang();
  const browser = externalBrowserName();
  return (
    <a className={className} href={externalBrowserUrl()}>
      <CompassIcon />
      {L(`เปิดใน ${browser}`, `Open in ${browser}`)}
    </a>
  );
}

function LineBar({ onClose }: { onClose: () => void }) {
  const { L } = useLang();
  const browser = externalBrowserName();
  return (
    <div className="line-banner" role="region" aria-label={L(`เปิดใน ${browser}`, `Open in ${browser}`)}>
      <div className="line-banner-row">
        <span className="line-banner-icon"><CompassIcon /></span>
        <div className="line-banner-text">
          <b>{L(`เปิดใน ${browser} เพื่อใช้งานเต็มที่`, `Open in ${browser} for the full app`)}</b>
          <span>{L('ล็อกอิน Google · ติดตั้งแอป · รับแจ้งเตือน', 'Google login · Install the app · Notifications')}</span>
        </div>
        <button type="button" className="line-banner-x" aria-label={L('ปิด', 'Close')} onClick={onClose}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <OpenButton className="line-open" />
    </div>
  );
}

function Benefit({ icon, title, sub }: { icon: React.ReactNode; title: string; sub: string }) {
  return (
    <li>
      <span aria-hidden="true">{icon}</span>
      <div><b>{title}</b><small>{sub}</small></div>
    </li>
  );
}

const svg = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);

function LineSheet({ onStay }: { onStay: () => void }) {
  const { L } = useLang();
  const browser = externalBrowserName();
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Focus the sheet itself so screen readers start at its title, without a focus ring on a tapped phone.
    dialog.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onStay();
    window.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', key);
      document.body.style.overflow = prev;
    };
  }, [onStay]);

  return (
    <div className="line-sheet-back" onClick={onStay}>
      <div ref={dialog} tabIndex={-1} className="line-sheet" role="dialog" aria-modal="true" aria-labelledby="line-sheet-title" onClick={(e) => e.stopPropagation()}>
        <i className="line-sheet-handle" aria-hidden="true" />
        <h2 id="line-sheet-title">{L(`เปิดใน ${browser} ดีกว่านะ`, `Better in ${browser}`)}</h2>
        <p>{L('ในหน้าต่างของ LINE บางอย่างใช้ไม่ได้', 'Some things don’t work inside LINE')}</p>
        <ul>
          <Benefit
            icon={svg(<><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M17 6l3 3M15 8l2 2" /></>)}
            title={L('ล็อกอินด้วย Google ได้', 'Log in with Google')}
            sub={L('Google ไม่อนุญาตให้ล็อกอินใน LINE', 'Google doesn’t allow logging in inside LINE')}
          />
          <Benefit
            icon={svg(<><rect x="5" y="2" width="14" height="20" rx="3" /><path d="M12 8v6M9 11h6" /></>)}
            title={L('ติดตั้งแอปลงหน้าจอโฮม', 'Add the app to your home screen')}
            sub={L('เปิดใช้ได้ทันทีเหมือนแอปทั่วไป', 'Open it like any other app')}
          />
          <Benefit
            icon={svg(<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" />)}
            title={L('รับแจ้งเตือนออเดอร์', 'Get order notifications')}
            sub={L('รู้ทันทีเมื่อร้านรับออเดอร์หรือของมาส่ง', 'Know when a shop accepts or delivers')}
          />
        </ul>
        <div className="line-sheet-actions">
          <OpenButton className="line-open line-open-lg" />
          <button type="button" className="line-stay" onClick={onStay}>{L('ดูใน LINE ต่อ', 'Keep browsing in LINE')}</button>
        </div>
      </div>
    </div>
  );
}
