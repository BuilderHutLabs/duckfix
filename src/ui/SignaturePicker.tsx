import { useEffect, useState } from 'react';
import { useBackdropClose } from './backdrop';
import type { SignatureKind, StoredSignature } from '../signature/storage';
import { strings } from './strings';

/**
 * "Twoje podpisy": the signatures and initials saved on this phone. A tap puts one on the page;
 * initials can go on every page at once; new ones are added here, old ones removed.
 */
export function SignaturePicker({
  items,
  onPick,
  onAllPages,
  onNew,
  onRemove,
  onClose,
  withDate,
  dateLine,
  city,
  onWithDate,
  onCity,
}: {
  items: StoredSignature[];
  /** Puts it on the page; missing in "Moje podpisy" from the ⋯ menu (there they are only kept). */
  onPick?(s: StoredSignature): void;
  /** Missing when the document has one page. */
  onAllPages?(s: StoredSignature): void;
  onNew(kind: SignatureKind): void;
  onRemove(id: string): void;
  onClose(): void;
  /** "Dodaj miejscowość i datę": a chosen signature comes with this line (e.g. "Wrocław, dnia 10.12.2026"). */
  withDate: boolean;
  dateLine: string;
  city: string;
  onWithDate(on: boolean): void;
  onCity(city: string): void;
}) {
  const [editingCity, setEditingCity] = useState(false);
  const backdrop = useBackdropClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const label = (s: StoredSignature) => {
    const same = items.filter((x) => x.kind === s.kind);
    const base = s.kind === 'initials' ? strings.initialsLabel : strings.signatureLabel;
    return same.length > 1 ? `${base} ${same.indexOf(s) + 1}` : base;
  };
  const initials = items.find((s) => s.kind === 'initials');

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={strings.signaturesTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.signaturesTitle}</h2>
        <div className="sig-grid">
          {items.map((s) => (
            <div key={s.id} className="sig-tile">
              {onPick ? (
                <button type="button" className="sig-pick" aria-label={label(s)} onClick={() => onPick(s)}>
                  <img src={s.src} alt="" />
                  <span aria-hidden="true">{label(s)}</span>
                </button>
              ) : (
                <div className="sig-pick" role="img" aria-label={label(s)}>
                  <img src={s.src} alt="" />
                  <span aria-hidden="true">{label(s)}</span>
                </div>
              )}
              <button
                type="button"
                className="sig-remove"
                aria-label={strings.signatureRemove}
                title={strings.signatureRemove}
                onClick={() => window.confirm(strings.signatureRemoveConfirm) && onRemove(s.id)}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        <div className="sig-date">
          <label className="sig-date-row">
            <span className="sig-date-icon" aria-hidden="true">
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
                <path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 10h.01" />
              </svg>
            </span>
            <span className="sig-date-text">
              <b>{strings.signDateRow}</b>
              <small>{dateLine}</small>
            </span>
            <input
              type="checkbox"
              className="ios-switch"
              aria-label={strings.signDateRow}
              checked={withDate}
              onChange={(e) => onWithDate(e.target.checked)}
            />
          </label>
          {editingCity ? (
            <form
              className="sig-date-city"
              onSubmit={(e) => {
                e.preventDefault();
                setEditingCity(false);
              }}
            >
              <input
                autoFocus
                aria-label={strings.signDateCity}
                placeholder={strings.signDateCityPlaceholder}
                value={city}
                onChange={(e) => onCity(e.target.value)}
                onBlur={() => setEditingCity(false)}
              />
            </form>
          ) : (
            <button type="button" className="sig-date-change" onClick={() => setEditingCity(true)}>
              {city ? strings.signDateChange : strings.signDateAddCity}
            </button>
          )}
        </div>
        {initials && onAllPages && (
          <button type="button" className="btn sig-all" onClick={() => onAllPages(initials)}>
            {strings.initialsAllPages}
          </button>
        )}
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={() => onNew('signature')}>
            {strings.signatureNew}
          </button>
          <button type="button" className="btn" onClick={() => onNew('initials')}>
            {strings.initialsNew}
          </button>
        </div>
        <p className="sheet-option-hint sig-local">{strings.signatureLocal}</p>
      </div>
    </div>
  );
}
