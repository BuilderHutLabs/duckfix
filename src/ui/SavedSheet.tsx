import { useEffect } from 'react';
import { useBackdropClose } from './backdrop';
import { useBackLayer } from './backStack';
import { useAppStore } from './store';
import type { NoticeCard } from './storeTypes';
import { strings } from './strings';
import { SaveThumb } from './SaveThumb';
import { SizeMeter } from './SizeMeter';

/** gov.pl: where a file is signed with podpis zaufany (a file cannot be handed over from here: it is picked there). */
export const TRUSTED_SIGN_URL = 'https://www.gov.pl/web/gov/podpisz-dokument-elektronicznie-wykorzystaj-podpis-zaufany';

/**
 * "Zapisano": after a plain save that went well, a short sheet instead of a note: the first page with a ✓,
 * how big the file is, how many pages, where it went, and what to do next (share or open it, save it differently).
 */
export function SavedSheet({ card }: { card: NoticeCard & { saved: NonNullable<NoticeCard['saved']> } }) {
  const s = useAppStore();
  const close = () => s.dismissNotice();
  const backdrop = useBackdropClose(close);
  useBackLayer(true, close);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const { saved, file } = card;
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet saved-sheet" role="dialog" aria-modal="true" aria-label={strings.savedTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="saved-top">
          <SaveThumb page={saved.page} big>
            <span className="saved-check">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </span>
          </SaveThumb>
          <h2 className="sheet-title">{strings.savedTitle}</h2>
          <p className="sheet-sub saved-name">{saved.name}</p>
          {saved.from && saved.to ? <SizeMeter from={saved.from} to={saved.to} /> : null}
          <div className="saved-chips">
            {!(saved.from && saved.to) && <span>{saved.size}</span>}
            <span>{strings.pagesN(saved.pages)}</span>
            <span>{strings.savedWhere}</span>
          </div>
        </div>
        <div className="saved-actions">
          {file && (
            <button type="button" className="btn btn-primary" onClick={() => void s.openSaved(file)}>
              {s.canShareFiles ? strings.noteShare : strings.noteOpen}
            </button>
          )}
          <div className="saved-row">
            <button
              type="button"
              className="btn"
              onClick={() => {
                close();
                s.openSaveSheet();
              }}
            >
              {strings.saveAgain}
            </button>
            <button type="button" className={file ? 'btn' : 'btn btn-primary'} onClick={close}>
              {strings.savedDone}
            </button>
          </div>
          {/\.pdf$/i.test(saved.name) && (
            <a className="saved-trusted" href={TRUSTED_SIGN_URL} target="_blank" rel="noopener noreferrer">
              <span className="saved-trusted-title">{strings.trustedSign} ↗</span>
              <span className="saved-trusted-hint">{strings.trustedSignHint}</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
