import { SettingsSheet } from './SettingsBody';
import { useState } from 'react';
import { isFlagged, useAppStore } from './store';
import { strings } from './strings';
import { IconCheck, IconClose, IconFilter, IconGear, IconRedo, IconUndo } from './icons';
import { MoreMenu } from './MoreMenu';
import { Ticker } from './Ticker';
import { GuardButton } from './GuardButton';

export function Toolbar() {
  const s = useAppStore();
  const flagged = s.doc.pages.filter(isFlagged).length;
  /** Some page was looked at after opening (turning, straightening, blank pages). */
  const checked = s.doc.pages.some((p) => p.analyzed);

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
        <GuardButton className="btn btn-icon" aria-label={strings.undo} title={strings.undo} can={s.canUndo} onRun={s.undo}>
          <IconUndo />
        </GuardButton>
      </header>
    );
  }

  const capsuleClass = flagged > 0 ? 'capsule flag' : 'capsule';
  return (
    <header className="toolbar">
      <button type="button" className="btn btn-icon" aria-label={strings.close} title={strings.close} onClick={() => s.goHome()}>
        <IconClose />
      </button>
      {
        flagged > 0 ? (
          // the flagged pages alone, in Obróć: a tap fixes one
          <button
            type="button"
            className={capsuleClass}
            aria-label={`${strings.toCheck(flagged)}. ${strings.showOnlyFlagged}`}
            title={strings.showOnlyFlagged}
            onClick={() => s.startRotating(true)}
          >
            <IconFilter />
            <Ticker className="capsule-text" text={strings.toCheckShort(flagged)} />
          </button>
        ) : checked ? (
          // looked at and nothing to check: said plainly (not "0 do sprawdzenia")
          <span className="capsule ok">
            <IconCheck size={16} />
            <Ticker className="capsule-text" text={strings.allChecked} />
          </span>
        ) : null /* not looked at (the three switches are off): nothing to say */
      }
      <span className="toolbar-spacer" />
      <GuardButton className="btn btn-icon" aria-label={strings.undo} title={strings.undo} can={s.canUndo} onRun={s.undo}>
        <IconUndo />
      </GuardButton>
      <GuardButton className="btn btn-icon" aria-label={strings.redo} title={strings.redo} can={s.canRedo} onRun={s.redo}>
        <IconRedo />
      </GuardButton>
      <MoreMenu />
    </header>
  );
}

/** Home's ⚙: the settings open as a sheet from below (the editor opens the same sheet from ⋯). */
export function Settings() {
  const [open, setOpen] = useState(false);
  return (
    <div className="settings">
      <button
        type="button"
        className="btn btn-icon"
        aria-label={strings.settings}
        title={strings.settings}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <IconGear />
      </button>
      {open && <SettingsSheet onClose={() => setOpen(false)} />}
    </div>
  );
}
