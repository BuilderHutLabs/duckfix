import { useEffect, useRef, useState } from 'react';
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { dndText } from './dndText';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { effectiveRotation, type Page } from '../model/document';
import { formatSize } from '../i18n';
import { useAppStore } from './store';
import { strings } from './strings';
import { createThumbnailCache, type ThumbnailCache } from './thumbnails';
import { useThumb } from './useThumb';
import { useBackdropClose } from './backdrop';
import { FILE_ACCEPT } from './Home';
import { isSinglePhoto } from './camera';
import { useBackLayer } from './backStack';

/** A run of pages next to each other from the same file: one card on the Połącz screen. */
export interface FileGroup {
  /** Stable while the run keeps its first page. */
  key: string;
  fileId: string;
  pages: Page[];
}

export function fileGroups(pages: Page[]): FileGroup[] {
  const groups: FileGroup[] = [];
  for (const p of pages) {
    const last = groups[groups.length - 1];
    if (last && last.fileId === p.source.fileId) last.pages.push(p);
    else groups.push({ key: p.id, fileId: p.source.fileId, pages: [p] });
  }
  return groups;
}

const MOUSE_OPTIONS = { activationConstraint: { distance: 8 } };
const TOUCH_OPTIONS = { activationConstraint: { delay: 150, tolerance: 8 } };

const Dots = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="19" cy="12" r="1.6" />
  </svg>
);
const Grip = () => (
  <svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor" aria-hidden="true">
    {[4, 10, 16].map((y) => (
      <g key={y}>
        <circle cx="4" cy={y} r="1.6" />
        <circle cx="10" cy={y} r="1.6" />
      </g>
    ))}
  </svg>
);
const Line = ({ d, size = 22 }: { d: string; size?: number }) => (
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
const CLOSE = 'M6 6l12 12M18 6L6 18';
const UP = 'M6 15l6-6 6 6';
const DOWN = 'M6 9l6 6 6-6';
const ROTATE = 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const PLUS = 'M12 5v14M5 12h14';

/** First page of a file, with a second sheet peeking out behind it when there are more. */
function FileThumb({ group, cache }: { group: FileGroup; cache: ThumbnailCache }) {
  const s = useAppStore();
  const first = group.pages[0];
  const thumb = useThumb(cache, first, s.sources.get(first.source.fileId));
  return (
    <span className={group.pages.length > 1 ? 'merge-thumb stacked' : 'merge-thumb'}>
      {thumb?.status === 'ready' ? (
        <img src={thumb.url} alt="" draggable={false} style={{ transform: `rotate(${effectiveRotation(first)}deg)` }} />
      ) : (
        <span className="merge-thumb-pending" />
      )}
    </span>
  );
}

function FileCard(props: { group: FileGroup; order: number; cache: ThumbnailCache; onMore(): void; menuOpen: boolean }) {
  const { group, order, cache, onMore, menuOpen } = props;
  const s = useAppStore();
  const src = s.sources.get(group.fileId);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: group.key });
  const style = {
    transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined,
    transition,
  };
  const meta = [strings.docPages(group.pages.length), src?.type === 'image' ? strings.mergeImage : null, formatSize(src?.blob.size ?? 0)]
    .filter(Boolean)
    .join(' · ');
  return (
    <li ref={setNodeRef} style={style} className={isDragging ? 'merge-file lifted' : 'merge-file'} {...attributes} {...listeners}>
      <span className="merge-grip">
        <Grip />
      </span>
      <FileThumb group={group} cache={cache} />
      <span className="merge-meta">
        <strong>{src?.name ?? strings.defaultDocName}</strong>
        <span>{meta}</span>
      </span>
      <span className="merge-order" aria-hidden="true">
        {order}
      </span>
      <button
        type="button"
        className="merge-more"
        aria-label={strings.mergeFileMore(src?.name ?? strings.defaultDocName)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onMore}
      >
        <Dots />
      </button>
    </li>
  );
}

/** ⋯ of a file: move it, turn its pages, take it off the list. */
function FileActions(props: {
  name: string;
  first: boolean;
  last: boolean;
  onClose(): void;
  onPick(what: 'up' | 'down' | 'rotate' | 'remove'): void;
}) {
  const { name, first, last, onClose, onPick } = props;
  const backdrop = useBackdropClose(onClose);
  const item = (what: 'up' | 'down' | 'rotate' | 'remove', label: string, d: string, off = false) => (
    <button type="button" role="menuitem" disabled={off} className={what === 'remove' ? 'danger' : undefined} onClick={() => onPick(what)}>
      <Line d={d} size={21} />
      {label}
    </button>
  );
  return (
    <div className="sheet-backdrop doc-actions-backdrop" {...backdrop}>
      <div className="sheet doc-actions" role="menu" aria-label={name}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title merge-actions-title">{name}</h2>
        <div className="doc-more-list">
          {item('up', strings.mergeUp, UP, first)}
          {item('down', strings.mergeDown, DOWN, last)}
          {item('rotate', strings.mergeRotate, ROTATE)}
          {item('remove', strings.mergeRemove, TRASH)}
        </div>
      </div>
    </div>
  );
}

