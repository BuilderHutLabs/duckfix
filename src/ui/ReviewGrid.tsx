import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { isFlagged, useAppStore } from './store';
import { createThumbnailCache } from './thumbnails';
import { PageThumb } from './PageThumb';
import { PagePreview } from './PagePreview';
import { FILE_ACCEPT } from './Home';
import { isSinglePhoto, openCamera } from './camera';
import { IconCamera, IconFileAdd } from './icons';
import { formatSize } from '../i18n';
import { strings } from './strings';

// dnd-kit turns a boolean `disabled` into a new object on every render, which changes the
// SortableContext value and re-renders every thumb; a constant object keeps it stable.
const SORTING_ENABLED = { draggable: false, droppable: false };
// Module constants for the same reason: new option objects would rebuild the sensors each render.
const MOUSE_OPTIONS = { activationConstraint: { distance: 8 } };
// long press (250 ms) starts a drag; a quick tap stays a click
const TOUCH_OPTIONS = { activationConstraint: { delay: 250, tolerance: 8 } };
/** "Kolejność stron": moving pages is the point here, so a shorter hold starts it. */
const TOUCH_OPTIONS_REORDER = { activationConstraint: { delay: 120, tolerance: 8 } };
const HOLD_SLOP_PX = 8;
/** The click that follows the touchend of a hold must not rotate the page. */
const CLICK_SUPPRESS_MS = 400;

/**
 * What letting go of a dragged page does: a touch hold let go where it started opens the preview
 * (never while reordering: there a hold is the start of a move); over another page, it moves.
 */
export function dragEndAction(o: {
  reordering: boolean;
  selecting: boolean;
  mouse: boolean;
  holdRelease: boolean;
  moved: boolean;
}): 'preview' | 'move' | 'none' {
  if (!o.reordering && !o.selecting && !o.mouse && o.holdRelease) return 'preview';
  return o.moved ? 'move' : 'none';
}

/** A touch hold released (almost) where it started: a preview, not a move. */
export function isHoldRelease(
  activeId: string | number,
  overId: string | number | null | undefined,
  delta: { x: number; y: number },
): boolean {
  return (overId == null || overId === activeId) && Math.hypot(delta.x, delta.y) <= HOLD_SLOP_PX;
}

export function ReviewGrid() {
  const s = useAppStore();
  const [cache] = useState(() => createThumbnailCache());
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

  // Stable callbacks (read the latest store through a ref) so React.memo can skip unchanged thumbs.
  const latest = useRef(s);
  latest.current = s;
  const suppressTapUntil = useRef(0);
  const onTap = useCallback((id: string) => {
    if (Date.now() < suppressTapUntil.current) return;
    const st = latest.current;
    if (st.tool === 'reorder') return; // moving pages here: a tap must not turn one
    if (st.selecting) st.toggleSelected(id);
    else st.rotate([id], 90);
  }, []);
  const onPreview = useCallback((id: string) => {
    suppressTapUntil.current = Date.now() + CLICK_SUPPRESS_MS;
    if (latest.current.tool === 'reorder') return; // a hold starts a move here
    latest.current.openPreview(id);
  }, []);
  const pickFiles = useCallback((index: number) => {
    insertIndex.current = index;
    input.current?.click();
  }, []);

  const onDragEnd = ({ active, over, delta, activatorEvent }: DragEndEvent) => {
    // a mouse drag only starts after 8 px of movement; a mouse hold opens the preview in PageThumb
    const what = dragEndAction({
      reordering,
      selecting: s.selecting,
      mouse: activatorEvent.type === 'mousedown',
      holdRelease: isHoldRelease(active.id, over?.id, delta),
      moved: !!over && active.id !== over.id,
    });
    if (what === 'preview') onPreview(String(active.id));
    else if (what === 'move' && over) s.moveById(String(active.id), String(over.id));
  };

  return (
    <main className="grid-wrap">
      {!s.selecting && s.doc.pages.length > 0 && <DocLine />}
      {s.doc.pages.length === 0 && <p className="grid-note">{strings.emptyDoc}</p>}
      {s.filterFlagged && flaggedCount === 0 && s.doc.pages.length > 0 && <p className="grid-note">{strings.nothingFlagged}</p>}
      {s.tool === 'delete' && <p className="grid-note delete-hint">{strings.deleteHint}</p>}
      {reordering && <p className="grid-note delete-hint">{strings.reorderHint}</p>}
      {blankCount > 0 && (!s.selecting || s.tool === 'delete') && (
        <div className="blank-bar">
          <button type="button" className="capsule blank-capsule" onClick={() => s.removeBlankPages()}>
            {strings.removeBlank(blankCount)}
          </button>
        </div>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={items} strategy={rectSortingStrategy} disabled={SORTING_ENABLED}>
          <div className={s.tool === 'delete' ? 'grid deleting' : reordering ? 'grid reordering' : 'grid'}>
            {visible.map(({ page, index }) => (
              <PageThumb
                key={page.id}
                page={page}
                index={index}
                source={s.getSource(page.source.fileId)}
                cache={cache}
                selecting={s.selecting}
                selected={s.selection.has(page.id)}
                onTap={onTap}
                onPreview={s.selecting ? undefined : onPreview}
                onInsertBefore={s.selecting ? undefined : pickFiles}
              />
            ))}
            {!s.selecting && (
              <div className="add-pair">
                <button type="button" className="add-half" disabled={s.busy === 'opening'} onClick={() => pickFiles(s.doc.pages.length)}>
                  <IconFileAdd size={26} />
                  {s.busy === 'opening' ? strings.opening : strings.addAtEnd}
                </button>
                <span className="add-sep" aria-hidden="true" />
                {/* off while opening or saving: a page added then would be dropped */}
                <button type="button" className="add-half" disabled={s.busy !== null} onClick={openCamera}>
                  <IconCamera size={26} />
                  {strings.takePhoto}
                </button>
              </div>
            )}
          </div>
        </SortableContext>
      </DndContext>
      <PagePreview pageIds={items} cache={cache} />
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

/** "Skan 3 grudnia · 10 stron · 2,4 MB" above the pages; a long name is cut with "…" (whole in its title). */
function DocLine() {
  const s = useAppStore();
  const name = s.defaultFileName(true);
  const bytes = [...s.sources.values()].reduce((n, f) => n + f.blob.size, 0);
  return (
    <div className="doc-line">
      <span className="doc-line-name" title={name}>
        {name}
      </span>
      <span className="doc-line-pages">· {strings.docPages(s.doc.pages.length)}</span>
      <span className="doc-line-size">{formatSize(bytes)}</span>
    </div>
  );
}
