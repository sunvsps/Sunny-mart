import { useState } from 'react';
import { useLang } from '../lib/lang';
import { EXTERNAL_BROWSER_PARAM } from './ShareButton';

const inLineBrowser = () => /\bLine\//i.test(navigator.userAgent);

/** Shown only inside LINE's in-app browser: LINE can't install the PWA, so offer a way out to Safari/Chrome. */
export function LineBrowserBanner() {
  const { L } = useLang();
  const [hidden, setHidden] = useState(false);
  if (hidden || !inLineBrowser()) return null;

  const url = new URL(location.href);
  url.searchParams.set(EXTERNAL_BROWSER_PARAM, '1');

  return (
    <div className="line-banner" role="status">
      <span>{L('เปิดใน Safari/Chrome เพื่อติดตั้งแอปและรับการแจ้งเตือน', 'Open in Safari/Chrome to install the app and get notifications')}</span>
      <a href={url.toString()} onClick={() => setTimeout(() => setHidden(true), 500)}>{L('เปิดเลย', 'Open')}</a>
      <button type="button" aria-label={L('ปิด', 'Close')} onClick={() => setHidden(true)}>×</button>
    </div>
  );
}
