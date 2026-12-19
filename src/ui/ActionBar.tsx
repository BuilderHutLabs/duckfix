import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { isFlagged, useAppStore } from './store';
import { strings } from './strings';
import { flyPagesInto, removeWithMotion } from './gridMotion';
import { GuardButton } from './GuardButton';
import { buzz } from './motion';
import { IconDuplicate, IconFileOut, IconLook, IconRotate, IconRotateLeft, IconShare, IconTrash } from './icons';

/** Bottom bar of the review screen: save (or share) normally, rotate / remove while selecting. */
export function ActionBar() {
  const s = useAppStore();
  const saved = useSavedFlash(s.savedAt);
  useSaveFlight(s.busy === 'exporting');

  // "Kolejność stron": the pages are moved by hand; one button ends it
  if (s.tool === 'reorder') {
    return (
      <footer key="reorder" className="action-bar">
        <button type="button" className="btn btn-primary" onClick={() => s.endTool()}>
          {strings.selectDone}
        </button>
      </footer>
    );
  }

  // "Usuń strony": only deleting here, never every page
  if (s.selecting && s.tool === 'delete') {
    const n = s.selection.size;
    const all = n > 0 && n >= s.doc.pages.length;
    return (
      <footer key="delete" className="action-bar action-bar-select action-bar-delete">
        {all && <p className="action-bar-note">{strings.deleteKeepOne}</p>}
        <button type="button" className="btn" onClick={() => s.endTool()}>
          {strings.cancel}
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={n === 0 || all}
          onClick={() => removeWithMotion(s.selection, () => s.remove(s.selection))}
        >
          {n ? strings.deleteCount(n) : strings.toolDelete}
        </button>
      </footer>
    );
  }

  // "Obróć": the picked pages turn together, or every page shown at once
  if (s.rotating) {
    const n = s.selection.size;
    const shown = s.filterFlagged ? s.doc.pages.filter(isFlagged) : s.doc.pages;
    return (
      <footer key="rotate" className="action-bar action-bar-rotate">
        {s.selecting ? (
          <>
            <button type="button" className="btn rotate-btn" disabled={n === 0} onClick={() => s.rotate(s.selection, -90)}>
              <IconRotateLeft size={18} />
              {strings.rotateLeft}
            </button>
            <button type="button" className="btn rotate-btn" disabled={n === 0} onClick={() => s.rotate(s.selection, 90)}>
              <IconRotate size={18} />
              {strings.rotateRight}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn rotate-btn"
            disabled={shown.length === 0}
            onClick={() =>
              s.rotate(
                shown.map((p) => p.id),
                90,
              )
            }
          >
            <IconRotate size={18} />
            {strings.rotateAll}
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => s.endRotating()}>
          {strings.selectDone}
        </button>
      </footer>
    );
  }

  if (s.selecting) {
    const n = s.selection.size;
    const tool = (label: string, icon: JSX.Element, run: () => void, danger = false) => (
      <button type="button" className={danger ? 'select-tool danger' : 'select-tool'} disabled={n === 0} onClick={run}>
        {icon}
        <span>{label}</span>
      </button>
    );
    return (
      <footer key="select" className="action-bar action-bar-select">
        <div className="select-tools">
          {tool(strings.rotate, <IconRotate />, () => s.rotate(s.selection, 90))}
          {tool(strings.pageLook, <IconLook />, () => s.openFilterSheet(s.selection))}
          {tool(strings.duplicate, <IconDuplicate />, () => s.duplicate(s.selection))}
          {tool(strings.selectToPdf, <IconFileOut />, () => s.openSaveSheet(s.selection))}
          {tool(strings.remove, <IconTrash />, () => removeWithMotion(s.selection, () => s.remove(s.selection)), true)}
        </div>
        <button type="button" className="btn select-done" onClick={() => s.toggleSelecting()}>
          {strings.selectDone}
        </button>
      </footer>
    );
  }

  // each mode has its own bar (keys): a pressed Gotowe is not turned into "Zapisz PDF" springing back like a tap
  return (
    <footer key="save" className="action-bar">
      {s.exportReady ? (
        // separate tap: the share sheet needs a fresh user activation after a long export
        <button type="button" className={saved ? 'btn btn-primary saved-flash' : 'btn btn-primary'} onClick={() => void s.shareExport()}>
          {saved && <CheckDraw />}
          {s.exportSend ? strings.sendNow : strings.shareExport}
        </button>
      ) : s.busy === 'exporting' ? (
        <>
          <button
            type="button"
            className={s.exportProgress ? 'btn btn-primary progressing' : 'btn btn-primary progressing waiting'}
            style={
              s.exportProgress
                ? ({ '--progress': `${Math.round((s.exportProgress.done / Math.max(1, s.exportProgress.total)) * 100)}%` } as CSSProperties)
                : undefined
            }
            disabled
          >
            {!s.exportProgress
              ? strings.saving
              : s.exportProgress.shrink
                ? strings.shrinkProgress(s.exportProgress.done, s.exportProgress.total)
                : s.exportProgress.ocr
                  ? strings.ocrProgress(s.exportProgress.done, s.exportProgress.total)
                  : strings.savingProgress(s.exportProgress.done, s.exportProgress.total)}
          </button>
          <button type="button" className="btn" onClick={() => s.cancelExport()}>
            {strings.cancel}
          </button>
        </>
      ) : (
        <>
          {s.canShareFiles && (
            // the last settings, then one tap opens the share menu ("Wyślij plik")
            <button
              type="button"
              className="btn share-quick"
              aria-label={strings.shareQuick}
              title={strings.shareQuick}
              disabled={s.busy !== null || s.phase === 'analyzing' || s.doc.pages.length === 0}
              onClick={() => void s.export(s.exportOptions, { send: true })}
            >
              <IconShare />
              <span className="side-only">{strings.shareQuick}</span>
            </button>
          )}
          <GuardButton
            can={s.busy === null && s.phase !== 'analyzing' && s.doc.pages.length > 0}
            className={saved ? 'btn btn-primary saved-flash' : 'btn btn-primary'}
            // the tick says "Zapisano" for a moment; the button stays "Zapisz PDF"
            aria-label={saved ? strings.save : undefined}
            onRun={() => s.openSaveSheet()}
          >
            {saved ? (
              <>
                <CheckDraw />
                {strings.savedShort}
              </>
            ) : (
              strings.save
            )}
          </GuardButton>
        </>
      )}
    </footer>
  );
}

/** Saving starts: the pages fly into the save button (it is drawn by then: after the render). */
function useSaveFlight(exporting: boolean) {
  const was = useRef(exporting);
  useEffect(() => {
    const from = was.current;
    was.current = exporting;
    if (exporting && !from) flyPagesInto(document.querySelector('.action-bar .btn-primary'));
  }, [exporting]);
}

/** How long the button says it is done (ms). */
const SAVED_MS = 1800;

/**
 * True for a moment after the file is ready (to share) or saved / shared: the main button shows a
 * tick drawn with a pulse, so the end of saving is felt.
 */
function useSavedFlash(savedAt: number): boolean {
  const [on, setOn] = useState(false);
  const seen = useRef(savedAt);
  useEffect(() => {
    if (savedAt === seen.current) return;
    seen.current = savedAt;
    setOn(true);
    buzz([12, 50, 18]); // done: a double tap felt in the hand
    const t = window.setTimeout(() => setOn(false), SAVED_MS);
    return () => window.clearTimeout(t);
  }, [savedAt]);
  return on;
}

/** A tick drawn in one stroke. */
function CheckDraw() {
  return (
    <svg
      className="check-draw"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
