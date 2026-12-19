import { Splash, isStandaloneLaunch } from './Splash';
import { FooterSheet } from './FooterSheet';
import { DocTextSheet } from './DocTextSheet';
import { RedactSheet } from './RedactSheet';
import { chromeIntentUrl, detectInAppBrowser } from './inAppBrowser';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { canAnimate, lastTap, takeOrigin } from './motion';
import { useLanguage } from '../i18n';
import { AppStoreProvider, createAppStore, useAppStore, type AppStore } from './store';
import { Home } from './Home';
import { Toolbar } from './Toolbar';
import { QuickActions } from './QuickActions';
import { EditorTips } from './Tips';
import { SizeMeter } from './SizeMeter';
import { NoteCard } from './NoteCard';
import { DuckTour } from './DuckTour';
import { IconClose } from './icons';
import { ActionBar } from './ActionBar';
import { SidePanel } from './SidePanel';
import { DesktopHost } from './desktop';
import { useWide } from './wide';
import { SaveSheet } from './SaveSheet';
import { SavedSheet, TRUSTED_SIGN_URL } from './SavedSheet';
import { PasswordPrompt } from './PasswordPrompt';
import { FilterSheet } from './FilterSheet';
import { ScanCrop } from './ScanCrop';
import { CameraInput, openCamera } from './camera';
import { useIncomingFiles } from '../share/incoming';
import { Progress } from './Progress';
import { ReviewGrid } from './ReviewGrid';
import { MergeScreen } from './MergeScreen';
import { SplitScreen } from './SplitScreen';
import { Diagnostics, DIAG_HASH } from './Diagnostics';
import { UpdatePrompt } from './UpdatePrompt';
import { strings } from './strings';
import { useBackLayer } from './backStack';
import './app.css';

export function App({ store }: { store?: AppStore }) {
  const [s] = useState(() => store ?? createAppStore());

  // ask the browser not to evict IndexedDB (session + offline data) under storage pressure; best-effort
  useEffect(() => {
    try {
      void navigator.storage?.persist?.().catch(() => {});
    } catch {
      /* unsupported */
    }
  }, []);

  useIncomingFiles(s);
  const [splash, setSplash] = useState(isStandaloneLaunch);
  const [lang] = useLanguage();

  return (
    <AppStoreProvider store={s}>
      {/* a language change re-renders the whole tree with the new texts */}
      <Fragment key={lang}>
        <Shell />
        <CameraInput />
        <ScanHost />
        <ShortcutHost />
        <DesktopHost />
        <WarmUp />
        <UpdatePrompt />
      </Fragment>
      {splash && <Splash onDone={() => setSplash(false)} />}
    </AppStoreProvider>
  );
}

/**
 * Shortcuts on the app icon (manifest "shortcuts"): ?go=scan opens the camera, ?go=last the last
 * document. The address is tidied at once, so a refresh does not do it again.
 */
function ShortcutHost() {
  const { restorable, restore, phase } = useAppStore();
  const [go] = useState(() => new URLSearchParams(window.location.search).get('go'));
  const done = useRef(false);

  useEffect(() => {
    if (!go) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('go');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    if (go === 'scan' && !done.current) {
      done.current = true;
      openCamera();
    }
  }, [go]);

  // the stored document is found a moment after start
  useEffect(() => {
    if (go === 'last' && restorable && phase === 'home' && !done.current) {
      done.current = true;
      void restore();
    }
  }, [go, restorable, phase, restore]);
  return null;
}

/** A moment after the app opens, when the phone is free, the text recognition is started in the background. */
const WARM_UP_MS = 3000;
function WarmUp() {
  const { warmUp } = useAppStore();
  useEffect(() => {
    const t = setTimeout(() => {
      const idle = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
      if (idle) idle(warmUp, { timeout: 2000 });
      else warmUp();
    }, WARM_UP_MS);
    return () => clearTimeout(t);
  }, [warmUp]);
  return null;
}

