import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAppStore, LAST_BACKUP_KEY } from './store';
import { strings } from './strings';
import { ANALYSIS_MAX_SIDE } from '../pipeline/analyze';
import { DEFAULT_THRESHOLDS } from '../orientation/policy';
import { STORAGE_NS } from '../config';
import { currentLanguage } from '../i18n';
import { channelOf, iPhoneInBrowser, issuesOf, parseUA, sizeText, type Issue, type PlatformHints } from '../diagnostics/info';
import { downloadOffline, hasSimd, offlineFiles, offlineSize, offlineStatus } from '../export/ocrOffline';
import { isWeakDevice } from './device';
import { SettingsGroup } from './SettingsRows';
import { loadPalette, loadTheme, textSize } from './theme';

const TAPS = 5;
const TAPS_WINDOW_MS = 3000;
export const DIAG_HASH = '#diag';

/** Click handler that calls `onUnlock` after 5 taps within 3 s (hidden entry to diagnostics). */
export function useSecretTaps(onUnlock: () => void): () => void {
  const taps = useRef<number[]>([]);
  return useCallback(() => {
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < TAPS_WINDOW_MS), now];
    if (taps.current.length >= TAPS) {
      taps.current = [];
      onUnlock();
    }
  }, [onUnlock]);
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** What the browser and the phone say, gathered once the screen opens (unknown stays undefined). */
interface Found {
  usage?: number;
  quota?: number;
  persisted?: boolean;
  updateWaiting: boolean;
  ocrFiles?: number;
  ocrMissing?: string[];
  ocrMissingSize?: number;
  simd?: boolean;
  /** The real system version and model, where Chrome tells them (its user agent says "Android 10"). */
  hints?: PlatformHints;
}

