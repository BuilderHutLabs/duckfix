import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useBackLayer } from './backStack';
import { IconDuplicate, IconLook, IconRotate, IconTrash } from './icons';
import { strings } from './strings';
import { canAnimate } from './motion';

/** Clicks on the shade this soon after it opened come from the finger that held the page (ms). */
const CLICK_GUARD_MS = 450;

/**
 * The menu of a page held a moment (or clicked with the right button): the screen behind blurs,
 * the page comes up a little bigger, and its actions show beside it.
 */
export function PageMenu({
  rect,
  src,
  canRemove,
  onRotate,
  onDuplicate,
  onLook,
  onRemove,
  onClose,
}: {
  /** Where the page's thumbnail is on the screen. */
  rect: DOMRect;
  /** Its picture (empty while it is still being made). */
  src: string | null;
  canRemove: boolean;
  onRotate(): void;
  onDuplicate(): void;
  onLook(): void;
  onRemove(): void;
  onClose(): void;
}) {
  useBackLayer(true, onClose);
  // the finger that held the page is lifted over the shade: that click must not close the menu
  const openedAt = useRef(Date.now());
  const page = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useLayoutEffect(() => {
    if (canAnimate(page.current)) {
      page.current.animate([{ transform: 'scale(0.87)' }, { transform: 'scale(1)' }], {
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
        {
          duration: 220,
          easing: 'cubic-bezier(0.3, 1.3, 0.5, 1)',
        },
      );
    }
  }, []);

  // the page a little bigger in its place; the menu under it, or over it when there is no room below
  const k = 1.15;
  const w = rect.width * k;
  const h = rect.height * k;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left - (w - rect.width) / 2));
  const top = Math.max(8, rect.top - (h - rect.height) / 2);
  const menuH = 4 * 50 + 12;
  const below = top + h + 10 + menuH < window.innerHeight;
  const menuLeft = Math.max(8, Math.min(window.innerWidth - 228, left));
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
      aria-label={strings.pageMenu}
      onClick={() => Date.now() - openedAt.current > CLICK_GUARD_MS && onClose()}
    >
      <div ref={page} className="page-menu-page" style={{ left, top, width: w, height: h }} aria-hidden="true">
        {src && <img src={src} alt="" />}
      </div>
      <div ref={list} className="page-menu-list" role="menu" style={menuStyle} onClick={(e) => e.stopPropagation()}>
        <button type="button" role="menuitem" onClick={pick(onRotate)}>
          <span>{strings.rotate}</span>
          <IconRotate size={20} />
        </button>
        <button type="button" role="menuitem" onClick={pick(onDuplicate)}>
          <span>{strings.duplicate}</span>
          <IconDuplicate size={20} />
        </button>
        <button type="button" role="menuitem" onClick={pick(onLook)}>
          <span>{strings.pageLook}</span>
          <IconLook size={20} />
        </button>
        <button type="button" role="menuitem" className="danger" disabled={!canRemove} onClick={pick(onRemove)}>
          <span>{strings.remove}</span>
          <IconTrash size={20} />
        </button>
      </div>
    </div>,
    document.body,
  );
}
