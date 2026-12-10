import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { effectiveRotation, type Doc } from '../../model/document';
import { motionOk } from '../motion';
import type { ThumbnailCache } from '../thumbnails';

/** A sideways finger move longer than this (px), and clearly more sideways than up/down, turns the page. */
const SWIPE_PX = 60;
/** The page sliding out and the next one in after a swipe (ms), and the gap between them (px). */
export const SLIDE_MS = 260;
const SLIDE_GAP = 16;
/** Pulled down this far (px) and let go, the preview closes. */
const DROP_PX = 110;
/** The page pulled down `dy` px: it follows the finger and gets smaller, like a photo on a phone. */
export const dropTransform = (dy: number) => `translate(0, ${dy}px) scale(${1 - Math.min(0.35, dy / 900)})`;

interface Options {
  /** No swipes while editing, zoomed in or straightening. */
  blocked: boolean;
  zoomed: boolean;
  stageRef: RefObject<HTMLElement>;
  imgRef: RefObject<HTMLElement>;
  prevId: string | null;
  nextId: string | null;
  openPreview(id: string): void;
  /** Closes the preview, the page going back into its thumbnail from this transform. */
  closeFrom(from: string): void;
  doc: Doc;
  cache?: ThumbnailCache;
  /** The stage's size (the neighbours are laid out beside the page). */
  stage: { stageW: number; stageH: number } | null;
}

/**
 * Moving between pages in the preview, like a photo gallery: a finger swipe sideways (the page
 * follows the finger and the one beside it slides in), the arrows (the same glide), and a pull down
 * to close. Nothing slides when the phone asks for less motion: the page simply changes.
 */
