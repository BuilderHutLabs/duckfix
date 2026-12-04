import { useEffect, useRef } from 'react';
import { useBackdropClose } from './backdrop';
import { hasLiveCamera, openCamera } from './camera';
import { IconCamera } from './icons';
import { useAppStore } from './store';
import { strings } from './strings';

const IconPhotos = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5" />
    <circle cx="15.5" cy="9" r="1.5" />
  </svg>
);

/**
 * "Kopia dowodu": both sides of an ID card on one A4 page. The camera in its "Dowód" mode (front, then
 * back), or two photos from the gallery; either way each side is straightened on the crop screen.
 */
export function IdCopySheet({ onClose }: { onClose(): void }) {
  const { setScanPhotos } = useAppStore();
  const backdrop = useBackdropClose(onClose);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet insert-sheet" role="dialog" aria-modal="true" aria-label={strings.idCopyTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.idCopyTitle}</h2>
        <p className="sheet-sub">{strings.idCopyHint}</p>
        <div className="insert-options">
          {hasLiveCamera() && (
            <button
              type="button"
              className="insert-option"
              onClick={() => {
                onClose();
                openCamera('card');
              }}
            >
              <span className="insert-option-icon">
                <IconCamera size={22} />
              </span>
              <span className="insert-option-text">
                <strong>{strings.idCopyCamera}</strong>
                <span>{strings.idCopyCameraHint}</span>
              </span>
            </button>
          )}
          <button type="button" className="insert-option" onClick={() => input.current?.click()}>
            <span className="insert-option-icon">
              <IconPhotos />
            </span>
            <span className="insert-option-text">
              <strong>{strings.idCopyGallery}</strong>
              <span>{strings.idCopyGalleryHint}</span>
            </span>
          </button>
        </div>
        <input
          ref={input}
          className="visually-hidden id-copy-input"
          type="file"
          accept="image/*"
          multiple
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const sides = Array.from(e.target.files ?? [])
              .filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name))
              .slice(0, 2);
            e.target.value = '';
            if (!sides.length) return;
            onClose();
            setScanPhotos(sides, null, sides); // both are card sides: one A4 page after the crop screen
          }}
        />
      </div>
    </div>
  );
}
