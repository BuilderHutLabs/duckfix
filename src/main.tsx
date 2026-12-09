import React from 'react';
// IBM Plex Sans, kept in the app (works offline); Polish letters are in latin-ext
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-700.css';
import '@fontsource/ibm-plex-sans/latin-ext-400.css';
import '@fontsource/ibm-plex-sans/latin-ext-500.css';
import '@fontsource/ibm-plex-sans/latin-ext-600.css';
import '@fontsource/ibm-plex-sans/latin-ext-700.css';
import ReactDOM from 'react-dom/client';
import { App } from './ui/App';
import { initTheme } from './ui/theme';
import { syncAppHeight } from './ui/viewport';
import { currentLanguage, loadLanguage, setLanguage } from './i18n';
import { prefetchOcr } from './export/ocrOffline';

setLanguage(loadLanguage());
initTheme();
syncAppHeight();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// a while after the start, when the phone is idle: text recognition is made ready to work offline
// (not part of the install, so the app opens and installs fast)
window.addEventListener('load', () => {
  window.setTimeout(() => {
    const go = () =>
      void prefetchOcr({
        base: new URL(import.meta.env.BASE_URL, location.href).href,
        lang: currentLanguage(),
        online: navigator.onLine !== false,
        saveData: !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
        controlled: !!navigator.serviceWorker?.controller,
      });
    if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 10_000 });
    else go();
  }, 15_000);
});
