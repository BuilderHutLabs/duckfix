import { useCallback, useEffect, useState } from 'react';
import { downloadOffline, hasSimd, offlineFiles, offlineSize, offlineStatus } from '../export/ocrOffline';
import { currentLanguage, formatSize } from '../i18n';
import { RowIcon, SettingsGroup } from './SettingsRows';
import { strings } from './strings';

type State =
  { kind: 'checking' } | { kind: 'ready' } | { kind: 'missing'; size: number } | { kind: 'downloading'; pct: number } | { kind: 'failed' };

/** Without CacheStorage (an old browser, a test) there is nothing to keep: the row is not shown. */
const supported = () => typeof caches !== 'undefined' && typeof fetch !== 'undefined';

/**
 * "Rozpoznawanie tekstu bez internetu" in the settings: whether everything text recognition needs
 * (in the app's language) is on the phone, and "Pobierz" to get what is not.
 */
export function OfflineOcrRow() {
  const [state, setState] = useState<State>({ kind: 'checking' });
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const files = useCallback(
    async () => offlineFiles(new URL(import.meta.env.BASE_URL, location.href).href, currentLanguage(), await hasSimd()),
    [],
  );

  useEffect(() => {
    if (!supported()) return;
    let live = true;
    void files()
      .then(offlineStatus)
      .then(async ({ missing }) => {
        if (!live) return;
        if (!missing.length) return setState({ kind: 'ready' });
        setState({ kind: 'missing', size: 0 });
        const size = await offlineSize(missing);
        if (live) setState((s) => (s.kind === 'missing' ? { kind: 'missing', size } : s));
      })
      .catch(() => live && setState({ kind: 'failed' }));
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      live = false;
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [files]);

  if (!supported()) return null;

  const download = () => {
    setState({ kind: 'downloading', pct: 0 });
    files()
      .then((f) =>
        downloadOffline(f, (done, total) => setState({ kind: 'downloading', pct: total ? Math.round((done / total) * 100) : 100 })),
      )
      .then(
        () => setState({ kind: 'ready' }),
        () => setState({ kind: 'failed' }),
      );
  };

  return (
    <SettingsGroup
      title={strings.settingsText}
      label={strings.offlineOcr}
      note={
        <p className="settings-hint" role="status">
          {state.kind === 'checking'
            ? strings.offlineChecking
            : state.kind === 'ready'
              ? strings.offlineReady
              : state.kind === 'downloading'
                ? strings.offlineDownloading(state.pct)
                : state.kind === 'failed'
                  ? strings.offlineFailed
                  : online
                    ? strings.offlineMissing(state.size ? formatSize(state.size) : '')
                    : strings.offlineNeedNet}
        </p>
      }
    >
      <div className="ios-row offline-ocr">
        <RowIcon glyph="text" />
        <span className="ios-label">{strings.offlineOcrShort}</span>
        {state.kind === 'ready' && (
          <span className="offline-ocr-ok" aria-hidden="true">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
        )}
        {(state.kind === 'missing' || state.kind === 'failed') && (
          <button type="button" className="offline-ocr-btn" disabled={!online} onClick={download}>
            {state.kind === 'failed' ? strings.offlineRetry : strings.offlineDownload}
          </button>
        )}
        {state.kind === 'downloading' && (
          <span className="offline-ocr-bar" aria-hidden="true">
            <span style={{ width: `${state.pct}%` }} />
          </span>
        )}
      </div>
    </SettingsGroup>
  );
}
