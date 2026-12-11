import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { storageKey } from '../config';
import { F, TITLE, layoutTemplate } from '../edit/templateLayout';
import { TEXT_DOC } from '../edit/textLayout';
import type { Mark } from '../model/document';
import {
  TEMPLATES,
  fieldText,
  isSkipped,
  segText,
  skipKey,
  type MyKey,
  type Seg,
  type Template,
  type TplField,
  type Values,
} from '../edit/templates';
import { LINE_HEIGHT, textFont } from '../edit/text';
import { useBackdropClose } from './backdrop';
import { useAppStore } from './store';
import { strings } from './strings';

/** The person's own data, remembered between templates (only on the phone). */
const MY_KEY = storageKey('duckfix-my-data');
type MyData = Partial<Record<MyKey, string>>;
export function loadMyData(): MyData {
  try {
    return JSON.parse(localStorage.getItem(MY_KEY) ?? '{}') as MyData;
  } catch {
    return {};
  }
}
/** Changes some of the person's own data ("Szybko wstaw": the name for initials). */
export function setMyData(patch: MyData) {
  try {
    localStorage.setItem(MY_KEY, JSON.stringify({ ...loadMyData(), ...patch }));
  } catch {
    // private mode: not remembered
  }
}
/**
 * Remembers what was typed in the person's own fields for the next template. A skipped field ("Pomiń") is left
 * as it was: what was typed there stays in this letter only. A field emptied on purpose forgets its value.
 */
export function saveMyData(t: Template, v: Values) {
  const mine = loadMyData();
  for (const f of t.fields) {
    if (!f.remember || isSkipped(f.key, v)) continue;
    const val = v[f.key]?.trim();
    if (val) mine[f.remember] = val;
    else delete mine[f.remember];
  }
  try {
    localStorage.setItem(MY_KEY, JSON.stringify(mine));
  } catch {
    // private mode: not remembered
  }
}

let ctx: CanvasRenderingContext2D | null | undefined;
/** Width of a line in serif at `px` (real measuring where there is a canvas, a rough guess otherwise). */
function measure(line: string, px: number): number {
  if (ctx === undefined) ctx = typeof document === 'undefined' ? null : (document.createElement('canvas').getContext('2d') ?? null);
  if (!ctx) return line.length * 0.5 * px;
  ctx.font = textFont({ font: 'serif' }, px);
  return ctx.measureText(line).width;
}

const Icon = ({ d }: { d: string }) => (
  <svg
    width="21"
    height="21"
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
const Chevron = ({ up }: { up: boolean }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
  </svg>
);
const plain = (s: string) =>
  s
    .toLocaleLowerCase('pl')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ł/g, 'l'); // "ł" has no accent to strip: "silownia" finds "siłownia"

/**
 * "Z szablonu": the list of templates, then the chosen one as a form with the page above it,
 * changing as the fields are filled. "Utwórz PDF" makes it a document (editable in "Edytuj").
 */
