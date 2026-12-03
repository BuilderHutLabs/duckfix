import { useEffect, useState } from 'react';
import { loadSignatures, removeSignature } from '../signature/storage';
import { useBackdropClose } from './backdrop';
import { SignatureSheet } from './SignatureSheet';
import { strings } from './strings';

const ownStamps = () => loadSignatures().filter((s) => s.kind === 'stamp');

/** "Moje pieczątki" (⋯ menu): the user's own stamps kept on this phone; add one or remove one. */
export function OwnStampsSheet({ onClose }: { onClose(): void }) {
  const [own, setOwn] = useState(ownStamps);
  const [adding, setAdding] = useState(false);
  const backdrop = useBackdropClose(onClose);
  useEffect(() => {
    if (adding) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [adding, onClose]);

  if (adding) {
    return (
      <SignatureSheet
        kind="stamp"
        onClose={() => setAdding(false)}
        onSaved={() => {
          setAdding(false);
          setOwn(ownStamps());
        }}
      />
    );
  }
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet stamp-sheet" role="dialog" aria-modal="true" aria-label={strings.myStamps}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.myStamps}</h2>
        {own.length === 0 ? (
          <p className="sheet-sub">{strings.myStampsEmpty}</p>
        ) : (
          <div className="stamp-own-row">
            {own.map((s) => (
              <div key={s.id} className="stamp-own-tile">
                <span className="stamp-pick">
                  <img src={s.src} alt={strings.stampOwnLabel} />
                </span>
                <button
                  type="button"
                  className="sig-remove"
                  aria-label={strings.signatureRemove}
                  title={strings.signatureRemove}
                  onClick={() => {
                    if (!window.confirm(strings.stampOwnRemoveConfirm)) return;
                    removeSignature(s.id);
                    setOwn(ownStamps());
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="settings-hint">{strings.signatureLocal}</p>
        <button type="button" className="btn stamp-own-add" onClick={() => setAdding(true)}>
          {strings.stampOwnAdd}
        </button>
      </div>
    </div>
  );
}
