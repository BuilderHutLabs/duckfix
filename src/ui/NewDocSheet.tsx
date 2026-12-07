import { useEffect, useMemo, useState } from 'react';
import { layoutText } from '../edit/textLayout';
import { textFont } from '../edit/text';
import { useBackdropClose } from './backdrop';
import { IconBlankPage } from './InsertSheet';
import { useAppStore } from './store';
import { strings } from './strings';
import { TemplateSheet } from './TemplateSheet';
import { currentLanguage } from '../i18n';

const IconText = () => (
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
    <path d="M4 5h16M12 5v14M8 19h8" />
  </svg>
);

const IconTemplate = () => (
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
    <path d="M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h3" />
  </svg>
);

const useEscape = (onClose: () => void) =>
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

let ctx: CanvasRenderingContext2D | null | undefined;
/** Width of a line in px at a font size (real measuring where there is a canvas, a rough guess otherwise). */
function measure(line: string, px: number): number {
  if (ctx === undefined) ctx = typeof document === 'undefined' ? null : (document.createElement('canvas').getContext('2d') ?? null);
  if (!ctx) return line.length * 0.55 * px;
  ctx.font = textFont({}, px);
  return ctx.measureText(line).width;
}

/** "Nowy dokument" on the start screen: a blank page to write on, or a PDF made from typed text. */
export function NewDocSheet({ onClose }: { onClose(): void }) {
  const s = useAppStore();
  const backdrop = useBackdropClose(onClose);
  const [fromText, setFromText] = useState(false);
  const [fromTemplate, setFromTemplate] = useState(false);
  useEscape(onClose);
  if (fromText) return <TextDocSheet onClose={onClose} />;
  if (fromTemplate) return <TemplateSheet onClose={onClose} onBack={() => setFromTemplate(false)} />;
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet insert-sheet" role="dialog" aria-modal="true" aria-label={strings.newDocTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.newDocTitle}</h2>
        <div className="insert-options">
          <button
            type="button"
            className="insert-option"
            onClick={() => {
              onClose();
              void s.createDoc(strings.newDocName);
            }}
          >
            <span className="insert-option-icon">
              <IconBlankPage />
            </span>
            <span className="insert-option-text">
              <strong>{strings.blankPage}</strong>
              <span>{strings.newBlankHint}</span>
            </span>
          </button>
          <button type="button" className="insert-option" onClick={() => setFromText(true)}>
            <span className="insert-option-icon">
              <IconText />
            </span>
            <span className="insert-option-text">
              <strong>{strings.newFromText}</strong>
              <span>{strings.newFromTextHint}</span>
            </span>
          </button>
          {/* the templates are Polish documents: offered in Polish */}
          {currentLanguage() === 'pl' && (
            <button type="button" className="insert-option" onClick={() => setFromTemplate(true)}>
              <span className="insert-option-icon">
                <IconTemplate />
              </span>
              <span className="insert-option-text">
                <strong>{strings.newFromTemplate}</strong>
                <span>{strings.newFromTemplateHint}</span>
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** "PDF z tekstu": a title and the text, set on A4 pages (editable afterwards in "Edytuj"). */
function TextDocSheet({ onClose }: { onClose(): void }) {
  const s = useAppStore();
  const backdrop = useBackdropClose(onClose);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [size, setSize] = useState<1 | 2 | 3>(2);
  useEscape(onClose);
  const pages = useMemo(() => layoutText({ title, text, size, measure }), [title, text, size]);
  const create = () => {
    onClose();
    void s.createDoc(title.trim() || strings.newDocName, pages);
  };
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet text-doc-sheet" role="dialog" aria-modal="true" aria-label={strings.textDocTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.textDocTitle}</h2>
        <input
          className="footer-input"
          aria-label={strings.textDocName}
          placeholder={strings.textDocName}
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          className="text-box text-doc-body"
          aria-label={strings.textDocBody}
          placeholder={strings.textDocPlaceholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="text-doc-row">
          <div className="segmented" role="group" aria-label={strings.footerSize}>
            {([1, 2, 3] as const).map((z) => (
              <button key={z} type="button" aria-pressed={size === z} onClick={() => setSize(z)}>
                {strings.footerSizes[z]}
              </button>
            ))}
          </div>
          <span className="text-doc-pages" aria-live="polite">
            {pages.length ? strings.textDocPages(pages.length) : ''}
          </span>
        </div>
        <p className="settings-hint">{strings.textDocHint}</p>
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={onClose}>
            {strings.cancel}
          </button>
          <button type="button" className="btn btn-primary" disabled={!pages.length} onClick={create}>
            {strings.textDocCreate}
          </button>
        </div>
      </div>
    </div>
  );
}
