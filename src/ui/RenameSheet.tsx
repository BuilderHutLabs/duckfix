import { useEffect, useState } from 'react';
import { useBackdropClose } from './backdrop';
import { strings } from './strings';
import { useKeyboardInset } from './viewport';

/** "Zmień nazwę": the document's name (".pdf" is added when it is saved). */
export function RenameSheet({ initial, onSave, onClose }: { initial: string; onSave(name: string): void; onClose(): void }) {
  const [name, setName] = useState(initial);
  const backdrop = useBackdropClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const keyboard = useKeyboardInset();
  const clean = name.trim();
  const save = () => clean && onSave(clean);
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div
        className="sheet rename-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={strings.renameTitle}
        style={{ marginBottom: keyboard }}
      >
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.renameTitle}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="rename-field">
            <input
              aria-label={strings.renameTitle}
              value={name}
              autoFocus
              maxLength={120}
              enterKeyHint="done"
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setName(e.target.value)}
            />
            <span className="rename-ext" aria-hidden="true">
              .pdf
            </span>
            {name && (
              <button
                type="button"
                className="rename-clear"
                aria-label={strings.renameClear}
                title={strings.renameClear}
                onClick={() => setName('')}
              >
                ✕
              </button>
            )}
          </div>
          <p className="sheet-sub rename-hint">{strings.renameHint}</p>
          <div className="sheet-actions">
            <button type="button" className="btn" onClick={onClose}>
              {strings.cancel}
            </button>
            <button type="submit" className="btn btn-primary" disabled={!clean}>
              {strings.renameSave}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
