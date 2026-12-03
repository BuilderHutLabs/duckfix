import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { currentLanguage, formatSize } from '../i18n';
import type { DocMeta } from '../storage/library';
import { useBackdropClose } from './backdrop';
import { useAppStore } from './store';
import { strings } from './strings';
import { storageKey } from '../config';
import { IconCompress } from './icons';

const DAY = 24 * 60 * 60 * 1000;

/** "dziś, 17:40", "wczoraj", "20 lis" (with the year when it is another one). */
export function docWhen(ts: number, now = Date.now()): string {
  const lang = currentLanguage();
  const d = new Date(ts);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (ts >= start.getTime()) return `${strings.docToday}, ${d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}`;
  if (ts >= start.getTime() - DAY) return strings.docYesterday;
  const sameYear = d.getFullYear() === start.getFullYear();
  return d.toLocaleDateString(lang, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

type Day = 'today' | 'yesterday' | 'earlier';
/** Which date group a document falls in. */
export function docDay(ts: number, now = Date.now()): Day {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return ts >= start.getTime() ? 'today' : ts >= start.getTime() - DAY ? 'yesterday' : 'earlier';
}

/** Inside a date group the day is said by the group: today and yesterday show the hour only. */
function docTime(ts: number, day: Day | null): string {
  if (day === 'today' || day === 'yesterday')
    return new Date(ts).toLocaleTimeString(currentLanguage(), { hour: '2-digit', minute: '2-digit' });
  return docWhen(ts);
}

/** Lower case, without accents ("Żabka" is found by "zabka"). */
const plain = (s: string) => s.toLocaleLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');

type Sort = 'new' | 'name' | 'size';
const SORT_KEY = storageKey('duckfix-docs-sort');
/** The sort and whether a second tap turned it round (oldest first, Z–A, smallest first). */
type SortState = { by: Sort; rev: boolean };
function loadSort(): SortState {
  try {
    const [by, rev] = (localStorage.getItem(SORT_KEY) ?? '').split(':');
    return { by: by === 'name' || by === 'size' ? by : 'new', rev: rev === 'rev' };
  } catch {
    return { by: 'new', rev: false };
  }
}
function saveSort(s: SortState): void {
  try {
    localStorage.setItem(SORT_KEY, s.rev ? `${s.by}:rev` : s.by);
  } catch {
    /* private mode */
  }
}

type View = 'list' | 'grid';
const VIEW_KEY = storageKey('duckfix-docs-view');
function loadView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'grid' ? 'grid' : 'list';
  } catch {
    return 'list';
  }
}
function saveView(v: View): void {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* private mode */
  }
}

const IconPage = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M9 11h6M9 15h6" />
  </svg>
);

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
const OPEN = 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5';
const SHARE = 'M12 3v12M8 7l4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6';
const SAVE = 'M12 3v12M7 10l5 5 5-5M5 21h14';
const EDIT = 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z';
const COPY = 'M8 8h12v12H8zM16 8V4H4v12h4';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';

const Dots = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
  </svg>
);

const ViewIcon = ({ grid }: { grid: boolean }) => (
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
    {grid ? (
      <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />
    ) : (
      <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
    )}
  </svg>
);

function Thumb({ m }: { m: DocMeta }) {
  return (
    <span className="doc-thumb">
      {m.thumb ? <img src={m.thumb} alt="" /> : <IconPage />}
      {m.pages > 1 && <span className="doc-pages">{m.pages}</span>}
    </span>
  );
}

