import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useBackdropClose } from './backdrop';
import { TRUSTED_SIGN_URL } from './SavedSheet';
import { strings } from './strings';

/**
 * "Podpisy w DuckFix": what a drawn or photographed signature is (a picture, not an electronic
 * signature), where it is usually enough, and where podpis zaufany on gov.pl is needed. Information,
 * not legal advice. Opened from the drawing sheet ("Czy taki podpis jest ważny?") and from Ustawienia.
 */
export function SignatureHelp({ onClose }: { onClose(): void }) {
  const backdrop = useBackdropClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="sheet-backdrop signature-help-backdrop" {...backdrop}>
      <div className="sheet signature-help" role="dialog" aria-modal="true" aria-label={strings.signatureHelpTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.signatureHelpTitle}</h2>
        <p>{strings.signatureHelpImage}</p>
        <p>{strings.signatureHelpEnough}</p>
        <p>{strings.signatureHelpOfficial}</p>
        <a className="saved-trusted" href={TRUSTED_SIGN_URL} target="_blank" rel="noopener noreferrer">
          <span className="saved-trusted-title">{strings.trustedSign} ↗</span>
          <span className="saved-trusted-hint">gov.pl</span>
        </a>
        <p>{strings.signatureHelpNoEdit}</p>
        <p className="signature-help-note">{strings.signatureHelpNote}</p>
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
