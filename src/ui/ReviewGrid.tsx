import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Ticker } from './Ticker';
import { landPage, playGrid, removeWithMotion } from './gridMotion';
import { PageMenu } from './PageMenu';
import { EmptyState } from './EmptyState';
import { useBackLayer } from './backStack';
import { buzz } from './motion';
import { dndText } from './dndText';
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { isFlagged, useAppStore } from './store';
import { createThumbnailCache } from './thumbnails';
import { PageThumb } from './PageThumb';
import { PagePreview } from './PagePreview';
import { FILE_ACCEPT } from './Home';
import { isSinglePhoto, openCamera } from './camera';
import { IconCamera, IconFileAdd, IconPencil } from './icons';
import { RenameSheet } from './RenameSheet';
import { IconBlankPage, InsertSheet } from './InsertSheet';
import { footerPlace } from '../edit/footer';
import { createPortal } from 'react-dom';
import { formatSize } from '../i18n';
import { strings } from './strings';
import { useWide } from './wide';

// dnd-kit turns a boolean `disabled` into a new object on every render, which changes the
// SortableContext value and re-renders every thumb; a constant object keeps it stable.
const SORTING_ENABLED = { draggable: false, droppable: false };
/** Near the top or bottom of the screen a held page scrolls the pages, faster the closer it is. */
const AUTO_SCROLL = { threshold: { x: 0, y: 0.18 }, acceleration: 16 } as const;

// Module constants for the same reason: new option objects would rebuild the sensors each render.
const MOUSE_OPTIONS = { activationConstraint: { distance: 8 } };
// long press (250 ms) starts a drag; a quick tap stays a click
const TOUCH_OPTIONS = { activationConstraint: { delay: 250, tolerance: 8 } };
/** "Kolejność stron": moving pages is the point here, so a shorter hold starts it. */
const TOUCH_OPTIONS_REORDER = { activationConstraint: { delay: 120, tolerance: 8 } };
/** The click that follows the touchend of a hold must not open the preview. */
const CLICK_SUPPRESS_MS = 400;
/** Held still this long after the page was picked up (250 ms), its menu opens. */
const MENU_HOLD_MS = 350;

