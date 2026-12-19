import { memo, useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { useFramedBox } from './edit/pageBox';
import { Marks, cropClip } from './edit/MarksSvg';
import { pageFooter, type Footer } from '../edit/footer';
import { footerWords } from './store';
import { useSortable } from '@dnd-kit/sortable';
import { effectiveRotation, type Page } from '../model/document';
import type { SourceFile } from '../import/importFiles';
import type { ThumbnailCache } from './thumbnails';
import { isFlagged } from './store';
import { strings } from './strings';
import { useContinuousAngle } from './angle';
import { IconRotate } from './icons';

interface Props {
  page: Page;
  /** Position in the whole document (0-based). */
  index: number;
  /** "Numeracja i stopka" of the document, drawn on the page, and where this page stands in it (-1: not numbered). */
  footer?: Footer;
  footerIndex?: number;
  footerTotal?: number;
  source: SourceFile | undefined;
  cache: ThumbnailCache;
  selecting: boolean;
  selected: boolean;
  /** Must be stable across renders (React.memo). */
  onTap(pageId: string): void;
  /** "Obróć": a tap turns the page (a ↻ on it says so); the page cannot be dragged then. */
  rotating?: boolean;
  /** Inserts files before `index`; stable across renders. */
  onInsertBefore?: (index: number) => void;
  /** The right mouse button: the page's menu (on a phone it opens on a hold); stable across renders. */
  onMenu?: (pageId: string) => void;
  /** The pages are being checked: a checked page shows a ✓ for now. */
  analyzing?: boolean;
}

/** A page's miniature with everything put on it, as it will be saved (in the pages view and in the preview's column). */
export function PageFace({
  page,
  source,
  cache,
  footer,
  footerIndex = -1,
  footerTotal = 1,
}: Pick<Props, 'page' | 'source' | 'cache' | 'footer' | 'footerIndex' | 'footerTotal'>) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);
  const thumb = useSyncExternalStore(
    (cb) => cache.subscribe(page.id, cb),
    () => cache.get(page.id),
  );

  // Render the miniature only when it comes near the viewport.
  useEffect(() => {
    if (!source) return;
    const request = () => cache.request(page.id, source, page.source, page.filter ?? 'color');
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return request();
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          request();
        }
      },
      { rootMargin: '400px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [cache, page.id, page.source, page.filter, source]);

  const angle = useContinuousAngle(effectiveRotation(page) + page.skewDeg);
  const frameStyle = { transform: `rotate(${angle}deg)` };
  const edited = (page.marks?.length ?? 0) > 0 || page.crop !== undefined;
  const pageBox = useFramedBox(box, frame, effectiveRotation(page) + page.skewDeg, edited, thumb?.status);
  const boxStyle = page.crop && pageBox ? { clipPath: cropClip(page.crop, pageBox, pageBox.stageW, pageBox.stageH) } : undefined;

  return (
    <div className="thumb-box" ref={box} style={boxStyle}>
      {thumb?.status === 'ready' ? (
        <img
          ref={frame as RefObject<HTMLImageElement>}
          className="thumb-frame"
          src={thumb.url}
          style={frameStyle}
          alt=""
          draggable={false}
        />
      ) : thumb?.status === 'error' ? (
        <div className="thumb-error">{strings.thumbError}</div>
      ) : (
        <div ref={frame as RefObject<HTMLDivElement>} className="thumb-frame thumb-pending" style={frameStyle} />
      )}
      {pageBox && (page.marks?.length || (footer && footerIndex >= 0)) ? (
        <div className="thumb-marks" style={{ left: pageBox.left, top: pageBox.top, width: pageBox.width, height: pageBox.height }}>
          <Marks
            marks={
              footer && footerIndex >= 0
                ? [...(page.marks ?? []), ...pageFooter(footer, page, footerIndex, footerTotal, footerWords())]
                : page.marks
            }
            pageW={pageBox.width}
            pageH={pageBox.height}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The other pages make room for a held one with a soft spring. */
const MAKE_ROOM = { duration: 300, easing: 'cubic-bezier(0.25, 1.25, 0.5, 1)' };

/** Memoized: an analysis result changes one page object, so only that thumb re-renders. */
export const PageThumb = memo(function PageThumb({
  page,
  index,
  footer,
  footerIndex = -1,
  footerTotal = 1,
  source,
  cache,
  selecting,
  selected,
  onTap,
  rotating = false,
  onInsertBefore,
  onMenu,
  analyzing = false,
}: Props) {
  const number = index + 1;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: page.id,
    disabled: selecting || rotating,
    transition: MAKE_ROOM,
  });
  /** The right button opens the menu only with a mouse (a phone opens it with a hold, see ReviewGrid). */
  const lastPointer = useRef('mouse');
  const flagged = isFlagged(page);
  const autoRotated = page.analyzed && page.autoRotation !== null && page.autoRotation !== 0;
  const label = [
    strings.page(number),
    ...page.flags.map((f) => strings.flagLabels[f]),
    autoRotated && strings.autoRotated,
    selected && strings.selected,
  ]
    .filter(Boolean)
    .join(', ');

  const cls = ['thumb', flagged && 'flagged', selected && 'selected', isDragging && 'dragging'].filter(Boolean).join(' ');

  return (
    <div
      ref={setNodeRef}
      className="cell"
      data-page={page.id}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition }}
    >
      {onInsertBefore && (
        <button type="button" className="insert-btn" aria-label={strings.insertHere} onClick={() => onInsertBefore(index)}>
          <span aria-hidden="true">+</span>
        </button>
      )}
      <button
        type="button"
        className={cls}
        // dragging is off while choosing or turning pages: the page is still an active button
        {...(selecting || rotating ? {} : attributes)}
        {...listeners}
        aria-label={label}
        aria-pressed={selecting ? !!selected : undefined}
        onClick={() => onTap(page.id)}
        onContextMenu={(e) => {
          e.preventDefault(); // never the browser's own menu (also on a long press)
          if (lastPointer.current === 'mouse' && onMenu) onMenu(page.id);
        }}
        onPointerDownCapture={(e) => (lastPointer.current = e.pointerType)}
      >
        <PageFace page={page} source={source} cache={cache} footer={footer} footerIndex={footerIndex} footerTotal={footerTotal} />
        <span className="thumb-number" aria-hidden="true">
          {number}
        </span>
        {page.stamps?.[0] && (
          <span className="stamp-chip">
            <img src={page.stamps[0].src} alt={strings.signature} draggable={false} />
          </span>
        )}
        {flagged && (
          <span className="flag-label" aria-hidden="true">
            {strings.flagLabels[page.flags[0]]}
          </span>
        )}
        {autoRotated && (
          <span className="auto-icon" aria-hidden="true" title={strings.autoRotated}>
            <IconRotate size={12} />
          </span>
        )}
        {analyzing && page.analyzed && !selecting && (
          <span className="thumb-done" aria-hidden="true">
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
        )}
        {rotating && !selecting && (
          <span className="rotate-badge" aria-hidden="true">
            <IconRotate size={15} />
          </span>
        )}
        {selecting && (
          <span className={selected ? 'check on' : 'check'} aria-hidden="true">
            {selected ? '✓' : ''}
          </span>
        )}
      </button>
    </div>
  );
});