const installed = () =>
  (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
  (navigator as { standalone?: boolean }).standalone === true;

const ocrFilesNow = async () => offlineFiles(new URL(import.meta.env.BASE_URL, location.href).href, currentLanguage(), await hasSimd());

async function gather(): Promise<Found> {
  const f: Found = { updateWaiting: false };
  try {
    const est = await navigator.storage?.estimate?.();
    f.usage = est?.usage;
    f.quota = est?.quota;
    f.persisted = await navigator.storage?.persisted?.();
  } catch {
    // not available (private mode / old Safari)
  }
  try {
    f.updateWaiting = !!(await navigator.serviceWorker?.getRegistration?.())?.waiting;
  } catch {
    // no service worker (developer copy)
  }
  try {
    const uaData = (navigator as { userAgentData?: { getHighEntropyValues(h: string[]): Promise<PlatformHints> } }).userAgentData;
    f.hints = await uaData?.getHighEntropyValues(['platformVersion', 'model']);
  } catch {
    // not given (other browsers): the user agent is read alone
  }
  try {
    f.simd = await hasSimd();
    if (typeof caches !== 'undefined') {
      const files = await ocrFilesNow();
      f.ocrFiles = files.length;
      f.ocrMissing = (await offlineStatus(files)).missing;
    }
  } catch {
    // CacheStorage not allowed here
  }
  return f;
}

/** ✓ (all right) or ! (to fix): drawn like the app's other icons, no coloured dot or badge. */
function StateIcon({ kind }: { kind: 'ok' | 'warn' }) {
  return (
    <svg
      className={`diag-icon ${kind}`}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 'ok' ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5v5.5M12 16.5h.01" />}
    </svg>
  );
}

/** A row of Diagnostyka: a name (with a grey line under it), its value or a button, and ✓ or ! in front. */
function Row({ label, sub, value, dot }: { label: string; sub?: string; value?: ReactNode; dot?: 'ok' | 'warn' }) {
  return (
    <div className={sub ? 'ios-row ios-row-two diag-row' : 'ios-row diag-row'}>
      {dot && <StateIcon kind={dot} />}
      <span className="ios-label">
        {label}
        {sub && <span className="ios-sub">{sub}</span>}
      </span>
      {value !== undefined && <span className="ios-value">{value}</span>}
    </div>
  );
}

/**
 * Diagnostyka, like the settings: the app and its version, what needs fixing (with a button to fix
 * it), your data, text recognition, the phone, the last file opened and the settings. "Kopiuj
 * raport" copies all of it, technical details included, in the app's language.
 */
export function Diagnostics({ onClose }: { onClose(): void }) {
  const store = useAppStore();
  const { metricsReport, metricsSummary, keepStorage, libraryStats, library, folders, autoRotate, deskew, detectBlank } = store;
  // read from "Moje dokumenty" now: the list in the state is refreshed only on the start screen
  const [stats, setStats] = useState({ docs: library.length, folders: folders.length });
  useEffect(() => {
    void libraryStats()
      .then((s) => s && setStats(s))
      .catch(() => {});
  }, [libraryStats]);
  const [found, setFound] = useState<Found | null>(null);
  const [copied, setCopied] = useState(false);
  const [persistAsked, setPersistAsked] = useState(false);
  const [ocrPct, setOcrPct] = useState<number | null>(null);
  const pre = useRef<HTMLPreElement>(null);

  const refresh = useCallback(() => void gather().then(setFound), []);
  useEffect(refresh, [refresh]);

  const lang = currentLanguage();
  const day = (t: number) => new Date(t).toLocaleDateString(lang);
  const appName = import.meta.env.VITE_APP_NAME || strings.appName;
  const channel = channelOf(STORAGE_NS, import.meta.env.DEV);
  const inApp = installed();
  const ua = navigator.userAgent;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lastBackup = Number(localStorage.getItem(LAST_BACKUP_KEY)) || 0;
  const m = metricsSummary();
  const heap = (performance as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  const issues: Issue[] = found
    ? issuesOf({ updateWaiting: found.updateWaiting, persisted: found.persisted, ocrMissing: found.ocrMissing?.length })
    : [];
  const yesNo = (v: boolean | undefined) => (v === undefined ? strings.diagUnknown : v ? strings.diagYes : strings.diagNo);
  const themeName = { auto: strings.themeAuto, light: strings.themeLight, dark: strings.themeDark }[loadTheme()];
  const paletteName = {
    warm: strings.paletteWarm,
    blue: strings.paletteBlue,
    mint: strings.paletteMint,
    lavender: strings.paletteLavender,
  }[loadPalette()];
  const sizeName = { small: strings.textSmall, normal: strings.textNormal, large: strings.textLarge }[textSize.load()];
  const switches = [autoRotate && strings.autoRotate, deskew && strings.deskew, detectBlank && strings.detectBlank].filter(Boolean);
  const ocrReady = found?.ocrMissing !== undefined && found.ocrMissing.length === 0;

  // the missing text recognition files: how much to download (asked once they are known)
  useEffect(() => {
    const missing = found?.ocrMissing;
    if (!missing?.length || found?.ocrMissingSize !== undefined) return;
    void offlineSize(missing).then((size) => setFound((f) => (f ? { ...f, ocrMissingSize: size } : f)));
  }, [found]);

  const fixPersist = async () => {
    setPersistAsked(true);
    await keepStorage();
    refresh();
  };
  const fixOcr = async () => {
    setOcrPct(0);
    try {
      await downloadOffline(await ocrFilesNow(), (done, total) => setOcrPct(total ? Math.round((done / total) * 100) : 100));
    } catch {
      // no internet: the row stays, its button can be tapped again
    }
    setOcrPct(null);
    refresh();
  };
  const fixUpdate = async () => {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    navigator.serviceWorker?.addEventListener('controllerchange', () => window.location.reload(), { once: true });
    reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
  };

  const report = [
    `${appName} — ${strings.diagTitle}`,
    `${strings.diagRDate}: ${new Date().toISOString()}`,
    `${strings.diagVersion(day(Date.parse(__BUILD__.date)), __BUILD__.sha)} (${channel})`,
    inApp ? strings.diagInstalled : strings.diagInBrowser,
    '',
    `${strings.diagDocs}: ${strings.diagDocsValue(stats.docs, stats.folders)}`,
    found?.usage !== undefined ? `${strings.diagUsed}: ${mb(found.usage)} / ${mb(found.quota ?? 0)}` : '',
    `${strings.diagPersist}: ${yesNo(found?.persisted)}`,
    `${strings.diagLastBackup}: ${lastBackup ? day(lastBackup) : strings.diagNever}`,
    `${strings.diagOcrOffline}: ${found?.ocrMissing === undefined ? strings.diagUnknown : ocrReady ? strings.diagOcrReady(found.ocrFiles ?? 0) : strings.diagOcrMissing(found.ocrMissing.length)}`,
    `${strings.diagSimd}: ${yesNo(found?.simd)}`,
    `${strings.diagSystem}: ${parseUA(ua, found?.hints)}`,
    `${strings.diagScreen}: ${strings.diagScreenValue(screen.width, screen.height, String(window.devicePixelRatio || 1))}`,
    `${strings.diagPower}: ${isWeakDevice() ? strings.diagPowerLow : strings.diagPowerFull}${nav.hardwareConcurrency && nav.deviceMemory ? ` (${strings.diagPowerDetail(String(nav.hardwareConcurrency), strings.diagMemoryAtLeast(nav.deviceMemory))})` : ''}`,
    `${strings.afterOpening}: ${switches.join(', ') || strings.diagNone}`,
    `${strings.theme}: ${themeName} · ${paletteName} · ${sizeName} · ${lang}`,
    '',
    `— ${strings.diagTech} —`,
    `ANALYSIS_MAX_SIDE: ${ANALYSIS_MAX_SIDE}`,
    `DEFAULT_THRESHOLDS: minConfidence=${DEFAULT_THRESHOLDS.minConfidence}, minInk=${DEFAULT_THRESHOLDS.minInk}`,
    metricsReport(ua),
    heap ? strings.diagMemory(mb(heap.usedJSHeapSize), mb(heap.totalJSHeapSize), mb(heap.jsHeapSizeLimit)) : '',
    found?.usage !== undefined ? strings.diagStorage(mb(found.usage), mb(found.quota ?? 0)) : '',
    found?.persisted !== undefined ? strings.diagPersisted(found.persisted) : '',
  ]
    .filter((l, i, all) => l !== '' || (all[i - 1] !== '' && i > 0))
    .join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
    } catch {
      // no clipboard API (or denied): show the report selected, to copy by hand
      const el = pre.current;
      const sel = window.getSelection();
      if (!el || !sel) return;
      el.closest('details')?.setAttribute('open', '');
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };
  const canShare = typeof navigator.share === 'function';

  const issueRow = (i: Issue) =>
    i === 'update' ? (
      <Row
        key={i}
        dot="warn"
        label={strings.diagUpdate}
        sub={strings.diagUpdateDetail}
        value={<FixButton onClick={fixUpdate}>{strings.updateAction}</FixButton>}
      />
    ) : i === 'persist' ? (
      <Row
        key={i}
        dot="warn"
        label={strings.diagPersistOffTitle}
        sub={persistAsked ? strings.diagPersistDenied : strings.diagPersistOff}
        value={<FixButton onClick={() => void fixPersist()}>{strings.diagPersistDo}</FixButton>}
      />
    ) : (
      <Row
        key={i}
        dot="warn"
        label={strings.diagOcrFixTitle}
        sub={strings.diagOcrFixDetail(found?.ocrMissingSize ? sizeText(found.ocrMissingSize, lang) : '')}
        value={ocrPct !== null ? `${ocrPct}%` : <FixButton onClick={() => void fixOcr()}>{strings.offlineDownload}</FixButton>}
      />
    );

  return (
    <main className="diag">
      <header className="diag-bar">
        <button type="button" className="ios-back diag-back" aria-label={strings.close} onClick={onClose}>
          <svg width="11" height="18" viewBox="0 0 11 18" aria-hidden="true">
            <path d="M9 2L2 9l7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {strings.back}
        </button>
        <h1 className="diag-title">{strings.diagTitle}</h1>
      </header>
      <div className="ios-settings diag-body">
        <div className="diag-hero">
          <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" />
          <div>
            <strong>{appName}</strong>
            <span>{strings.diagVersion(day(Date.parse(__BUILD__.date)), __BUILD__.sha)}</span>
            <span>{inApp ? strings.diagInstalled : strings.diagInBrowser}</span>
            {found && (
              <span className={issues.length ? 'diag-state warn' : 'diag-state ok'} role="status">
                <StateIcon kind={issues.length ? 'warn' : 'ok'} />
                {issues.length ? strings.diagIssues(issues.length) : strings.diagOk}
              </span>
            )}
          </div>
        </div>

        {issues.length > 0 && (
          <SettingsGroup
            title={strings.diagFix}
            note={iPhoneInBrowser(ua, inApp) && issues.includes('persist') ? strings.diagIphoneNote : undefined}
          >
            {issues.map(issueRow)}
          </SettingsGroup>
        )}

        <SettingsGroup title={strings.diagData}>
          <Row label={strings.diagDocs} value={strings.diagDocsValue(stats.docs, stats.folders)} />
          {found?.usage !== undefined && (
            <Row
              label={strings.diagUsed}
              sub={found.quota ? strings.diagOfQuota(sizeText(found.quota, lang)) : undefined}
              value={sizeText(found.usage, lang)}
            />
          )}
          {found?.persisted && <Row dot="ok" label={strings.diagPersist} value={strings.diagPersistOn} />}
          <Row label={strings.diagLastBackup} value={lastBackup ? day(lastBackup) : strings.diagNever} />
        </SettingsGroup>

        <SettingsGroup title={strings.diagOcr}>
          <Row
            dot={ocrReady ? 'ok' : undefined}
            label={strings.diagOcrOffline}
            value={
              found?.ocrMissing === undefined
                ? strings.diagUnknown
                : ocrReady
                  ? strings.diagOcrReady(found.ocrFiles ?? 0)
                  : strings.diagOcrMissing(found.ocrMissing.length)
            }
          />
          <Row label={strings.diagSimd} value={yesNo(found?.simd)} />
          <Row label={strings.diagOcrLangs} value={strings.diagLangNames[lang]} />
        </SettingsGroup>

        <SettingsGroup title={strings.diagDevice}>
          <Row label={strings.diagSystem} value={parseUA(ua, found?.hints)} />
          <Row
            label={strings.diagScreen}
            value={strings.diagScreenValue(
              screen.width,
              screen.height,
              (window.devicePixelRatio || 1).toLocaleString(lang, { maximumFractionDigits: 2 }),
            )}
          />
          <Row
            label={strings.diagPower}
            // only where the browser tells both (Chrome): Safari gives no memory and a made-up core count
            sub={
              nav.hardwareConcurrency && nav.deviceMemory
                ? strings.diagPowerDetail(String(nav.hardwareConcurrency), strings.diagMemoryAtLeast(nav.deviceMemory))
                : undefined
            }
            value={isWeakDevice() ? strings.diagPowerLow : strings.diagPowerFull}
          />
          {heap && <Row label={strings.diagMemoryNow} value={`${Math.round(heap.usedJSHeapSize / 1e6)} MB`} />}
        </SettingsGroup>

        <SettingsGroup title={strings.diagLast} note={m.pages ? undefined : strings.diagNothingYet}>
          {m.pages > 0 && (
            <>
              <Row label={strings.diagPages} value={String(m.pages)} />
              <Row
                label={strings.diagPerPage}
                value={strings.diagSeconds((m.msPerPage / 1000).toLocaleString(lang, { maximumFractionDigits: 1 }))}
              />
              <Row label={strings.diagTurnedStraight} value={`${m.turned} · ${m.straightened}`} />
              <Row label={strings.diagToCheck} value={String(m.flagged)} />
              <Row
                dot={m.errors ? 'warn' : 'ok'}
                label={strings.diagErrors}
                sub={m.lastError}
                value={m.errors ? String(m.errors) : strings.diagNone}
              />
            </>
          )}
        </SettingsGroup>

        <SettingsGroup title={strings.settings}>
          <Row label={strings.afterOpening} sub={switches.join(' · ') || strings.diagNone} />
          <Row label={strings.theme} sub={`${themeName} · ${paletteName} · ${sizeName}`} />
        </SettingsGroup>

        <details className="diag-full">
          <summary>{strings.diagFullReport}</summary>
          <pre ref={pre} className="diag-report" data-testid="diag-report">
            {report}
          </pre>
        </details>
      </div>
      <div className="diag-actions">
        {canShare && (
          <button type="button" className="btn" onClick={() => void navigator.share({ text: report }).catch(() => {})}>
            {strings.share}
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => void copy()}>
          {copied ? strings.copied : strings.diagCopy}
        </button>
      </div>
    </main>
  );
}

function FixButton({ onClick, children }: { onClick(): void; children: ReactNode }) {
  return (
    <button type="button" className="diag-fix" onClick={onClick}>
      {children}
    </button>
  );
}
