import { useState } from 'react';
import { useLang } from '../lib/lang';
import { externalBrowserUrl, inLineBrowser } from '../lib/lineBrowser';

/** Shown only inside LINE's in-app browser: LINE can't install the PWA, so offer a way out to Safari/Chrome. */
export function LineBrowserBanner() {
  const { L } = useLang();
  const [hidden, setHidden] = useState(false);
  if (hidden || !inLineBrowser()) return null;

  return (
    <div className="line-banner" role="status">
      <span>{L('เปิดใน Safari/Chrome เพื่อติดตั้งแอปและรับการแจ้งเตือน', 'Open in Safari/Chrome to install the app and get notifications')}</span>
      <a href={externalBrowserUrl()} onClick={() => setTimeout(() => setHidden(true), 500)}>{L('เปิดเลย', 'Open')}</a>
      <button type="button" aria-label={L('ปิด', 'Close')} onClick={() => setHidden(true)}>×</button>
    </div>
  );
}
