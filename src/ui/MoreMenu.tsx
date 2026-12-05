import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconMore } from './icons';
import { useAppStore } from './store';
import { useBackLayer } from './backStack';
import { strings } from './strings';
import { SettingsBody } from './SettingsBody';
import { SignatureSheet } from './SignatureSheet';
import { OwnStampsSheet } from './OwnStampsSheet';
import { ToolGrid } from './ToolGrid';
import type { Tool } from './store';
import { FILE_ACCEPT } from './Home';
import { isSinglePhoto } from './camera';

/** "Narzędzia dla tego dokumentu" ("Popraw skan" fixes a file as it opens: on the start screen only). */
const EDITOR_TOOLS: readonly Tool[] = ['compress', 'encrypt', 'merge', 'split', 'delete', 'reorder', 'convert', 'fixtext'];

const MenuIcon = ({ d }: { d: string }) => (
  <span className="menu-row-icon" aria-hidden="true">
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  </span>
);
const Chevron = () => (
  <svg
    className="menu-row-chev"
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M9 6l6 6-6 6" />
  </svg>
);
const STAMP = 'M9 3h6v5l-1 4h4a2 2 0 0 1 2 2v2H4v-2a2 2 0 0 1 2-2h4L9 8zM5 20h14';
const SIGN = 'M3 17c3-6 5 2 8-3s4-5 6 0 3 2 4 0M3 21h18';
const TEXT_LINES = 'M4 6h16M4 10h16M4 14h10M4 18h13';
/** How long the dots' wave lasts after a document opens (the CSS animation fits inside). */
const WAVE_MS = 2600;
const NUMBERS = 'M5 3h14v18H5zM9 17h6M11 13l1-1v5';
const GEAR =
  'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z';

/**
 * The ⋯ popover of the review top bar: the PDF tools and the user's things (signature, own stamps)
 * first (Zaznacz, Filtr and Obróć float above the save bar); the app settings (deskew, language, look, diagnostics) on a page of their own.
 */
export function MoreMenu() {
  const { doc, runTool, insertAt, setScanPhoto, busy, setMenuOpen, setFooterSheet, setDocText } = useAppStore();
  const attach = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  /** The first page (tools and the document's things) or the app settings. */
  const [page, setPage] = useState<'main' | 'settings'>('main');
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [stampsOpen, setStampsOpen] = useState(false);
  // a document just opened: a light wave runs over the dots, so the menu is noticed
  const [wave, setWave] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setWave(false), WAVE_MS);
    return () => clearTimeout(t);
  }, []);
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ top: 0, right: 12 });
  useBackLayer(open, () => setOpen(false)); // the phone's Back closes the menu
  useEffect(() => {
    setMenuOpen(open);
    return () => setMenuOpen(false);
  }, [open, setMenuOpen]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: Event) => {
      if (!root.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div className="more-menu" ref={root}>
      <button
        type="button"
        className={wave ? 'btn btn-icon more-wave' : 'btn btn-icon'}
        aria-label={strings.moreDoc}
        title={strings.moreDoc}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setPlace({
            top: r.bottom + 6,
            right: Math.max(12, window.innerWidth - r.right),
          });
          setPage('main');
          setOpen(!open);
        }}
      >
        <IconMore />
      </button>
      {/* on <body>, fixed under the button: inside the top bar it was clipped and covered by the progress bar */}
      {open &&
        createPortal(
          <div
            className="menu-panel menu-floating"
            ref={panel}
            style={{
              top: place.top,
              right: place.right,
              maxHeight: `calc(100dvh - ${place.top + 12}px)`,
            }}
          >
            {page === 'main' ? (
              <>
                <p className="menu-section">{strings.toolsForDoc}</p>
                <ToolGrid
                  tools={EDITOR_TOOLS}
                  names={{ merge: strings.toolAttach, convert: strings.toolToJpg }}
                  disabled={busy !== null}
                  onPick={(t) => {
                    setOpen(false);
                    // "Dołącz plik": more files at the end of this document
                    if (t === 'merge') attach.current?.click();
                    else runTool(t);
                  }}
                />
                <div className="menu-rows">
                  <button type="button" className="menu-row" disabled={busy !== null} onClick={choose(() => setFooterSheet(true))}>
                    <MenuIcon d={NUMBERS} />
                    <span>{strings.footerMenu}</span>
                    <Chevron />
                  </button>
                  <button type="button" className="menu-row" disabled={busy !== null} onClick={choose(() => setDocText(true))}>
                    <MenuIcon d={TEXT_LINES} />
                    <span>{strings.docTextMenu}</span>
                    <Chevron />
                  </button>
                  <button type="button" className="menu-row" onClick={choose(() => setSignatureOpen(true))}>
                    <MenuIcon d={SIGN} />
                    <span>{strings.mySignature}</span>
                    <Chevron />
                  </button>
                  <button type="button" className="menu-row" onClick={choose(() => setStampsOpen(true))}>
                    <MenuIcon d={STAMP} />
                    <span>{strings.myStamps}</span>
                    <Chevron />
                  </button>
                  <button type="button" className="menu-row" onClick={() => setPage('settings')}>
                    <MenuIcon d={GEAR} />
                    <span>{strings.settings}</span>
                    <Chevron />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="menu-head">
                  <button
                    type="button"
                    className="menu-back"
                    aria-label={strings.back}
                    title={strings.back}
                    onClick={() => setPage('main')}
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M15 18l-6-6 6-6" />
                    </svg>
                  </button>
                  <span>{strings.settings}</span>
                </div>
                <SettingsBody onDone={() => setOpen(false)} />
              </>
            )}
          </div>,
          document.body,
        )}
      <input
        ref={attach}
        className="visually-hidden more-attach"
        type="file"
        multiple
        accept={FILE_ACCEPT}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (isSinglePhoto(files)) setScanPhoto(files[0], doc.pages.length);
          else if (files.length) void insertAt(doc.pages.length, files);
        }}
      />
      {/* on <body>: the top bar's backdrop-filter would otherwise pin the fixed sheet to the bar */}
      {signatureOpen &&
        createPortal(<SignatureSheet onClose={() => setSignatureOpen(false)} onSaved={() => setSignatureOpen(false)} />, document.body)}
      {stampsOpen && createPortal(<OwnStampsSheet onClose={() => setStampsOpen(false)} />, document.body)}
    </div>
  );
}
