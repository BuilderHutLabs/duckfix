import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useBackdropClose } from './backdrop';
import { strings } from './strings';

/**
 * "Jak działa skaner danych": what "Zamaż dane osobowe" finds and where it looks, what it cannot find
 * (names, addresses, handwriting: those are covered by hand), and that the black is for good in the
 * saved file (the page is saved as a picture). Opened from the sheet ("Co znajduje skaner?").
 */
export function RedactHelp({ onClose }: { onClose(): void }) {
  const backdrop = useBackdropClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation(); // the sheet under it stays
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="sheet-backdrop signature-help-backdrop" {...backdrop}>
      <div className="sheet signature-help" role="dialog" aria-modal="true" aria-label={strings.redactHelpTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.redactHelpTitle}</h2>
        <p>{strings.redactHelpFinds}</p>
        <ul className="redact-help-list">
          {strings.redactHelpList.map((k) => (
            <li key={k}>{k}</li>
          ))}
        </ul>
        <p>{strings.redactHelpChecks}</p>
        <p>{strings.redactHelpMaybe}</p>
        <p>{strings.redactHelpMisses}</p>
        <p>{strings.redactHelpForGood}</p>
        <p className="signature-help-note">{strings.redactHelpCheck}</p>
        <div className="sheet-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {strings.close}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
