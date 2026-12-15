import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { SafariInstallGuide } from './SafariInstallGuide';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

// Capture the browser event early, including while the session is being restored.
let pendingPrompt: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  pendingPrompt = event as InstallPromptEvent;
  notify();
});
window.addEventListener('appinstalled', () => {
  pendingPrompt = null;
  installed = true;
  notify();
});
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const snapshot = () => installed ? true : pendingPrompt;

function deviceKind(): 'ios' | 'android' | 'desktop' {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function InstallApp({ lang, variant = 'link', onDismiss }: {
  lang: 'th' | 'en'; variant?: 'link' | 'banner' | 'row'; onDismiss?: () => void;
}) {
  const installState = useSyncExternalStore(subscribe, snapshot);
  const prompt = installState === true ? null : installState;
  const [standalone, setStandalone] = useState(isStandalone);
  const [open, setOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'select'>('idle');
  const dialog = useRef<HTMLDialogElement>(null);
  const device = deviceKind();
  const en = lang === 'en';
  const inApp = /Line\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(navigator.userAgent);
  const url = window.location.origin + window.location.pathname;

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const update = () => setStandalone(isStandalone());
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const el = dialog.current;
    if (open && el && !el.open) el.showModal();
    if (!open && el?.open) el.close();
  }, [open]);

  function openGuide() {
    setCopyStatus('idle');
    setOpen(true);
  }

  async function install() {
    if (device === 'ios') {
      openGuide();
      return;
    }
    if (prompt) {
      pendingPrompt = null;
      notify();
      try {
        await prompt.prompt();
        await prompt.userChoice;
        return;
      } catch {
        // Browser declined the prompt; offer manual instructions.
      }
    }
    openGuide();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('select');
    }
  }

  if (standalone || installState === true) return null;
  const steps = device === 'ios'
    ? (en ? ['Open this page in Safari.', 'Tap Share in the Safari toolbar or page menu.', 'Choose Add to Home Screen, then tap Add.']
      : ['เปิดหน้านี้ใน Safari', 'แตะปุ่มแชร์ในแถบ Safari หรือเมนูของหน้าเว็บ', 'เลือก “เพิ่มไปยังหน้าจอโฮม” แล้วแตะ “เพิ่ม”'])
    : device === 'android'
      ? (en ? ['Open this page in Chrome.', 'Tap the three-dot menu ⋮.', 'Choose Install app or Add to Home screen, then confirm.']
        : ['เปิดหน้านี้ใน Chrome', 'แตะเมนูจุดสามจุด ⋮', 'เลือก “ติดตั้งแอป” หรือ “เพิ่มไปยังหน้าจอหลัก” แล้วยืนยัน'])
      : (en ? ['Open this page on your phone.', 'On iPhone, use Safari → Share. On Android, use Chrome → Menu.', 'Choose Add to Home Screen or Install app.']
        : ['เปิดหน้านี้บนมือถือ', 'iPhone ใช้ Safari → แชร์ ส่วน Android ใช้ Chrome → เมนู', 'เลือกเพิ่มไปยังหน้าจอโฮมหรือติดตั้งแอป']);

  return (
    <section className={'install-app install-app-' + variant}>
      {variant === 'banner' && <>
        <div className="install-app-banner-copy">
          <b>{en ? 'Talad Luk Baan on your home screen' : 'ตลาดลูกบ้านบนหน้าจอมือถือ'}</b>
          <small>{en ? 'Open the marketplace from your home screen and stay up to date with notifications.' : 'เปิดใช้งานได้สะดวกจากหน้าจอหลัก เพื่อรับการแจ้งเตือน'}</small>
        </div>
        {onDismiss && <button type="button" className="install-app-dismiss" aria-label={en ? 'Dismiss install banner' : 'ปิดแบนเนอร์ติดตั้ง'} onClick={onDismiss}>×</button>}
      </>}
      <button type="button" className={variant === 'link' ? 'install-app-card' : variant === 'row' ? 'li install-app-row-trigger' : 'install-app-trigger'} onClick={() => void install()}>
        {variant === 'link' && <>
          <span className="install-card-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M12 6v8m-3-3 3 3 3-3M10 18h4" /></svg>
          </span>
          <span className="install-card-copy">
            <b>{en ? 'Install web app' : 'ติดตั้งเว็บแอป'}</b>
            <small>{en ? 'Add Talad Luk Baan to your home screen for easy access and notifications' : 'เพิ่มตลาดลูกบ้านไว้หน้าจอมือถือ เพื่อรับการแจ้งเตือน'}</small>
          </span>
          <span className="install-card-arrow" aria-hidden="true">›</span>
        </>}
        {variant === 'row' && <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M12 6v8m-3-3 3 3 3-3M10 18h4" /></svg>}
        {variant === 'row' ? <span className="install-app-row-copy">
          <b>{en ? 'Install web app' : 'ติดตั้งเว็บแอป'}</b>
          <small>{en ? 'Add to your home screen for easy access and notifications' : 'เพิ่มตลาดลูกบ้านไว้หน้าจอมือถือ เพื่อรับการแจ้งเตือน'}</small>
        </span> : variant === 'banner' ? (en ? 'Install web app' : 'ติดตั้งเว็บแอป') : null}
        {variant === 'row' && <span aria-hidden="true">›</span>}
      </button>
      <dialog ref={dialog} className="install-app-dialog" onClose={() => setOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}
        aria-labelledby="install-app-title">
        <div className="install-app-content">
          <div className="install-app-heading">
            <h2 id="install-app-title">{en ? 'Add to Home Screen' : 'เพิ่มไปยังหน้าจอโฮม'}</h2>
            <button type="button" className="install-app-close" aria-label={en ? 'Close' : 'ปิด'} onClick={() => setOpen(false)}>×</button>
          </div>
          {inApp && <p>{en ? 'Open this link in Safari or Chrome using your browser menu.' : 'กรุณาเปิดลิงก์นี้ใน Safari หรือ Chrome จากเมนูของแอปที่ใช้อยู่'}</p>}
          {device === 'ios' ? <SafariInstallGuide en={en} onDone={() => setOpen(false)} /> : <ol>{steps.map((item) => <li key={item}>{item}</li>)}</ol>}
          {(device !== 'ios' || inApp) && <button type="button" className="install-app-trigger" onClick={() => void copyLink()}>
            {copyStatus === 'copied' ? (en ? 'Link copied' : 'คัดลอกลิงก์แล้ว') : (en ? 'Copy link' : 'คัดลอกลิงก์')}
          </button>}
          {copyStatus === 'select' && <label className="install-app-link">{en ? 'Select and copy this link' : 'เลือกลิงก์เพื่อคัดลอก'}<input readOnly value={url} onFocus={(event) => event.currentTarget.select()} /></label>}
          {device !== 'ios' && <button type="button" className="install-app-done" onClick={() => setOpen(false)}>{en ? 'Done' : 'เข้าใจแล้ว'}</button>}
        </div>
      </dialog>
    </section>
  );
}