function Shell() {
  const { phase, diagnostics, openDiagnostics, closeDiagnostics, flushSession, goHome, tool } = useAppStore();
  /** Room beside the pages: one panel there instead of the bars at the bottom. */
  const wide = useWide();
  // the phone's Back from a document: to the home screen (the document stays in "Moje dokumenty")
  useBackLayer(phase !== 'home' && !diagnostics, goHome);

  // from the start screen into a document: it grows out of the place that was tapped
  const wasHome = useRef(phase === 'home');
  useLayoutEffect(() => {
    const from = wasHome.current;
    wasHome.current = phase === 'home';
    if (!from || phase === 'home') return;
    const el = document.querySelector<HTMLElement>('.review');
    // opened from "Moje dokumenty": it grows out of its own small picture
    const pic = takeOrigin();
    if (pic && canAnimate(el)) return growFrom(el, pic.rect, pic.src);
    const at = lastTap();
    if (!canAnimate(el) || !at) return;
    el.style.transformOrigin = `${at.x}px ${at.y}px`;
    const a = el.animate(
      [
        { transform: 'scale(0.82)', opacity: 0, borderRadius: '28px' },
        { transform: 'none', opacity: 1, borderRadius: '0px' },
      ],
      { duration: 380, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
    );
    a.onfinish = () => (el.style.transformOrigin = '');
  }, [phase]);

  // URL hash #diag opens the diagnostics screen (on load and when the hash changes)
  useEffect(() => {
    const check = () => {
      if (window.location.hash === DIAG_HASH) openDiagnostics();
    };
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, [openDiagnostics]);

  // iOS may kill a hidden tab without warning: write the pending session save right away
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') flushSession();
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flushSession);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flushSession);
    };
  }, [flushSession]);

  if (diagnostics) {
    return (
      <Diagnostics
        onClose={() => {
          if (window.location.hash === DIAG_HASH) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
          closeDiagnostics();
        }}
      />
    );
  }

  return (
    <>
      {/* the welcome card (and "Pokaż pomocnika" from either settings) */}
      <DuckTour delayed={isStandaloneLaunch()} auto={phase === 'home'} />
      {phase === 'home' ? (
        <>
          <InAppBanner />
          <ErrorBanner />
          <Home />
          <PasswordPromptHost />
        </>
      ) : tool === 'merge' || tool === 'split' ? (
        <div className="review tool-screen">
          <ErrorBanner />
          {tool === 'merge' ? <MergeScreen /> : <SplitScreen />}
          <SaveSheetHost />
          <SavedSheetHost />
          <PasswordPromptHost />
        </div>
      ) : (
        <div className={wide ? 'review wide' : 'review'}>
          {/* one sticky block: the error banner shows below the toolbar, never over it */}
          <div className="review-top">
            <Toolbar />
            <Progress />
            <InAppBanner />
            {/* notes lie over the pages, under the toolbar: they never push the pages down */}
            <div className="review-notes">
              <ReviewError />
              <NoticeBanner />
              <AutoFixNote />
            </div>
          </div>
          <ReviewGrid />
          <ModeBackLayers />
          <EditorTips />
          {wide ? (
            <SidePanel />
          ) : (
            <>
              <QuickActions />
              <ActionBar />
            </>
          )}
          <SaveSheetHost />
          <SavedSheetHost />
          <FilterSheetHost />
          <DocSheetsHost />
          <PasswordPromptHost />
        </div>
      )}
    </>
  );
}

