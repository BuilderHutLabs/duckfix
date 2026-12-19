import { useEffect, useRef, useState } from 'react';
import { isSinglePhoto } from './camera';
import { removeWithMotion } from './gridMotion';
import { useAppStore } from './store';
import { strings } from './strings';

/*
 * What a computer is expected to do (a tablet with a keyboard too): keyboard shortcuts, files dropped
 * on the window, names of the picture buttons under the mouse.
 */

/** Typing: the keys belong to the field. */
export function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el?.tagName && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

export type Shortcut = 'undo' | 'redo' | 'save' | 'delete';

/** The shortcut a key means, if any. AltGr (Ctrl+Alt) writes Polish letters, so with Alt it is never one. */
export function shortcutOf(e: KeyboardEvent): Shortcut | null {
  if (e.altKey) return null;
  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') return e.shiftKey ? 'redo' : 'undo';
    if (key === 'y') return 'redo';
    return key === 's' && !e.shiftKey ? 'save' : null;
  }
  return key === 'delete' || key === 'backspace' ? 'delete' : null;
}

/** Something stands over the screen (a sheet, the camera, the page preview): it has the keys and takes no files. */
const covered = () => document.querySelector('.sheet-backdrop, [aria-modal="true"]') !== null;

/** The shortcuts over the pages view; the page preview has its own (PagePreview). */
function useShortcuts() {
  const s = useAppStore();
  const run = useRef<(e: KeyboardEvent) => void>(() => {});
  run.current = (e) => {
    const what = shortcutOf(e);
    if (e.defaultPrevented) return;
    // the browser would save the app's page: never what is meant
    if (what === 'save') e.preventDefault();
    if (s.phase === 'home' || covered() || s.menuOpen) return;
    if (what === 'save') {
      if (s.tool === null && s.phase !== 'analyzing') s.openSaveSheet();
      return;
    }
    if (isTyping(e.target)) return;
    if (e.key === 'Escape') {
      if (s.selecting) s.toggleSelecting();
      else if (s.rotating) s.endRotating();
      return;
    }
    if (what === 'undo' || what === 'redo') {
      // while pages are being chosen, or on the Połącz / Podziel screen, there is no Cofnij to press either
      if (s.selecting || s.tool === 'merge' || s.tool === 'split') return;
      e.preventDefault();
      if (what === 'undo' && s.canUndo) s.undo();
      if (what === 'redo' && s.canRedo) s.redo();
    } else if (what === 'delete' && s.selecting && s.selection.size > 0) {
      e.preventDefault();
      removeWithMotion(s.selection, () => s.remove(s.selection));
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => run.current(e);
    // on the window: what listens on the document (the preview, a menu) has had the key first
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** With no dragover for this long the files have left the window (the browser does not always say so). */
const DRAG_GONE_MS = 250;

/** Files dragged over the window: a sheet of "drop them here"; dropped, they open or join the pages. */
function DropZone() {
  const s = useAppStore();
  const [over, setOver] = useState(false);
  const can = () => {
    if (s.busy !== null || covered()) return false;
    return s.phase === 'home' || (!s.selecting && !s.rotating && (s.tool === null || s.tool === 'merge'));
  };
  const live = useRef({ can, s });
  live.current = { can, s };
  useEffect(() => {
    let own = false; // a picture of the app itself, dragged
    let gone = 0;
    const end = () => {
      window.clearTimeout(gone);
      setOver(false);
    };
    const hasFiles = (e: DragEvent) => !own && Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const onStart = () => (own = true);
    const onEnd = () => (own = false);
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); // else the browser leaves the app and opens the file itself
      const ok = live.current.can();
      if (e.dataTransfer) e.dataTransfer.dropEffect = ok ? 'copy' : 'none';
      setOver(ok);
      window.clearTimeout(gone);
      gone = window.setTimeout(end, DRAG_GONE_MS);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      end();
      const files = Array.from(e.dataTransfer?.files ?? []);
      const { can: may, s: app } = live.current;
      if (files.length === 0 || !may()) return;
      const at = app.phase === 'home' ? null : app.doc.pages.length;
      if (isSinglePhoto(files))
        app.setScanPhoto(files[0], at); // as when it is picked: the crop screen first
      else if (at === null) void app.open(files);
      else void app.insertAt(at, files);
    };
    document.addEventListener('dragstart', onStart);
    document.addEventListener('dragend', onEnd);
    document.addEventListener('dragover', onOver);
    document.addEventListener('drop', onDrop);
    return () => {
      window.clearTimeout(gone);
      document.removeEventListener('dragstart', onStart);
      document.removeEventListener('dragend', onEnd);
      document.removeEventListener('dragover', onOver);
      document.removeEventListener('drop', onDrop);
    };
  }, []);
  if (!over) return null;
  return (
    <div className="drop-zone">
      <p>{s.phase === 'home' ? strings.dropOpen : strings.dropAdd}</p>
    </div>
  );
}

const MAC = typeof navigator !== 'undefined' && /Mac|iPad/.test(navigator.platform ?? '');

/** The keys of a button, by its name. */
function keysOf(name: string): string | null {
  const key = name === strings.undo ? 'Z' : name === strings.redo ? 'Y' : name === strings.save ? 'S' : null;
  return key && (MAC ? `⌘${key}` : `Ctrl+${key}`);
}

/** Under a mouse a button with only a picture says its name; the ones with a shortcut say the keys too. */
function useTooltips() {
  useEffect(() => {
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const b = (e.target as Element | null)?.closest?.<HTMLElement>('button, [role="button"], a[aria-label]');
      if (!b) return;
      const seen = b.textContent?.trim() ?? '';
      const name = b.getAttribute('aria-label') ?? seen;
      const keys = keysOf(name);
      if (keys) b.title = `${name} (${keys})`;
      // one given here before may be out of date (the name changed); one given by the button itself stays
      else if (name && !seen && (!b.title || b.dataset.tip)) {
        b.title = name;
        b.dataset.tip = '1';
      }
    };
    document.addEventListener('pointerover', onOver);
    return () => document.removeEventListener('pointerover', onOver);
  }, []);
}

export function DesktopHost() {
  useShortcuts();
  useTooltips();
  return <DropZone />;
}
