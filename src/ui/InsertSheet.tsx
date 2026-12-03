import { useEffect } from 'react';
import { useBackdropClose } from './backdrop';
import { IconFileAdd } from './icons';
import { strings } from './strings';

export const IconBlankPage = ({ size = 22 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinejoin="round"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M6 3h8l4 4v14H6zM14 3v4h4" />
  </svg>
);

/** "+" between pages: files from the phone, or a blank A4 page, before page `index + 1`. */
export function InsertSheet({ index, onFiles, onBlank, onClose }: { index: number; onFiles(): void; onBlank(): void; onClose(): void }) {
  const backdrop = useBackdropClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const title = strings.insertBefore(index + 1);
  const pick = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet insert-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{title}</h2>
        <div className="insert-options">
          <button type="button" className="insert-option" onClick={pick(onFiles)}>
            <span className="insert-option-icon">
              <IconFileAdd size={22} />
            </span>
            <span className="insert-option-text">
              <strong>{strings.insertFiles}</strong>
              <span>{strings.insertFilesHint}</span>
            </span>
          </button>
          <button type="button" className="insert-option" onClick={pick(onBlank)}>
            <span className="insert-option-icon">
              <IconBlankPage />
            </span>
            <span className="insert-option-text">
              <strong>{strings.blankPage}</strong>
              <span>{strings.blankPageHint}</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
