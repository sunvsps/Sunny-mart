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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </LangProvider>
  </StrictMode>,
);