export function TemplateSheet({ onClose, onBack }: { onClose(): void; onBack(): void }) {
  const backdrop = useBackdropClose(onClose);
  const [chosen, setChosen] = useState<Template | null>(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const q = plain(query.trim());
  const shown = q ? TEMPLATES.filter((t) => plain(`${t.name} ${t.hint}`).includes(q)) : TEMPLATES;
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet tpl-sheet" role="dialog" aria-modal="true" aria-label={chosen ? chosen.name : strings.templatesTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="tpl-head sheet-title">
          <button type="button" className="tpl-back" onClick={chosen ? () => setChosen(null) : onBack}>
            ‹ {chosen ? strings.templatesTitle : strings.back}
          </button>
          <h2>{chosen ? chosen.name : strings.templatesTitle}</h2>
        </div>
        {chosen ? (
          <TemplateForm key={chosen.id} t={chosen} onDone={onClose} />
        ) : (
          <>
            <input
              className="tpl-search"
              type="search"
              aria-label={strings.templateSearch}
              placeholder={strings.templateSearch}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="tpl-list">
              {shown.map((t) => (
                <button key={t.id} type="button" className="tpl-row" onClick={() => setChosen(t)}>
                  <span className="tpl-icon">
                    <Icon d={t.icon} />
                  </span>
                  <span className="tpl-text">
                    <strong>{t.name}</strong>
                    <span>{t.hint}</span>
                  </span>
                  <span className="tpl-chev" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))}
              {!shown.length && <p className="settings-hint">{strings.templateNone}</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function TemplateForm({ t, onDone }: { t: Template; onDone(): void }) {
  const s = useAppStore();
  const [v, setV] = useState<Values>(() => {
    const mine = loadMyData();
    return Object.fromEntries(t.fields.map((f) => [f.key, (f.remember && mine[f.remember]) || f.initial?.() || '']));
  });
  const [focus, setFocus] = useState<string | null>(null);
  const set = (key: string, val: string) => setV((o) => ({ ...o, [key]: val }));
  const create = () => {
    saveMyData(t, v);
    const pages = layoutTemplate(t, v, measure);
    onDone();
    void s.createDoc(t.name, pages);
  };
  return (
    <>
      <div className="tpl-scroll">
        <TemplatePreview t={t} v={v} focus={focus} />
        {t.fields.map((f) => (
          <Field
            key={f.key}
            f={f}
            value={v[f.key] ?? ''}
            skipped={isSkipped(f.key, v)}
            onSkip={(on) => set(skipKey(f.key), on ? '1' : '')}
            onChange={(val) => set(f.key, val)}
            onFocus={() => setFocus(f.key)}
            onBlur={() => setFocus((k) => (k === f.key ? null : k))}
          />
        ))}
      </div>
      <div className="sheet-actions tpl-actions">
        <button type="button" className="btn btn-primary" onClick={create}>
          {strings.textDocCreate}
        </button>
      </div>
    </>
  );
}

/** One field: the label (with "nieobowiązkowe"), the box, and for some a list of ready answers under the arrow. */
function Field({
  f,
  value,
  skipped,
  onSkip,
  onChange,
  onFocus,
  onBlur,
}: {
  f: TplField;
  value: string;
  /** An optional field left off the page ("Pomiń"): no dots, and its words go too. */
  skipped: boolean;
  onSkip(on: boolean): void;
  onChange(v: string): void;
  onFocus(): void;
  onBlur(): void;
}) {
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = `tpl-${f.key}`;
  const q = plain(value.trim());
  // while typing: the ready answers that fit; from the arrow: all of them
  const list = f.suggestions
    ? open
      ? f.suggestions
      : typing && q
        ? f.suggestions.filter((x) => plain(x).includes(q) && plain(x) !== q)
        : []
    : [];
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [open]);
  const pick = (x: string) => {
    onChange(x);
    setOpen(false);
    setTyping(false);
  };
  /** Escape with the ready answers shown closes only them (not the whole form), and the field keeps the focus. */
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Escape' || list.length === 0) return;
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    setOpen(false);
    setTyping(false);
    document.getElementById(id)?.focus();
  };
  const common = {
    id,
    value,
    placeholder: f.placeholder,
    onFocus,
    onBlur: () => {
      onBlur();
      window.setTimeout(() => setTyping(false), 150);
    },
  };
  return (
    <div className="tpl-field" ref={box} onKeyDown={onKeyDown}>
      <div className="tpl-label-row">
        <label htmlFor={id}>
          {f.label}
          {f.optional && <span> · {strings.templateOptional}</span>}
        </label>
        {f.optional && !skipped && (
          <button type="button" className="tpl-skip" aria-label={`${strings.templateSkip}: ${f.label}`} onClick={() => onSkip(true)}>
            {strings.templateSkip}
          </button>
        )}
      </div>
      {skipped ? (
        <button type="button" className="tpl-skipped" aria-label={`${strings.templateUnskip}: ${f.label}`} onClick={() => onSkip(false)}>
          <span>{strings.templateSkipped}</span>
          <strong>{strings.templateUnskip}</strong>
        </button>
      ) : (
        <>
          <div className={f.suggestions ? 'tpl-input with-list' : 'tpl-input'}>
            {f.multiline ? (
              <textarea {...common} rows={3} onChange={(e) => onChange(e.target.value)} />
            ) : (
              <input
                {...common}
                type="text"
                autoComplete="off"
                onChange={(e) => {
                  onChange(e.target.value);
                  setTyping(true);
                }}
              />
            )}
            {f.suggestions && (
              <button
                type="button"
                className="tpl-list-btn"
                aria-label={strings.templateSuggest}
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
              >
                <Chevron up={open} />
              </button>
            )}
          </div>
          {list.length > 0 && (
            // its own scrolling: it never drags the sheet, and reaching its end does not move the form
            <div className="tpl-suggest no-sheet-drag" role="listbox" aria-label={strings.templateSuggest}>
              {list.map((x) => (
                <button
                  key={x}
                  type="button"
                  role="option"
                  aria-selected={x === value}
                  className={x === value ? 'on' : undefined}
                  // pressed before the field loses focus, so the choice is not lost
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => pick(x)}
                >
                  {x}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * The letter as it will come out. One page: the small page with the field being filled in glowing on it.
 * Longer: every page exactly as the PDF lays it out (the same breaks, the signatures where they land).
 */
function TemplatePreview({ t, v, focus }: { t: Template; v: Values; focus: string | null }) {
  const pages = useMemo(() => layoutTemplate(t, v, measure), [t, v]);
  if (pages.length <= 1)
    return (
      <div className="tpl-preview">
        <TemplatePage t={t} v={v} focus={focus} />
      </div>
    );
  return (
    <div className="tpl-preview tpl-pages no-sheet-drag">
      {pages.map((marks, i) => (
        <figure key={i} className="tpl-laid">
          <LaidPage marks={marks} />
          <figcaption>{strings.templatePageOf(i + 1, pages.length)}</figcaption>
        </figure>
      ))}
    </div>
  );
}

/** One laid-out page drawn from its text marks (as in the PDF), in page units. */
function LaidPage({ marks }: { marks: Mark[] }) {
  const { pageW, pageH } = TEXT_DOC;
  return (
    <svg className="tpl-page laid" viewBox={`0 0 ${pageW} ${pageH}`} aria-hidden="true">
      {marks.map((m) => {
        if (m.kind !== 'text') return null;
        const size = F * (m.bold ? TITLE : 1) * pageH;
        const align = m.align ?? 'left';
        const x = (align === 'center' ? m.x + m.w / 2 : align === 'right' ? m.x + m.w : m.x) * pageW;
        return (
          <text
            key={m.id}
            fontSize={size}
            fontWeight={m.bold ? 700 : 400}
            textAnchor={align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'}
          >
            {m.text.split('\n').map((line, k) => (
              <tspan key={k} x={x} y={m.y * pageH + size * (0.95 + (LINE_HEIGHT - 1) / 2) + k * size * LINE_HEIGHT}>
                {line}
              </tspan>
            ))}
          </text>
        );
      })}
    </svg>
  );
}

/** The page as it will come out, small; the field being filled in glows on it. */
function TemplatePage({ t, v, focus }: { t: Template; v: Values; focus: string | null }) {
  const p = useMemo(() => t.parts(v), [t, v]);
  const segs = (row: Seg[]): ReactNode[] =>
    row.map((sg, i) =>
      typeof sg === 'string' ? (
        <Fragment key={i}>{sg}</Fragment>
      ) : 'opt' in sg ? (
        // the words of a skipped field leave with it
        isSkipped(sg.opt, v) ? null : (
          <Fragment key={i}>{segs(sg.segs)}</Fragment>
        )
      ) : (
        <mark key={i} className={sg.key === focus ? 'on' : undefined}>
          {fieldText(sg.key, v)}
        </mark>
      ),
    );
  const shown = (rows: Seg[][] = []) => rows.filter((row) => segText(row, v).trim());
  return (
    <div className="tpl-page" aria-hidden="true">
      <div className="tpl-page-top">
        <div className="tpl-page-from">
          {shown(p.from).map((row, i) => (
            <div key={i}>{segs(row)}</div>
          ))}
        </div>
        <div className="tpl-page-where">{segs(p.where)}</div>
      </div>
      {shown(p.to).length > 0 && (
        <div className="tpl-page-to">
          {shown(p.to).map((row, i) => (
            <div key={i}>{segs(row)}</div>
          ))}
        </div>
      )}
      <div className="tpl-page-title">{p.title}</div>
      {shown(p.paragraphs).map((row, i) => (
        <p key={i}>{segs(row)}</p>
      ))}
      <div className={p.sign.length > 1 ? 'tpl-page-sign two' : 'tpl-page-sign'}>
        {p.sign.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
    </div>
  );
}
