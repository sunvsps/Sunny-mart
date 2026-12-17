import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AuthProvider } from './lib/auth';
import { LangProvider } from './lib/lang';
import { trackVisualViewport } from './lib/viewport';
import { unlockAudioOnFirstTap } from './lib/sound';
import './styles.css';
import './main.css';
import './tabbar.css';
import './chat.css';
import './market-order.css';
import './responsive.css';

trackVisualViewport();
unlockAudioOnFirstTap();

// A page chunk from an older deploy can be gone from the server: reload once to get the new build.
window.addEventListener('vite:preloadError', (event) => {
  if (sessionStorage.getItem('chunk-reload')) return;
  sessionStorage.setItem('chunk-reload', '1');
  event.preventDefault();
  window.location.reload();
});
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('chunk-reload'), 10_000));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </LangProvider>
  </StrictMode>,
);