/**
 * "Połącz": the files of the document as cards, in the order they will be joined. A hold and a drag
 * (or ⋯) moves a whole file; "Połącz w jeden PDF" opens the save sheet.
 */
export function MergeScreen() {
  const s = useAppStore();
  const [cache] = useState(() => createThumbnailCache());
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => cache.clear(), [cache]);
  useEffect(() => cache.retain(new Set(s.doc.pages.map((p) => p.id))), [cache, s.doc]);
  const sensors = useSensors(useSensor(MouseSensor, MOUSE_OPTIONS), useSensor(TouchSensor, TOUCH_OPTIONS));
  // the phone's Back leaves Połącz for the editor, like ✕
  useBackLayer(true, s.endTool);

  const groups = fileGroups(s.doc.pages);
  const keys = groups.map((g) => g.key);
  const bytes = [...new Set(groups.map((g) => g.fileId))].reduce((n, id) => n + (s.sources.get(id)?.blob.size ?? 0), 0);
  const enough = groups.length >= 2;

  /** The document in this order of files. */
  const order = (next: FileGroup[]) => s.reorderPages(next.flatMap((g) => g.pages.map((p) => p.id)));
  const moveGroup = (from: number, to: number) => {
    if (to < 0 || to >= groups.length || from === to) return;
    const next = [...groups];
    const [g] = next.splice(from, 1);
    next.splice(to, 0, g);
    order(next);
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) moveGroup(keys.indexOf(String(active.id)), keys.indexOf(String(over.id)));
  };
  const chosenAt = groups.findIndex((g) => g.key === menuFor);
  const chosen = chosenAt >= 0 ? groups[chosenAt] : null;
  const pick = (what: 'up' | 'down' | 'rotate' | 'remove') => {
    setMenuFor(null);
    if (!chosen) return;
    const ids = chosen.pages.map((p) => p.id);
    if (what === 'up') moveGroup(chosenAt, chosenAt - 1);
    else if (what === 'down') moveGroup(chosenAt, chosenAt + 1);
    else if (what === 'rotate') s.rotate(ids, 90);
    else s.remove(ids);
  };

  return (
    <section className="merge-screen" aria-label={strings.mergeTitle}>
      <header className="toolbar">
        <button type="button" className="btn btn-icon" aria-label={strings.close} title={strings.close} onClick={() => s.endTool()}>
          <Line d={CLOSE} />
        </button>
        <h1 className="toolbar-title">{strings.mergeTitle}</h1>
        <span className="toolbar-spacer" />
      </header>
      <p className="tool-lead">{strings.mergeLead}</p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={dndText(
          (key) => s.sources.get(groups.find((g) => g.key === key)?.fileId ?? '')?.name ?? key,
          (key) => keys.indexOf(key) + 1,
        )}
      >
        <SortableContext items={keys} strategy={verticalListSortingStrategy}>
          <ol className="merge-files">
            {groups.map((g, i) => (
              <FileCard key={g.key} group={g} order={i + 1} cache={cache} menuOpen={menuFor === g.key} onMore={() => setMenuFor(g.key)} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <div className="merge-add-wrap">
        <button type="button" className="merge-add" disabled={s.busy !== null} onClick={() => input.current?.click()}>
          <Line d={PLUS} size={20} />
          {s.busy === 'opening' ? strings.opening : strings.mergeAdd}
        </button>
      </div>
      <footer className="action-bar tool-bar">
        <div className="tool-bar-sum">
          <span>{strings.mergeSummary(groups.length, s.doc.pages.length)}</span>
          <span>{formatSize(bytes)}</span>
        </div>
        {!enough && <p className="tool-bar-hint">{strings.mergeNeedTwo}</p>}
        <button type="button" className="btn btn-primary" disabled={!enough || s.busy !== null} onClick={() => s.openSaveSheet()}>
          {strings.mergeGo}
        </button>
      </footer>
      {chosen && (
        <FileActions
          name={s.sources.get(chosen.fileId)?.name ?? strings.defaultDocName}
          first={chosenAt === 0}
          last={chosenAt === groups.length - 1}
          onClose={() => setMenuFor(null)}
          onPick={pick}
        />
      )}
      <input
        ref={input}
        className="visually-hidden"
        type="file"
        multiple
        accept={FILE_ACCEPT}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          const end = s.doc.pages.length;
          if (isSinglePhoto(files)) s.setScanPhoto(files[0], end);
          else void s.insertAt(end, files);
        }}
      />
    </section>
  );
}