/** A document opened from its small picture: the editor grows out of it, the picture swells and fades into it. */
function growFrom(el: HTMLElement & { animate: Element['animate'] }, r: DOMRect, src: string | null) {
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const s = Math.max(0.12, r.width / window.innerWidth);
  el.style.transformOrigin = `${cx}px ${cy}px`;
  const a = el.animate(
    [
      { transform: `scale(${s})`, opacity: 0, borderRadius: '40px' },
      { transform: `scale(${s + (1 - s) * 0.35})`, opacity: 1, offset: 0.35 },
      { transform: 'none', opacity: 1, borderRadius: '0px' },
    ],
    { duration: 460, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
  );
  a.onfinish = () => (el.style.transformOrigin = '');
  if (!src) return;
  const pic = document.createElement('img');
  pic.src = src;
  pic.className = 'grow-pic';
  Object.assign(pic.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  document.body.appendChild(pic);
  const tx = window.innerWidth / 2 - cx;
  const ty = window.innerHeight * 0.4 - cy;
  const big = Math.min(window.innerWidth * 0.7, window.innerHeight * 0.6) / Math.max(r.width, r.height);
  const p = pic.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${tx * 0.6}px, ${ty * 0.6}px) scale(${1 + (big - 1) * 0.6})`, opacity: 1, offset: 0.45 },
      { transform: `translate(${tx}px, ${ty}px) scale(${big})`, opacity: 0 },
    ],
    { duration: 460, easing: 'cubic-bezier(0.3, 0.8, 0.3, 1)' },
  );
  p.onfinish = p.oncancel = () => pic.remove();
}

/** The phone's Back ends Zaznacz, Obróć and Kolejność stron before it leaves the document. */
function ModeBackLayers() {
  const { selecting, toggleSelecting, rotating, endRotating, tool, endTool } = useAppStore();
  useBackLayer(selecting, toggleSelecting);
  useBackLayer(rotating, endRotating);
  useBackLayer(tool === 'reorder', endTool);
  return null;
}

function ScanHost() {
  const { scanPhoto } = useAppStore();
  return scanPhoto ? <ScanCrop key={`${scanPhoto.name}-${scanPhoto.lastModified}-${scanPhoto.size}`} file={scanPhoto} /> : null;
}

function FilterSheetHost() {
  const { filterSheetIds } = useAppStore();
  return filterSheetIds ? <FilterSheet ids={filterSheetIds} /> : null;
}

function PasswordPromptHost() {
  const { passwordAsk } = useAppStore();
  // a new prompt (also after a wrong password) starts with an empty field
  return passwordAsk ? <PasswordPrompt key={`${passwordAsk.name}-${passwordAsk.wrong}`} /> : null;
}

/** "Numeracja i stopka" and "Tekst całego dokumentu" (from ⋯ or straight from the start screen). */
function DocSheetsHost() {
  const { footerSheetOpen, docTextOpen, setFooterSheet, setDocText, tool } = useAppStore();
  return (
    <>
      {tool === 'redact' && <RedactSheet />}
      {footerSheetOpen && <FooterSheet onClose={() => setFooterSheet(false)} />}
      {docTextOpen && <DocTextSheet onClose={() => setDocText(false)} />}
    </>
  );
}

function SaveSheetHost() {
  const { saveSheetOpen } = useAppStore();
  return saveSheetOpen ? <SaveSheet /> : null;
}

function SavedSheetHost() {
  const { notice, noticeCard } = useAppStore();
  const saved = notice && noticeCard?.notice === notice ? noticeCard.saved : undefined;
  return saved && noticeCard ? <SavedSheet card={{ ...noticeCard, saved }} /> : null;
}

function ErrorBanner() {
  const { error, dismissError } = useAppStore();
  if (!error) return null;
  return (
    <div className="error-banner" role="alert">
      <span>{error}</span>
      <NoteClose onClick={dismissError} />
    </div>
  );
}

/** How long a note stays before it goes by itself (ms); a warning longer, an error until closed. */
const NOTE_MS = 6000;
const WARN_MS = 10_000;
/** "Gotowe" with the podpis zaufany link: long enough to read it and tap it. */
const LINK_MS = 15_000;

function NoticeBanner() {
  const { notice, dismissNotice, sizeChange, noticeCard, openSaved, canShareFiles, undo } = useAppStore();
  if (!notice) return null;
  const size = sizeChange && sizeChange.notice === notice ? sizeChange : null;
  const card = noticeCard && noticeCard.notice === notice ? noticeCard : null;
  const file = card?.file;
  if (card?.saved) return null; // shown as the "Zapisano" sheet, over everything (SavedSheetHost)
  return (
    <NoteCard
      kind={card?.kind ?? 'info'}
      title={card?.title ?? notice}
      detail={card?.detail}
      autoMs={card?.trustedSign ? LINK_MS : card?.kind === 'warn' ? WARN_MS : NOTE_MS}
      action={
        file
          ? { label: canShareFiles ? strings.noteShare : strings.noteOpen, run: () => void openSaved(file) }
          : card?.undo
            ? {
                label: strings.undo,
                aria: `${strings.undo}: ${notice}`,
                run: () => {
                  undo();
                  dismissNotice();
                },
              }
            : undefined
      }
      onClose={dismissNotice}
    >
      {size && <SizeMeter from={size.from} to={size.to} />}
      {card?.trustedSign && (
        <a className="note-link" href={TRUSTED_SIGN_URL} target="_blank" rel="noopener noreferrer">
          {strings.trustedSign} ↗
        </a>
      )}
    </NoteCard>
  );
}

/** An error over the review screen: red edge, stays until closed. */
function ReviewError() {
  const { error, dismissError } = useAppStore();
  if (!error) return null;
  return <NoteCard kind="error" role="alert" title={error} onClose={dismissError} />;
}

/** Every message closes the same way: ✕ on the right. */
function NoteClose({ onClick }: { onClick(): void }) {
  return (
    <button type="button" className="btn btn-plain note-close" aria-label={strings.close} title={strings.close} onClick={onClick}>
      <IconClose size={18} />
    </button>
  );
}

/** How long the duck's "Gotowe. Obróciłam…" stays before it goes by itself (Cofnij in the toolbar still works). */
const AUTO_FIX_NOTE_MS = 10_000;

/** The duck says what opening did by itself; "Cofnij" puts the pages back. */
function AutoFixNote() {
  const { autoFixed, undoAutoFix, dismissAutoFixed } = useAppStore();
  if (!autoFixed) return null;
  return (
    <NoteCard
      kind="info"
      title={strings.autoFixed(autoFixed.turned, autoFixed.straightened)}
      autoMs={AUTO_FIX_NOTE_MS}
      action={{ label: strings.undo, aria: `${strings.undo} ${strings.autoFixedWhat}`, run: undoAutoFix }}
      onClose={dismissAutoFixed}
    />
  );
}

function InAppBanner() {
  const platform = detectInAppBrowser(typeof navigator === 'undefined' ? '' : (navigator.userAgent ?? ''));
  if (!platform) return null;
  return (
    <div className="inapp-banner" role="alert">
      <div className="inapp-text">
        <p>{strings.inAppWarning}</p>
        {platform === 'ios' && <p>{strings.openInSafariHint}</p>}
      </div>
      {platform === 'android' && (
        <a className="btn btn-primary" href={chromeIntentUrl(window.location.href)}>
          {strings.openInChrome}
        </a>
      )}
    </div>
  );
}
