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
import { loadLanguage, setLanguage } from './i18n';

setLanguage(loadLanguage());
initTheme();
syncAppHeight();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