export function ReviewGrid() {
  const s = useAppStore();
  const wide = useWide();
  // a tablet or a computer shows the pages larger: their pictures are drawn larger too
  const [cache] = useState(() => createThumbnailCache(undefined, Math.min(window.innerWidth, window.innerHeight) >= 600 ? 400 : undefined));
  const input = useRef<HTMLInputElement>(null);
  const insertIndex = useRef(0);

  useEffect(() => () => cache.clear(), [cache]);
  useEffect(() => cache.retain(new Set(s.doc.pages.map((p) => p.id))), [cache, s.doc]);

  const reordering = s.tool === 'reorder';
  const sensors = useSensors(
    useSensor(MouseSensor, MOUSE_OPTIONS),
    useSensor(TouchSensor, reordering ? TOUCH_OPTIONS_REORDER : TOUCH_OPTIONS),
  );

  // Pages flagged when the filter was switched on stay visible after a tap clears their flag,
  // so the user can keep turning them until they look right.
  const [pinned, setPinned] = useState({ on: false, ids: new Set<string>() });
  if (pinned.on !== s.filterFlagged) {
    setPinned({ on: s.filterFlagged, ids: new Set(s.doc.pages.filter(isFlagged).map((p) => p.id)) });
  }
  const flaggedCount = s.doc.pages.filter(isFlagged).length;
  const blankCount = s.doc.pages.filter((p) => p.flags.includes('blank')).length;
  const all = s.doc.pages.map((page, index) => ({ page, index }));
  const visible = s.filterFlagged ? all.filter(({ page }) => isFlagged(page) || pinned.ids.has(page.id)) : all;
  const visibleKey = visible.map(({ page }) => page.id).join('|');
  // Stable array identity: a new one would re-render every sortable thumb.
  const items = useMemo(() => (visibleKey ? visibleKey.split('|') : []), [visibleKey]);
  // pages taken out: the others glide into their room
  useLayoutEffect(() => playGrid(), [visibleKey]);

  // Stable callbacks (read the latest store through a ref) so React.memo can skip unchanged thumbs.
  const latest = useRef(s);
  latest.current = s;
  const suppressTapUntil = useRef(0);
  /** While a page is chosen for "Popraw tekst", a tap picks it (a ref: onTap stays stable for the thumbs). */
  const fixPickRef = useRef<((id: string) => void) | null>(null);
  fixPickRef.current = s.fixPick ? s.pickFixPage : null;
  useBackLayer(s.fixPick, s.cancelFixPick);
  const onTap = useCallback((id: string) => {
    if (Date.now() < suppressTapUntil.current) return;
    if (fixPickRef.current) return fixPickRef.current(id); // "Popraw tekst": this is the page
    const st = latest.current;
    if (st.tool === 'reorder') return; // moving pages here: a tap does nothing
    if (st.selecting) st.toggleSelected(id);
    else if (st.rotating) st.rotate([id], 90);
    else st.openPreview(id);
  }, []);
  const pickFiles = useCallback((index: number) => {
    insertIndex.current = index;
    input.current?.click();
  }, []);
  /** Where each page stands in "Numeracja i stopka" (only chosen pages, when some are). */
  const footerAt = useMemo(() => {
    const at = new Map<string, { index: number; total: number }>();
    const footer = s.doc.footer;
    if (!footer) return at;
    const ids = s.doc.pages.map((p) => p.id);
    for (const id of ids) {
      const place = footerPlace(footer, ids, id);
      if (place) at.set(id, place);
    }
    return at;
  }, [s.doc.footer, s.doc.pages]);
  /** "+" between pages: what to put there (files or a blank page). */
  const [insertFor, setInsertFor] = useState<number | null>(null);
  const askInsert = useCallback((index: number) => setInsertFor(index), []);

  /** The page whose menu is open (a hold without moving, or the right mouse button). */
  const [menuFor, setMenuFor] = useState<{ id: string; rect: DOMRect; src: string | null } | null>(null);
  const openMenu = useCallback((id: string) => {
    const cell = document.querySelector(`.cell[data-page="${id}"] .thumb-box`);
    if (!cell) return;
    const img = cell.querySelector<HTMLImageElement>('img.thumb-frame');
    buzz(10);
    setMenuFor({ id, rect: cell.getBoundingClientRect(), src: img?.src ?? null });
  }, []);
  /** A hold picks the page up; held still a moment more, its menu opens (moving it closes the menu and drags). */
  const hold = useRef<{ timer: number; moved: boolean } | null>(null);
  const onDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    buzz(8);
    if (activatorEvent.type === 'mousedown' || reordering) return;
    const h = { timer: 0, moved: false };
    h.timer = window.setTimeout(() => !h.moved && openMenu(String(active.id)), MENU_HOLD_MS);
    hold.current = h;
  };
  const onDragMove = ({ delta }: DragMoveEvent) => {
    const h = hold.current;
    if (!h || h.moved || Math.hypot(delta.x, delta.y) < 10) return;
    h.moved = true;
    window.clearTimeout(h.timer);
    setMenuFor(null);
  };
  const endHold = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  const onDragEnd = ({ active, over, activatorEvent }: DragEndEvent) => {
    endHold();
    // a touch drag starts after a hold; the click that follows letting go is not a tap
    if (activatorEvent.type !== 'mousedown') suppressTapUntil.current = Date.now() + CLICK_SUPPRESS_MS;
    if (over && active.id !== over.id) s.moveById(String(active.id), String(over.id));
    landPage(String(active.id));
  };

  return (
    <main className="grid-wrap">
      {!wide && !s.selecting && !s.rotating && s.doc.pages.length > 0 && <DocLine />}
      {s.doc.pages.length === 0 && (
        <EmptyState
          title={strings.emptyPagesTitle}
          text={strings.emptyPagesText}
          action={{ label: strings.emptyPagesGo, run: () => pickFiles(0) }}
        />
      )}
      {s.filterFlagged && flaggedCount === 0 && s.doc.pages.length > 0 && (
        <EmptyState
          title={strings.nothingFlagged}
          text={strings.allCheckedText}
          action={{ label: strings.allCheckedGo, run: () => s.setFilterFlagged(false) }}
        />
      )}
      {s.tool === 'delete' && <p className="grid-note delete-hint">{strings.deleteHint}</p>}
      {reordering && <p className="grid-note delete-hint">{strings.reorderHint}</p>}
      {s.fixPick && (
        <div className="pick-bar" role="status">
          <span>{strings.fixPickHint}</span>
          <button type="button" className="capsule" onClick={s.cancelFixPick}>
            {strings.cancel}
          </button>
        </div>
      )}
      {blankCount > 0 && ((!s.selecting && !s.rotating) || s.tool === 'delete' || (s.rotating && s.filterFlagged)) && (
        <div className="blank-bar">
          <button
            type="button"
            className="capsule blank-capsule"
            onClick={() =>
              removeWithMotion(
                s.doc.pages.filter((p) => p.flags.includes('blank')).map((p) => p.id),
                () => s.removeBlankPages(),
              )
            }
          >
            {strings.removeBlank(blankCount)}
          </button>
        </div>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={endHold}
        autoScroll={AUTO_SCROLL}
        accessibility={dndText(
          (id) => strings.page(s.doc.pages.findIndex((p) => p.id === id) + 1),
          (id) => s.doc.pages.findIndex((p) => p.id === id) + 1,
        )}
      >
        <SortableContext items={items} strategy={rectSortingStrategy} disabled={SORTING_ENABLED}>
          <div className={s.tool === 'delete' ? 'grid deleting' : reordering ? 'grid reordering' : s.fixPick ? 'grid picking' : 'grid'}>
            {visible.map(({ page, index }) => (
              <PageThumb
                key={page.id}
                page={page}
                index={index}
                footer={s.doc.footer}
                footerIndex={footerAt.get(page.id)?.index ?? -1}
                footerTotal={footerAt.get(page.id)?.total ?? 1}
                source={s.getSource(page.source.fileId)}
                cache={cache}
                selecting={s.selecting}
                selected={s.selection.has(page.id)}
                onTap={onTap}
                rotating={s.rotating}
                analyzing={s.phase === 'analyzing'}
                onInsertBefore={s.selecting || s.rotating ? undefined : askInsert}
                onMenu={s.selecting || s.rotating || reordering ? undefined : openMenu}
              />
            ))}
            {!wide && !s.selecting && !s.rotating && (
              <div className="add-pair">
                <button type="button" className="add-half" disabled={s.busy === 'opening'} onClick={() => pickFiles(s.doc.pages.length)}>
                  <IconFileAdd size={26} />
                  {s.busy === 'opening' ? strings.opening : strings.addAtEnd}
                </button>
                <span className="add-sep" aria-hidden="true" />
                {/* off while opening or saving: a page added then would be dropped */}
                <button type="button" className="add-half" disabled={s.busy !== null} onClick={() => openCamera()}>
                  <IconCamera size={26} />
                  {strings.takePhoto}
                </button>
                <span className="add-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="add-half"
                  disabled={s.busy !== null}
                  onClick={() => void s.insertBlank(s.doc.pages.length)}
                >
                  <IconBlankPage size={26} />
                  {strings.blankPage}
                </button>
              </div>
            )}
          </div>
        </SortableContext>
      </DndContext>
      <PagePreview pageIds={items} cache={cache} />
      {menuFor && (
        <PageMenu
          rect={menuFor.rect}
          src={menuFor.src}
          canRemove={s.doc.pages.length > 1}
          onRotate={() => s.rotate([menuFor.id], 90)}
          onDuplicate={() => s.duplicate([menuFor.id])}
          onLook={() => s.openFilterSheet([menuFor.id])}
          onRemove={() => removeWithMotion([menuFor.id], () => s.remove([menuFor.id]))}
          onClose={() => setMenuFor(null)}
        />
      )}
      {insertFor !== null &&
        createPortal(
          <InsertSheet
            index={insertFor}
            onFiles={() => pickFiles(insertFor)}
            onBlank={() => void s.insertBlank(insertFor)}
            onClose={() => setInsertFor(null)}
          />,
          document.body,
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
          if (isSinglePhoto(files)) s.setScanPhoto(files[0], insertIndex.current);
          else void s.insertAt(insertIndex.current, files);
        }}
      />
    </main>
  );
}

/**
 * "Skan 3 grudnia ✎ · 10 stron · 2,4 MB" above the pages; a tap on the name renames the document.
 * A long name is cut with "…" (whole in its title).
 */
export function DocLine() {
  const s = useAppStore();
  const [renaming, setRenaming] = useState(false);
  const name = s.defaultFileName(true);
  const bytes = [...s.sources.values()].reduce((n, f) => n + f.blob.size, 0);
  return (
    <div className="doc-line">
      <button type="button" className="doc-line-rename" aria-label={strings.renameDoc(name)} title={name} onClick={() => setRenaming(true)}>
        <span className="doc-line-name">{name}</span>
        <IconPencil size={14} />
      </button>
      <span className="doc-line-pages">
        <span className="doc-line-dot">· </span>
        <Ticker text={strings.docPages(s.doc.pages.length)} />
      </span>
      <span className="side-only">·</span>
      <Ticker className="doc-line-size" text={formatSize(bytes)} />
      {renaming &&
        createPortal(
          <RenameSheet
            initial={name}
            onClose={() => setRenaming(false)}
            onSave={(n) => {
              setRenaming(false);
              s.renameDoc(n);
            }}
          />,
          document.body,
        )}
    </div>
  );
}