/** ⋯ of a document: a sheet with its quick actions and the rest. */
function DocActions({ m, onClose }: { m: DocMeta; onClose(): void }) {
  const s = useAppStore();
  const backdrop = useBackdropClose(onClose);
  const run = (fn: () => unknown) => () => {
    onClose();
    void fn();
  };
  const rename = () => {
    const name = window.prompt(strings.docRenamePrompt, m.name);
    if (name && name.trim() && name.trim() !== m.name) void s.renameStored(m.id, name);
  };
  const remove = () => {
    if (window.confirm(strings.docRemoveConfirm(m.name))) void s.removeStored(m.id);
  };
  return (
    <div className="sheet-backdrop doc-actions-backdrop" {...backdrop}>
      <div className="sheet doc-actions" role="menu" aria-label={m.name}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="doc-actions-head">
          <Thumb m={m} />
          <span className="doc-text">
            <strong>{m.name}</strong>
            <span>
              {strings.docPages(m.pages)} · {formatSize(m.size || 0)} · {docWhen(m.updatedAt)}
            </span>
          </span>
        </div>
        <div className="doc-quick">
          <button type="button" role="menuitem" onClick={run(() => s.openStored(m.id))}>
            <Icon d={OPEN} />
            {strings.docOpen}
          </button>
          {s.canShareFiles && (
            <button type="button" role="menuitem" onClick={run(() => s.shareStored(m.id))}>
              <Icon d={SHARE} />
              {strings.docShare}
            </button>
          )}
          <button type="button" role="menuitem" onClick={run(() => s.saveStored(m.id))}>
            <Icon d={SAVE} />
            {strings.save}
          </button>
          <button type="button" role="menuitem" onClick={run(() => s.compressStored(m.id))}>
            <IconCompress size={21} />
            {strings.toolCompress}
          </button>
        </div>
        <div className="doc-more-list">
          <button type="button" role="menuitem" onClick={run(rename)}>
            <Icon d={EDIT} />
            {strings.docRename}
          </button>
          <button type="button" role="menuitem" onClick={run(() => s.duplicateStored(m.id))}>
            <Icon d={COPY} />
            {strings.docDuplicate}
          </button>
          <button type="button" role="menuitem" className="danger" onClick={run(remove)}>
            <Icon d={TRASH} />
            {strings.docRemove}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * "Moje dokumenty": every document kept on this phone. Search by name, sort (newest, name, size),
 * newest grouped by day. A tap opens one where it was left; ⋯ shows its actions.
 */
export function DocsSheet() {
  const { library, closeDocs, openStored } = useAppStore();
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sortState, setSortState] = useState<SortState>(loadSort);
  const sort = sortState.by;
  const [view, setView] = useState<View>(loadView);
  const backdrop = useBackdropClose(closeDocs);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (actionsFor) setActionsFor(null);
      else closeDocs();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actionsFor, closeDocs]);

  const size = library.reduce((n, m) => n + (m.size || 0), 0);
  const shown = useMemo(() => {
    const q = plain(query.trim());
    const found = q ? library.filter((m) => plain(m.name).includes(q)) : library;
    const lang = currentLanguage();
    const dir = sortState.rev ? -1 : 1;
    return [...found].sort(
      (a, b) =>
        dir *
        (sort === 'name'
          ? a.name.localeCompare(b.name, lang)
          : sort === 'size'
            ? (b.size || 0) - (a.size || 0)
            : b.updatedAt - a.updatedAt),
    );
  }, [library, query, sort, sortState.rev]);
  const chosen = library.find((m) => m.id === actionsFor) ?? null;
  const now = Date.now();
  const groupLabel = { today: strings.docGroupToday, yesterday: strings.docGroupYesterday, earlier: strings.docGroupEarlier };

  const rows: ReactNode[] = [];
  let lastDay: Day | null = null;
  for (const m of shown) {
    const day = sort === 'new' ? docDay(m.updatedAt, now) : null;
    if (day && day !== lastDay) {
      rows.push(
        <li key={`g-${day}`} className="docs-group" role="presentation">
          {groupLabel[day]}
        </li>,
      );
      lastDay = day;
    }
    const more = (
      <button
        type="button"
        className="doc-more"
        aria-label={strings.docMore(m.name)}
        title={strings.docMore(m.name)}
        aria-haspopup="menu"
        aria-expanded={actionsFor === m.id}
        onClick={() => setActionsFor(m.id)}
      >
        <Dots />
      </button>
    );
    rows.push(
      view === 'grid' ? (
        <li key={m.id} className="doc-card">
          <button
            type="button"
            className="doc-card-open"
            aria-label={m.name}
            aria-describedby={`doc-meta-${m.id}`}
            onClick={() => void openStored(m.id)}
          >
            <span className="doc-card-thumb">
              {m.thumb ? <img src={m.thumb} alt="" /> : <IconPage />}
              {m.pages > 1 && <span className="doc-card-pages">{strings.docPagesShort(m.pages)}</span>}
            </span>
            <span className="doc-card-name">{m.name}</span>
            <span className="doc-card-meta" id={`doc-meta-${m.id}`}>
              {docWhen(m.updatedAt, now)} · {formatSize(m.size || 0)}
            </span>
          </button>
          {more}
        </li>
      ) : (
        <li key={m.id} className="doc-row">
          <button type="button" className="doc-open" onClick={() => void openStored(m.id)}>
            <Thumb m={m} />
            <span className="doc-text">
              <strong>{m.name}</strong>
              <span>
                {strings.docPages(m.pages)} · {formatSize(m.size || 0)} · {docTime(m.updatedAt, day)}
              </span>
            </span>
          </button>
          {more}
        </li>
      ),
    );
  }

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet docs-sheet" role="dialog" aria-modal="true" aria-label={strings.docsTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="docs-head">
          <div className="docs-head-text">
            <h2 className="docs-title">{strings.docsTitle}</h2>
            {library.length > 0 && <p className="docs-summary">{strings.docsSummary(library.length, formatSize(size))}</p>}
          </div>
          {library.length > 0 && (
            <div className="segmented docs-view" role="group" aria-label={strings.docsView}>
              {(
                [
                  ['list', strings.docsViewList],
                  ['grid', strings.docsViewGrid],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-pressed={view === v}
                  onClick={() => {
                    setView(v);
                    saveView(v);
                  }}
                >
                  <ViewIcon grid={v === 'grid'} />
                </button>
              ))}
            </div>
          )}
        </div>
        {library.length ? (
          <>
            <label className="docs-search">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                type="search"
                aria-label={strings.docsSearch}
                placeholder={strings.docsSearch}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
                enterKeyHint="search"
              />
            </label>
            <div className="docs-sort" role="group" aria-label={strings.docsSort}>
              {(
                [
                  ['new', sortState.by === 'new' && sortState.rev ? strings.docsSortOld : strings.docsSortNew],
                  ['name', strings.docsSortName],
                  ['size', strings.docsSortSize],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={sort === v}
                  title={sort === v ? strings.docsSortTurn : undefined}
                  onClick={() => {
                    // a second tap turns the order round; another sort starts the usual way
                    const next = { by: v, rev: sort === v ? !sortState.rev : false };
                    setSortState(next);
                    saveSort(next);
                  }}
                >
                  {label}
                  {sort === v && v !== 'new' && (
                    <span className="docs-sort-dir" aria-hidden="true">
                      {sortState.rev ? '↑' : '↓'}
                    </span>
                  )}
                </button>
              ))}
            </div>
            {shown.length ? (
              <ul className={view === 'grid' ? 'docs-grid' : 'docs-list'}>{rows}</ul>
            ) : (
              <p className="sheet-sub docs-none">{strings.docsNoMatch(query.trim())}</p>
            )}
          </>
        ) : (
          <p className="sheet-sub">{strings.docsEmpty}</p>
        )}
      </div>
      {chosen && <DocActions m={chosen} onClose={() => setActionsFor(null)} />}
    </div>
  );
}
