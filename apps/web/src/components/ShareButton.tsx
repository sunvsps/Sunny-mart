import { toast } from '../lib/hooks';

/** Link to an in-app route that works when opened outside the app. */
export const shareUrl = (path: string) => `${location.origin}${location.pathname}#${path}`;

/** Share sheet where the browser has one, else copy the link. */
export function ShareButton({ title, path, className = 'ib' }: { title: string; path: string; className?: string }) {
  const share = async () => {
    const url = shareUrl(path);
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('คัดลอกลิงก์แล้ว');
    } catch {
      toast('คัดลอกลิงก์ไม่ได้', 'error');
    }
  };
  return (
    <button type="button" className={className} aria-label="แชร์" onClick={() => void share()}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
      </svg>
    </button>
  );
}
