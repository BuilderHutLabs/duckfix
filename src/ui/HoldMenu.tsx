import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackLayer } from './backStack';
import { canAnimate } from './motion';

/** Clicks on the shade this soon after it opened (or after the holding finger let go) are that finger's (ms). */
const CLICK_GUARD_MS = 450;
const AFTER_UP_MS = 350;

/** Whether a finger (or button) is down now: the menu opened by a hold waits for it to let go. */
let pointersDown = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => pointersDown++, true);
  const up = () => (pointersDown = Math.max(0, pointersDown - 1));
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  // never stuck on a lost "up": the next click starts the count again
  window.addEventListener('click', () => (pointersDown = 0), true);
}
/** Height of one row of the menu (px) and its width. */
const ROW_H = 50;
const MENU_W = 228;

export interface HoldItem {
  label: string;
  icon: ReactNode;
  run(): void;
  danger?: boolean;
  disabled?: boolean;
}

/**
 * The menu of something held a moment (a page, a document) or clicked with the right button: the
 * screen behind blurs, the thing comes up a little bigger in its place, and its actions show beside it.
 */
export function HoldMenu({
  rect,
  preview,
  scale = 1.15,
  label,
  items,
  previewClass = '',
  onClose,
}: {
  /** Where the held thing is on the screen. */
  rect: DOMRect;
  /** What is lifted (a page picture, a document card). */
  preview: ReactNode;
  scale?: number;
  label: string;
  items: HoldItem[];
  previewClass?: string;
  onClose(): void;
}) {
  useBackLayer(true, onClose);
  // the finger that held it is lifted over the shade: the click it makes when let go must not close
  // the menu, however long it was held
  const guardUntil = useRef(pointersDown > 0 ? Infinity : Date.now() + CLICK_GUARD_MS);
  useEffect(() => {
    if (guardUntil.current !== Infinity) return;
    const up = () => (guardUntil.current = Date.now() + AFTER_UP_MS);
    window.addEventListener('pointerup', up, { capture: true, once: true });
    window.addEventListener('pointercancel', up, { capture: true, once: true });
    return () => {
      window.removeEventListener('pointerup', up, { capture: true });
      window.removeEventListener('pointercancel', up, { capture: true });
    };
  }, []);
  const lifted = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useLayoutEffect(() => {
    if (canAnimate(lifted.current)) {
      lifted.current.animate([{ transform: `scale(${1 / scale})` }, { transform: 'scale(1)' }], {
        duration: 260,
        easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)',
      });
    }
    if (canAnimate(list.current)) {
      list.current.animate(
        [
          { opacity: 0, transform: 'scale(0.9)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.3, 1.3, 0.5, 1)' },
      );
    }
  }, [scale]);

  // the thing a little bigger in its place; the menu under it, or over it when there is no room below
  const w = rect.width * scale;
  const h = rect.height * scale;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left - (w - rect.width) / 2));
  const top = Math.max(8, rect.top - (h - rect.height) / 2);
  const menuH = items.length * ROW_H + 12;
  const below = top + h + 10 + menuH < window.innerHeight;
  const menuLeft = Math.max(8, Math.min(window.innerWidth - MENU_W, left));
  const menuStyle: CSSProperties = below ? { left: menuLeft, top: top + h + 10 } : { left: menuLeft, top: Math.max(8, top - menuH - 10) };
  const pick = (run: () => void) => () => {
    onClose();
    run();
  };

  return createPortal(
    <div
      className="page-menu"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={() => Date.now() > guardUntil.current && onClose()}
    >
      <div ref={lifted} className={`page-menu-page ${previewClass}`} style={{ left, top, width: w, height: h }} aria-hidden="true">
        {preview}
      </div>
      <div ref={list} className="page-menu-list" role="menu" style={menuStyle} onClick={(e) => e.stopPropagation()}>
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            className={it.danger ? 'danger' : undefined}
            disabled={it.disabled}
            onClick={pick(it.run)}
          >
            <span>{it.label}</span>
            {it.icon}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
