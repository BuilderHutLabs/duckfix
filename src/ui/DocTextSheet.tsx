import { useEffect, useMemo, useState } from 'react';
import { useBackdropClose } from './backdrop';
import { useAppStore } from './store';
import { strings } from './strings';

/** The pages' texts as one: each under "— Strona N —" when `marks`; pages without text are left out. */
export function joinPageTexts(texts: string[], marks: boolean, mark: (n: number) => string): string {
  return texts
    .map((t, i) => ({ t: t.trim(), n: i + 1 }))
    .filter((p) => p.t)
    .map((p) => (marks ? `${mark(p.n)}\n${p.t}` : p.t))
    .join('\n\n');
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

const Icon = ({ d }: { d: string }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);
const SHARE = 'M12 3v12M8 7l4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6';
const SAVE = 'M12 3v12M7 10l5 5 5-5M5 21h14';
const COPY = 'M8 8h12v12H8zM16 8V4H4v12h4';
const CHECK = 'M5 12.5l4.5 4.5L19 7.5';

/**
 * "Tekst całego dokumentu": every page read in turn (its own text, or recognized on the phone),
 * then the whole text to copy, save as .txt or share.
 */
export function DocTextSheet({ onClose }: { onClose(): void }) {
  const s = useAppStore();
  const backdrop = useBackdropClose(onClose);
  const [texts, setTexts] = useState<string[] | null>(null);
  const [at, setAt] = useState({ done: 0, total: s.doc.pages.length });
  const [failed, setFailed] = useState(false);
  const [marks, setMarks] = useState(true);
  const [edited, setEdited] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    s.docText((done, total) => setAt({ done, total }), ctrl.signal).then(
      (t) => setTexts(t),
      () => !ctrl.signal.aborted && setFailed(true),
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const joined = useMemo(() => (texts ? joinPageTexts(texts, marks, strings.docTextPageMark) : ''), [texts, marks]);
  const text = edited ?? joined;
  const withText = texts?.filter((t) => t.trim()).length ?? 0;
  const ready = texts !== null && !failed;

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet doc-text-sheet" role="dialog" aria-modal="true" aria-label={strings.docTextTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.docTextTitle}</h2>
        {failed ? (
          <p className="sheet-sub">{strings.genericError}</p>
        ) : !ready ? (
          <div className="doc-text-progress" role="status">
            <p className="doc-text-step">{strings.docTextReading(Math.min(at.done + 1, at.total), at.total)}</p>
            <div className="doc-text-bar" aria-hidden="true">
              <span style={{ width: `${(at.total ? at.done / at.total : 0) * 100}%` }} />
            </div>
            <p className="sheet-sub">{strings.docTextReadingHint}</p>
          </div>
        ) : withText === 0 ? (
          <p className="sheet-sub">{strings.docTextNone}</p>
        ) : (
          <>
            <p className="sheet-sub">{strings.docTextSummary(withText, words(joined.replace(/^\[[^\]\n]*\]$/gm, '')))}</p>
            <label className="switch-row doc-text-marks">
              <input
                type="checkbox"
                checked={marks}
                onChange={(e) => {
                  setMarks(e.target.checked);
                  setEdited(null);
                  setCopied(false);
                }}
              />
              <span>{strings.docTextMarks}</span>
            </label>
            <textarea
              className="text-box doc-text-box"
              aria-label={strings.docTextTitle}
              value={text}
              onChange={(e) => {
                setEdited(e.target.value);
                setCopied(false);
              }}
            />
          </>
        )}
        <div className="sheet-actions doc-text-actions">
          {ready && withText > 0 ? (
            <>
              {s.canShareFiles && (
                <button
                  type="button"
                  className="btn"
                  aria-label={strings.docTextShare}
                  title={strings.docTextShare}
                  onClick={() => void s.saveText(text, true)}
                >
                  <Icon d={SHARE} />
                </button>
              )}
              <button type="button" className="btn" onClick={() => void s.saveText(text).then(onClose)}>
                <Icon d={SAVE} />
                {strings.docTextSave}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  void s.copyText(text).then(
                    () => setCopied(true),
                    () => setFailed(true),
                  )
                }
              >
                <Icon d={copied ? CHECK : COPY} />
                {copied ? strings.copied : strings.copy}
              </button>
            </>
          ) : (
            <button type="button" className="btn" onClick={onClose}>
              {ready || failed ? strings.close : strings.cancel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
