import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { storageKey } from '../config';
import { isFlagged, useAppStore } from './store';
import type { PageFlag } from '../model/document';
import { strings } from './strings';
import { Scene, type SCENES } from './TourScene';

/** The duck's tips in place: each is shown once, at the thing it is about, never two at once. */
export type TipId = 'editor' | 'check' | 'preview' | 'sign' | 'folders' | 'zoom' | 'straighten' | 'fixtext';
const TIPS: readonly TipId[] = ['editor', 'check', 'preview', 'sign', 'folders', 'zoom', 'straighten', 'fixtext'];
const key = (id: TipId) => storageKey(`duckfix-tip-${id}`);

export function tipSeen(id: TipId): boolean {
  try {
    return localStorage.getItem(key(id)) === '1';
  } catch {
    return true; // no storage: do not nag on every start
  }
}

export function markTip(id: TipId): void {
  try {
    localStorage.setItem(key(id), '1');
  } catch {
    /* private mode */
  }
}

/** "Pokaż pomocnika": every tip once more. */
export function resetTips(): void {
  try {
    for (const id of TIPS) localStorage.removeItem(key(id));
  } catch {
    /* private mode */
  }
}

/**
 * A dark bubble with a small picture next to `anchor` (a CSS selector), with an arrow at it. It goes
 * away for good on "Jasne" or on any tap, which still does what it does.
 */
function CoachTip({ anchor, scene, text, onDone }: { anchor: string; scene?: (typeof SCENES)[number]; text: string; onDone(): void }) {
  const [place, setPlace] = useState<{ top?: number; bottom?: number; left: number; arrow: number; up: boolean } | null>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useLayoutEffect(() => {
    const measure = () => {
      const el = document.querySelector(anchor);
      const r = el?.getBoundingClientRect();
      const w = Math.min(300, window.innerWidth - 24);
      const cx = r ? r.left + r.width / 2 : window.innerWidth / 2;
      const left = Math.max(12, Math.min(window.innerWidth - w - 12, cx - w / 2));
      const arrow = Math.max(18, Math.min(w - 18, cx - left));
      const up = !r || r.top + r.height / 2 < window.innerHeight * 0.55; // the thing is high up: the tip below it
      setPlace(up ? { top: (r?.bottom ?? 80) + 12, left, arrow, up } : { bottom: window.innerHeight - r!.top + 12, left, arrow, up });
    };
    measure();
    // the thing may still be sliding in with its sheet: measure again once that is over
    const later = [setTimeout(measure, 350), setTimeout(measure, 700)];
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      later.forEach(clearTimeout);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [anchor]);

  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // any tap elsewhere puts it away (the tap that brought it up is over by now); a tap on the tip
    // itself is left to its click, or the tip would be gone before the finger lifts and the click
    // would land on whatever is under it (a page would open)
    const off = (e: PointerEvent) => {
      if (e.target instanceof Node && box.current?.contains(e.target)) return;
      done.current();
    };
    document.addEventListener('pointerdown', off, true);
    return () => document.removeEventListener('pointerdown', off, true);
  }, []);

  if (!place) return null;
  return createPortal(
    <div
      ref={box}
      className={place.up ? 'coach-tip up' : 'coach-tip down'}
      // a portal still passes events up the React tree: keep them from the page or preview it sits on
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        done.current();
      }}
      role="status"
      style={{ top: place.top, bottom: place.bottom, left: place.left }}
    >
      <span className="coach-arrow" style={{ left: place.arrow }} aria-hidden="true" />
      {scene && <Scene kind={scene} />}
      <p>{text}</p>
      <button type="button" className="coach-ok">
        {strings.tipOk}
      </button>
    </div>,
    document.body,
  );
}

function useTip(id: TipId) {
  const [seen, setSeen] = useState(() => tipSeen(id));
  return [
    seen,
    () => {
      markTip(id);
      setSeen(true);
    },
  ] as const;
}

/** The editor's tips: first how a tap and a hold work, then (once there are some) the pages to check. */
export function EditorTips() {
  const s = useAppStore();
  const [editorSeen, editorDone] = useTip('editor');
  const [checkSeen, checkDone] = useTip('check');
  const flaggedPages = s.doc.pages.filter(isFlagged);
  const flagged = flaggedPages.length;
  // why they are to be checked, in a fixed order
  const reasons = (Object.keys(strings.tipReasons) as PageFlag[])
    .filter((f) => flaggedPages.some((p) => p.flags.includes(f)))
    .map((f) => strings.tipReasons[f]);
  // nothing else on screen: no sheet, mode or menu, and the duck's note (with its Cofnij) is gone
  const calm =
    s.previewId === null &&
    !s.selecting &&
    !s.rotating &&
    s.tool === null &&
    !s.saveSheetOpen &&
    !s.filterSheetIds &&
    s.busy === null &&
    !s.menuOpen &&
    !s.autoFixed &&
    !s.notice;
  if (!calm || s.doc.pages.length === 0) return null;
  if (!editorSeen) {
    return <CoachTip anchor=".grid .thumb" scene="pages" text={strings.tipEditor} onDone={editorDone} />;
  }
  if (!checkSeen && flagged > 0) {
    return <CoachTip anchor=".toolbar .capsule.flag" scene="camera" text={strings.tipCheck(flagged, reasons)} onDone={checkDone} />;
  }
  return null;
}

/** The first page previews: what "Edytuj" does, then (next time) how to zoom. */
export function PreviewTip() {
  const [seen, done] = useTip('preview');
  const [zoomSeen, zoomDone] = useTip('zoom');
  if (!seen) return <CoachTip anchor=".preview-action.primary" scene="edit" text={strings.tipPreview} onDone={done} />;
  // there is no zoom button: the tip says how (under the page's title)
  if (!zoomSeen) return <CoachTip anchor=".preview-title" text={strings.tipZoom} onDone={zoomDone} />;
  return null;
}

/** The first "Prostuj": the scale, 0° and Auto. */
export function StraightenTip() {
  const [seen, done] = useTip('straighten');
  if (seen) return null;
  return <CoachTip anchor=".ruler" text={strings.tipStraighten} onDone={done} />;
}

/** The first words found for "Popraw tekst": tap one. */
export function FixTextTip() {
  const [seen, done] = useTip('fixtext');
  if (seen) return null;
  return <CoachTip anchor=".word-box" text={strings.tipFixText} onDone={done} />;
}

/** The first time in "Edytuj": what "Podpisz" keeps for next time. */
export function SignTip() {
  const [seen, done] = useTip('sign');
  if (seen) return null;
  return <CoachTip anchor={`.edit-tool[aria-label="${strings.sign}"]`} scene="sign" text={strings.tipSign} onDone={done} />;
}

/** A few documents and no folder yet in "Moje dokumenty": that folders keep them tidy. */
export function FoldersTip() {
  const [seen, done] = useTip('folders');
  if (seen) return null;
  return <CoachTip anchor=".folder-new" text={strings.tipFolders} onDone={done} />;
}
