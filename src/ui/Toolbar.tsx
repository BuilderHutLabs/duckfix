import { ThemePicker } from './ThemePicker';
import { useEffect, useRef, useState } from 'react';
import { isFlagged, useAppStore } from './store';
import { strings } from './strings';
import { openTour } from './DuckTour';
import { IconClose, IconFilter, IconGear, IconRedo, IconUndo } from './icons';
import { MoreMenu } from './MoreMenu';

export function Toolbar() {
  const s = useAppStore();
  const flagged = s.doc.pages.filter(isFlagged).length;

  if (s.selecting) {
    const shown = s.filterFlagged ? flagged : s.doc.pages.length;
    const all = shown > 0 && s.selection.size >= shown;
    return (
      <header className="toolbar">
        <button
          type="button"
          className="btn btn-icon"
          aria-label={strings.selectExit}
          title={strings.selectExit}
          onClick={s.toggleSelecting}
        >
          <IconClose />
        </button>
        <span className="toolbar-title-2">
          <strong>{strings.selectedCount(s.selection.size)}</strong>
          <span>{strings.selectOf(shown)}</span>
        </span>
        <span className="toolbar-spacer" />
        {s.tool !== 'delete' && (
          <button type="button" className="capsule select-all" onClick={() => s.selectAll()}>
            {all ? strings.selectNone : strings.selectAll}
          </button>
        )}
      </header>
    );
  }

  // "Obróć": a tap turns a page; Cofnij stays at hand
  if (s.rotating) {
    return (
      <header className="toolbar">
        <button
          type="button"
          className="btn btn-icon"
          aria-label={strings.rotateExit}
          title={strings.rotateExit}
          onClick={() => s.endRotating()}
        >
          <IconClose />
        </button>
        <span className="toolbar-title-2">
          <strong>{s.filterFlagged ? strings.rotateCheckHint(flagged) : strings.rotateMode}</strong>
          <span>{strings.rotateHint}</span>
        </span>
        <span className="toolbar-spacer" />
        <button
          type="button"
          className="btn btn-icon"
          aria-label={strings.undo}
          title={strings.undo}
          disabled={!s.canUndo}
          onClick={s.undo}
        >
          <IconUndo />
        </button>
      </header>
    );
  }

  const capsuleClass = flagged > 0 ? 'capsule flag' : 'capsule';
  return (
    <header className="toolbar">
      <button type="button" className="btn btn-icon" aria-label={strings.close} title={strings.close} onClick={() => s.goHome()}>
        <IconClose />
      </button>
      {flagged > 0 ? (
        // the flagged pages alone, in Obróć: a tap fixes one
        <button
          type="button"
          className={capsuleClass}
          aria-label={`${strings.toCheck(flagged)}. ${strings.showOnlyFlagged}`}
          title={strings.showOnlyFlagged}
          onClick={() => s.startRotating(true)}
        >
          <IconFilter />
          <span className="capsule-text">{strings.toCheckShort(flagged)}</span>
        </button>
      ) : (
        <span className={capsuleClass}>
          <span className="capsule-text">{strings.toCheckShort(flagged)}</span>
        </span>
      )}
      <span className="toolbar-spacer" />
      <button type="button" className="btn btn-icon" aria-label={strings.undo} title={strings.undo} disabled={!s.canUndo} onClick={s.undo}>
        <IconUndo />
      </button>
      <button type="button" className="btn btn-icon" aria-label={strings.redo} title={strings.redo} disabled={!s.canRedo} onClick={s.redo}>
        <IconRedo />
      </button>
      <MoreMenu />
    </header>
  );
}

/** Home's ⚙ settings popover (the review screen has the deskew switch in its ⋯ menu). */
export function Settings() {
  const { deskew, setDeskew, autoRotate, setAutoRotate } = useAppStore();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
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

  return (
    <div className="settings" ref={root}>
      <button
        type="button"
        className="btn btn-icon"
        aria-label={strings.settings}
        title={strings.settings}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <IconGear />
      </button>
      {open && (
        <div className="settings-panel">
          <label className="switch-row">
            <input type="checkbox" checked={deskew} onChange={(e) => setDeskew(e.target.checked)} />
            <span>{strings.deskew}</span>
          </label>
          <label className="switch-row">
            <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} />
            <span>{strings.autoRotate}</span>
          </label>
          <p className="settings-hint">{strings.deskewHint}</p>
          <div className="menu-sep" />
          <ThemePicker />
          <div className="menu-sep" />
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              setOpen(false);
              openTour();
            }}
          >
            {strings.tourAgain}
          </button>
        </div>
      )}
    </div>
  );
}