export function usePageSwipe(o: Options) {
  const swipe = useRef<{ x: number; y: number; id: number; t: number; sideways: boolean; down?: boolean } | null>(null);
  /** Dragged down to close: how far (px); the page follows the finger and the background clears. */
  const [drop, setDrop] = useState<{ dy: number; back: boolean }>({ dy: 0, back: false });
  /** The page moved sideways with the finger, and whether it is gliding on its own (after the finger lifts). */
  const [slide, setSlide] = useState({ dx: 0, gliding: false });
  const width = () => o.stageRef.current?.clientWidth || window.innerWidth;

  const onSwipeStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    const t = e.target as Element;
    // the page, its picture, or something added on it (in the preview that is part of the page)
    const onPage = t === e.currentTarget || t === o.imgRef.current || !!t.closest?.('.stamp.still, .mark-item.still');
    if (o.blocked || !e.isPrimary || !onPage) return;
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId, t: Date.now(), sideways: false };
  };
  const onSwipeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const sw = swipe.current;
    if (!sw || sw.id !== e.pointerId || slide.gliding) return;
    const dx = e.clientX - sw.x;
    const dy = e.clientY - sw.y;
    if (sw.down) return setDrop({ dy: Math.max(0, dy), back: false });
    if (!sw.sideways) {
      // straight down: the page is being pulled away to close
      if (dy > 12 && dy > Math.abs(dx) * 1.2 && motionOk()) {
        sw.down = true;
        return setDrop({ dy, back: false });
      }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      sw.sideways = true;
    }
    // no page that way: it gives only a little (rubber band)
    const room = (dx > 0 && !o.prevId) || (dx < 0 && !o.nextId) ? 0.3 : 1;
    setSlide({ dx: dx * room, gliding: false });
  };
  const onSwipeEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const sw = swipe.current;
    swipe.current = null;
    if (!sw || sw.id !== e.pointerId || (window.visualViewport?.scale ?? 1) > 1.01) return;
    const dx = e.clientX - sw.x;
    const dy = e.clientY - sw.y;
    if (sw.down) {
      const fast = dy / Math.max(1, Date.now() - sw.t) > 0.6;
      if (dy > DROP_PX || (fast && dy > 30)) {
        // let go far enough (or flicked): it goes back into its thumbnail from where the finger left it
        setDrop({ dy: 0, back: false });
        return o.closeFrom(dropTransform(dy));
      }
      setDrop({ dy: 0, back: true }); // not far enough: back up into place
      window.setTimeout(() => setDrop((v) => (v.dy === 0 ? { dy: 0, back: false } : v)), SLIDE_MS);
      return;
    }
    const w = width();
    const fast = Math.abs(dx) / Math.max(1, Date.now() - sw.t) > 0.5;
    const far = Math.abs(dx) >= SWIPE_PX && (fast || Math.abs(dx) > w * 0.22 || !sw.sideways);
    const to = far && Math.abs(dx) >= Math.abs(dy) * 1.5 ? (dx < 0 ? o.nextId : o.prevId) : null;
    if (!sw.sideways || !motionOk()) {
      setSlide({ dx: 0, gliding: false });
      if (to) o.openPreview(to);
      return;
    }
    if (!to) {
      setSlide({ dx: 0, gliding: true }); // not far enough: back into place
      window.setTimeout(() => setSlide((v) => (v.dx === 0 ? { dx: 0, gliding: false } : v)), SLIDE_MS);
      return;
    }
    // out it goes and the next one comes fully in; then that page is the one shown
    setSlide({ dx: dx < 0 ? -w - SLIDE_GAP : w + SLIDE_GAP, gliding: true });
    window.setTimeout(() => {
      o.openPreview(to);
      setSlide({ dx: 0, gliding: false });
    }, SLIDE_MS);
  };
  /** The finger was taken away by the browser: everything back into place. */
  const onSwipeCancel = () => {
    swipe.current = null;
    setDrop({ dy: 0, back: true });
    setSlide({ dx: 0, gliding: true });
  };
  /** A second finger: that is a zoom, not a swipe. */
  const stopForPinch = () => {
    swipe.current = null;
    setSlide({ dx: 0, gliding: false });
  };

  /**
   * The arrows (on the screen or the keyboard): the page slides out and the next one in, like a
   * swipe, instead of simply being swapped (at once when nothing should move).
   */
  const slideTo = (to: string | null, side: -1 | 1) => {
    if (!to || slide.gliding || slide.dx) return;
    if (!motionOk() || o.zoomed) return o.openPreview(to);
    const w = width();
    // first the neighbours are laid out beside it, then (next frame) everything glides over
    setSlide({ dx: 0, gliding: true });
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setSlide({ dx: -side * (w + SLIDE_GAP), gliding: true });
        window.setTimeout(() => {
          o.openPreview(to);
          setSlide({ dx: 0, gliding: false });
        }, SLIDE_MS);
      }),
    );
  };

  /** A page beside the shown one (its thumbnail), turned the way it is saved; only while sliding. */
  const neighbour = (id: string | null, side: -1 | 1) => {
    if (!id || (!slide.dx && !slide.gliding)) return null;
    const p = o.doc.pages.find((x) => x.id === id);
    const url = p && o.cache?.get(id);
    const angle = p ? effectiveRotation(p) + p.skewDeg : 0;
    const w = o.stage?.stageW ?? window.innerWidth;
    const h = o.stage?.stageH ?? window.innerHeight;
    const turned = Math.round(angle / 90) % 2 !== 0;
    return (
      <div className="preview-neighbour" style={{ left: side * (w + SLIDE_GAP) }} aria-hidden="true">
        {url && url.status === 'ready' && (
          <img
            src={url.url}
            alt=""
            style={{ width: turned ? h : w, height: turned ? w : h, transform: `translate(-50%, -50%) rotate(${angle}deg)` }}
          />
        )}
      </div>
    );
  };

  /** Where the page is while it is pulled down or slides sideways (nothing when it is at rest). */
  const slideStyle: CSSProperties | undefined =
    drop.dy || drop.back
      ? {
          transform: dropTransform(drop.dy),
          transition: drop.back ? `transform ${SLIDE_MS}ms cubic-bezier(0.3, 1.2, 0.5, 1)` : 'none',
        }
      : slide.dx || slide.gliding
        ? {
            transform: `translateX(${slide.dx}px)`,
            transition: slide.gliding ? `transform ${SLIDE_MS}ms cubic-bezier(0.2, 0.8, 0.3, 1)` : 'none',
          }
        : undefined;

  return { drop, slideStyle, onSwipeStart, onSwipeMove, onSwipeEnd, onSwipeCancel, stopForPinch, slideTo, neighbour };
}
