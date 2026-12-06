import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { currentLanguage, formatSize } from '../i18n';
import type { DocMeta, Folder } from '../storage/library';
import { useBackdropClose } from './backdrop';
import { useBackLayer } from './backStack';
import { FoldersTip } from './Tips';
import { EmptyState } from './EmptyState';
import { openCamera } from './camera';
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
const FOLDER = 'M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z';
const PLUS = 'M12 5v14M5 12h14';
const ALL = 'M4 6h16M4 12h16M4 18h10';
const CHECK = 'M5 12.5l4.5 4.5L19 7.5';
const CHEVRON = 'M9 6l6 6-6 6';
const DOWN = 'M7 10l5 5 5-5';
const UP = 'M7 14l5-5 5 5';
const BACK = 'M15 6l-6 6 6 6';
/** Folders shown before "Pokaż wszystkie foldery". */
const FOLDERS_SHOWN = 3;
/** With this many documents and no folder yet, "Nowy folder" is shown on the list (and the duck's tip once). */
export const FOLDERS_FROM = 3;

const Small = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg
    width={size}
    height={size}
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
function DocActions({ m, onClose, onMove }: { m: DocMeta; onClose(): void; onMove(): void }) {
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
          <button type="button" role="menuitem" onClick={run(onMove)}>
            <Icon d={FOLDER} />
            {strings.docMove}
          </button>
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

/** "Przenieś do folderu": no folder, one of the folders, or a new one made on the spot. */
function MoveSheet({ m, folders, onClose }: { m: DocMeta; folders: Folder[]; onClose(): void }) {
  const s = useAppStore();
  const backdrop = useBackdropClose(onClose);
  const pick = (folder: string | null) => {
    onClose();
    if ((m.folder ?? null) !== folder) void s.moveToFolder(m.id, folder);
  };
  const fresh = () => {
    const name = window.prompt(strings.folderNamePrompt, '');
    if (!name?.trim()) return;
    onClose();
    void s.createFolder(name).then((id) => (id ? s.moveToFolder(m.id, id) : undefined));
  };
  const option = (folder: string | null, label: string, icon: string) => {
    const on = (m.folder ?? null) === folder;
    return (
      <button
        key={folder ?? '-'}
        type="button"
        role="menuitemradio"
        aria-checked={on}
        className={on ? 'on' : undefined}
        onClick={() => pick(folder)}
      >
        <Icon d={icon} />
        <span className="doc-move-name">{label}</span>
        {on && <Small d={CHECK} />}
      </button>
    );
  };
  return (
    <div className="sheet-backdrop doc-actions-backdrop" {...backdrop}>
      <div className="sheet doc-actions" role="menu" aria-label={strings.docMove}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="folder-sheet-head">
          <h3>{strings.docMove}</h3>
          <span>{m.name}</span>
        </div>
        <div className="doc-more-list">
          {option(null, strings.folderNone, ALL)}
          {folders.map((f) => option(f.id, f.name, FOLDER))}
          <button type="button" role="menuitem" className="accent" onClick={fresh}>
            <Icon d={PLUS} />
            {strings.folderNew}
          </button>
        </div>
      </div>
    </div>
  );
}

/** ⋯ of an open folder: rename it, or remove it (its documents stay). */
function FolderActions({ folder, count, onClose, onRemoved }: { folder: Folder; count: number; onClose(): void; onRemoved(): void }) {
  const s = useAppStore();
  const backdrop = useBackdropClose(onClose);
  const rename = () => {
    const name = window.prompt(strings.folderNamePrompt, folder.name);
    onClose();
    if (name && name.trim() && name.trim() !== folder.name) void s.renameFolder(folder.id, name);
  };
  const remove = () => {
    onClose();
    if (!window.confirm(strings.folderRemoveConfirm(folder.name))) return;
    onRemoved();
    void s.removeFolder(folder.id);
  };
  return (
    <div className="sheet-backdrop doc-actions-backdrop" {...backdrop}>
      <div className="sheet doc-actions" role="menu" aria-label={folder.name}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="doc-actions-head">
          <span className="folder-tile" aria-hidden="true">
            <Small d={FOLDER} size={22} />
          </span>
          <span className="doc-text">
            <strong>{folder.name}</strong>
            <span>{strings.folderCount(count)}</span>
          </span>
        </div>
        <div className="doc-more-list">
          <button type="button" role="menuitem" onClick={rename}>
            <Icon d={EDIT} />
            {strings.folderRename}
          </button>
          <button type="button" role="menuitem" className="danger" onClick={remove}>
            <Icon d={TRASH} />
            {strings.folderRemove}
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
  const { library, folders, closeDocs, openStored, createFolder } = useAppStore();
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const [moveFor, setMoveFor] = useState<string | null>(null);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [folderMenu, setFolderMenu] = useState(false);
  const [allFolders, setAllFolders] = useState(false);
  const folder = folders.find((f) => f.id === folderId) ?? null;
  const leaveFolder = () => {
    setFolderId(null);
    setQuery('');
  };
  useBackLayer(folder !== null, leaveFolder); // the phone's Back goes back to "Moje dokumenty" first
  const [query, setQuery] = useState('');
  const [sortState, setSortState] = useState<SortState>(loadSort);
  const sort = sortState.by;
  const [view, setView] = useState<View>(loadView);
  const backdrop = useBackdropClose(closeDocs);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (moveFor) setMoveFor(null);
      else if (folderMenu) setFolderMenu(false);
      else if (actionsFor) setActionsFor(null);
      else if (folder) leaveFolder();
      else closeDocs();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actionsFor, moveFor, folderMenu, folder, closeDocs]);

  const q = plain(query.trim());
  // in a folder: its documents; on the main list: those in no folder, but the search looks everywhere
  const here = useMemo(
    () => (folder ? library.filter((m) => m.folder === folder.id) : q ? library : library.filter((m) => !m.folder)),
    [library, folder, q],
  );
  const size = (folder ? here : library).reduce((n, m) => n + (m.size || 0), 0);
  const shown = useMemo(() => {
    const found = q ? here.filter((m) => plain(m.name).includes(q)) : here;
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
  }, [here, q, sort, sortState.rev]);
  const chosen = library.find((m) => m.id === actionsFor) ?? null;
  const moving = library.find((m) => m.id === moveFor) ?? null;
  const showFolders = !folder && !q && (folders.length > 0 || library.length >= FOLDERS_FROM);
  const inFolder = (id: string) => library.filter((m) => m.folder === id).length;
  const newFolder = () => {
    const name = window.prompt(strings.folderNamePrompt, '');
    if (name?.trim()) void createFolder(name);
  };
  const listedFolders = allFolders ? folders : folders.slice(0, FOLDERS_SHOWN);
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
            {folder && (
              <button type="button" className="docs-back" onClick={leaveFolder}>
                <Small d={BACK} />
                {strings.docsTitle}
              </button>
            )}
            <h2 className="docs-title">{folder ? folder.name : strings.docsTitle}</h2>
            {library.length > 0 && (
              <p className="docs-summary">{strings.docsSummary(folder ? here.length : library.length, formatSize(size))}</p>
            )}
          </div>
          {folder && (
            <button
              type="button"
              className="doc-more docs-folder-more"
              aria-label={strings.folderMore(folder.name)}
              title={strings.folderMore(folder.name)}
              aria-haspopup="menu"
              aria-expanded={folderMenu}
              onClick={() => setFolderMenu(true)}
            >
              <Dots />
            </button>
          )}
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
            {showFolders && (
              <ul className="docs-list docs-folders">
                <li className="docs-group" role="presentation">
                  {strings.foldersGroup}
                </li>
                {listedFolders.map((f) => (
                  <li key={f.id} className="doc-row folder-row">
                    <button type="button" className="doc-open" onClick={() => setFolderId(f.id)}>
                      <span className="folder-tile" aria-hidden="true">
                        <Small d={FOLDER} size={22} />
                      </span>
                      <span className="doc-text">
                        <strong>{f.name}</strong>
                        <span>{strings.folderCount(inFolder(f.id))}</span>
                      </span>
                      <span className="folder-chevron" aria-hidden="true">
                        <Small d={CHEVRON} />
                      </span>
                    </button>
                  </li>
                ))}
                {folders.length > FOLDERS_SHOWN && (
                  <li className="folders-more" role="presentation">
                    <button type="button" className="folders-link" aria-expanded={allFolders} onClick={() => setAllFolders(!allFolders)}>
                      <Small d={allFolders ? UP : DOWN} />
                      {allFolders ? strings.foldersShowLess : strings.foldersShowAll(folders.length)}
                    </button>
                  </li>
                )}
                <li className="folders-more" role="presentation">
                  <button type="button" className="folders-link folder-new" onClick={newFolder}>
                    <Small d={PLUS} />
                    {strings.folderNew}
                  </button>
                </li>
              </ul>
            )}
            {shown.length ? (
              <ul className={view === 'grid' ? 'docs-grid' : 'docs-list'}>{rows}</ul>
            ) : q ? (
              <EmptyState
                title={strings.docsNoMatch(query.trim())}
                text={strings.emptySearchText}
                action={{ label: strings.emptySearchGo, run: () => setQuery('') }}
              />
            ) : folder ? (
              <EmptyState
                title={strings.emptyFolderTitle}
                text={strings.emptyFolderText}
                action={{ label: strings.emptyFolderGo, run: leaveFolder }}
              />
            ) : null}
          </>
        ) : (
          <EmptyState
            title={strings.emptyDocsTitle}
            text={strings.emptyDocsText}
            action={{
              label: strings.emptyDocsGo,
              run: () => {
                closeDocs();
                openCamera();
              },
            }}
          />
        )}
      </div>
      {chosen && <DocActions m={chosen} onClose={() => setActionsFor(null)} onMove={() => setMoveFor(chosen.id)} />}
      {moving && <MoveSheet m={moving} folders={folders} onClose={() => setMoveFor(null)} />}
      {folder && folderMenu && (
        <FolderActions folder={folder} count={here.length} onClose={() => setFolderMenu(false)} onRemoved={leaveFolder} />
      )}
      {showFolders && folders.length === 0 && !chosen && !moving && <FoldersTip />}
    </div>
  );
}
