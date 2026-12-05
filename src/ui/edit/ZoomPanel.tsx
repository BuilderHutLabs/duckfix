import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { storageKey } from '../../config';
import { strings } from '../strings';
import { Icon } from './icons';

const KEY = storageKey('duckfix-zoom-panel');
const POS_KEY = storageKey('duckfix-zoom-panel-at');
const SIDE_KEY = storageKey('duckfix-zoom-panel-side');
/** A finger moving this far (px) drags the capsule instead of tapping its button. */
const DRAG_PX = 6;
/** Room kept between the capsule and the top / bottom of the page (px). */
const EDGE_PX = 8;
const MAG = 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.3-4.3';

type Side = 'left' | 'right';

const Line = ({ d, size = 18, width = 2 }: { d: string; size?: number; width?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode: remembered for now only
  }
};

/**
 * Zoom of the page (preview and Edytuj): a floating capsule with "+", the level and "−", "Dopasuj"
 * as a round button over it once zoomed in. A finger moves it up and down and throws it to the left
 * or right edge; it hides into a round lens. Where it is and whether it is hidden are remembered.
 */
export function ZoomPanel({ z, max, onIn, onOut, onFit }: { z: number; max: number; onIn(): void; onOut(): void; onFit(): void }) {
  const [open, setOpen] = useState(() => read(KEY) !== '0');
  /** Where it sits along the edge: its middle, as a fraction of the page area's height. */
  const [at, setAt] = useState(() => {
    const v = Number(read(POS_KEY));
    return v > 0 && v < 1 ? v : 0.5;
  });
  const [side, setSide] = useState<Side>(() => (read(SIDE_KEY) === 'left' ? 'left' : 'right'));
  /** While a finger drags it: how far it is moved sideways (px). */
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dock = useRef<HTMLDivElement>(null);

  /** The range the middle may take so the whole of it is seen (fractions of the area). */
  const range = (el: HTMLElement) => {
    const h = el.parentElement?.getBoundingClientRect().height ?? 0;
    if (!h) return { lo: 0, hi: 1 };
    const room = (el.offsetHeight / 2 + EDGE_PX) / h;
    return { lo: Math.min(room, 0.5), hi: Math.max(1 - room, 0.5) };
  };
  // a lens moved to the very edge opens into a taller capsule, or the window got smaller: back into view
  useLayoutEffect(() => {
    const fit = () => {
      const el = dock.current;
      if (!el) return;
      const { lo, hi } = range(el);
      setAt((v) => Math.min(hi, Math.max(lo, v)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open, z > 1]); // "Dopasuj" makes it taller too

  /** Drags it with a finger: up and down along the edge, and over to the other side; a tap stays a tap. */
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = dock.current;
    const area = el?.parentElement?.getBoundingClientRect();
    if (!el || !area?.height) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const from = at;
    let moving = false;
    let pos = from;
    let lastX = x0;
    const { lo, hi } = range(el);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const mx = ev.clientX - x0;
      const my = ev.clientY - y0;
      if (!moving && Math.hypot(mx, my) < DRAG_PX) return;
      if (!moving) {
        moving = true;
        setDragging(true);
        try {
          el.setPointerCapture?.(e.pointerId);
        } catch {
          // a pointer the browser no longer tracks
        }
      }
      lastX = ev.clientX;
      pos = Math.min(hi, Math.max(lo, from + my / area.height));
      setAt(pos);
      setDx(mx);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (!moving) return;
      // it lands on the edge of the half the finger let go in
      const next: Side = lastX - area.left < area.width / 2 ? 'left' : 'right';
      setSide(next);
      setDx(0);
      setDragging(false);
      // the click that follows the finger must not press the button under it
      const swallow = (c: Event) => c.stopPropagation();
      el.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 400);
      write(POS_KEY, String(Math.round(pos * 1000) / 1000));
      write(SIDE_KEY, next);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const show = (v: boolean) => {
    setOpen(v);
    write(KEY, v ? '1' : '0');
  };
  const level = `${Math.round(z * 100)}%`;
  const docked = (child: ReactNode) => (
    <div
      ref={dock}
      className={`zoom-dock ${side}${dragging ? ' dragging' : ''}`}
      style={{ top: `${Math.round(at * 1000) / 10}%`, ...(dx ? { translate: `${dx}px 0` } : {}) }}
      onPointerDown={onDown}
    >
      {child}
    </div>
  );

  if (!open) {
    return docked(
      <button type="button" className="zoom-lens" aria-label={strings.zoomShow} title={strings.zoomShow} onClick={() => show(true)}>
        <Line d={MAG} size={21} width={2.2} />
        {z > 1 && <span className="zoom-badge">{level}</span>}
      </button>,
    );
  }
  return docked(
    <>
      {z > 1 && (
        <button type="button" className="zoom-fit" aria-label={strings.zoomFit} title={strings.zoomFit} onClick={onFit}>
          <Icon name="fit" size={19} />
        </button>
      )}
      <div className="zoom-panel" role="group" aria-label={strings.zoomLevel}>
        <span className="zoom-grip" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <button type="button" aria-label={strings.zoomIn} title={strings.zoomIn} disabled={z >= max} onClick={onIn}>
          <Icon name="plus" size={20} />
        </button>
        <span className={z > 1 ? 'zoom-level on' : 'zoom-level'}>{level}</span>
        <button type="button" aria-label={strings.zoomOut} title={strings.zoomOut} disabled={z <= 1} onClick={onOut}>
          <Icon name="minus" size={20} />
        </button>
        <span className="zoom-sep" aria-hidden="true" />
        <button type="button" className="zoom-hide" aria-label={strings.zoomHide} title={strings.zoomHide} onClick={() => show(false)}>
          <Line d={side === 'right' ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} size={14} width={2.6} />
        </button>
      </div>
    </>,
  );
}
