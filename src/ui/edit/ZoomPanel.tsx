import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { storageKey } from '../../config';
import { strings } from '../strings';
import { Icon } from './icons';

const KEY = storageKey('duckfix-zoom-panel');
const POS_KEY = storageKey('duckfix-zoom-panel-at');
/** A finger moving this far (px) drags the panel instead of tapping its button. */
const DRAG_PX = 6;
/** Room kept between the panel and the top / bottom of the page (px). */
const EDGE_PX = 8;
const MAG = 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.3-4.3';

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

/**
 * Zoom of the page (preview and Edytuj) at the right edge: "+", the level, "−" and "Dopasuj" in a
 * column, hidden into a small handle with a magnifier. Whether it is hidden is remembered.
 */
export function ZoomPanel({ z, max, onIn, onOut, onFit }: { z: number; max: number; onIn(): void; onOut(): void; onFit(): void }) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== '0';
    } catch {
      return true;
    }
  });
  /** Where the panel sits along the edge: its middle, as a fraction of the page area's height. */
  const [at, setAt] = useState(() => {
    try {
      const v = Number(localStorage.getItem(POS_KEY));
      return v > 0 && v < 1 ? v : 0.5;
    } catch {
      return 0.5;
    }
  });
  const dock = useRef<HTMLDivElement>(null);
  /** The range the middle of the panel may take so the whole of it is seen (fractions of the area). */
  const range = (el: HTMLElement) => {
    const h = el.parentElement?.getBoundingClientRect().height ?? 0;
    if (!h) return { lo: 0, hi: 1 };
    const room = (el.offsetHeight / 2 + EDGE_PX) / h;
    return { lo: Math.min(room, 0.5), hi: Math.max(1 - room, 0.5) };
  };
  // a handle moved to the very edge opens into a taller panel, or the window got smaller: back into view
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
  }, [open, z > 1]); // "Dopasuj" makes the panel taller too
  /** Drags the panel up and down with a finger; a tap without moving stays a tap on its button. */
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = dock.current;
    const area = el?.parentElement?.getBoundingClientRect();
    if (!el || !area?.height) return;
    const y0 = e.clientY;
    const from = at;
    let moving = false;
    let pos = from;
    const { lo, hi } = range(el);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const dy = ev.clientY - y0;
      if (!moving && Math.abs(dy) < DRAG_PX) return;
      if (!moving) {
        moving = true;
        try {
          el.setPointerCapture?.(e.pointerId);
        } catch {
          // a pointer the browser no longer tracks
        }
      }
      pos = Math.min(hi, Math.max(lo, from + dy / area.height));
      setAt(pos);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (!moving) return;
      // the click that follows the finger must not press the button under it
      const swallow = (c: Event) => c.stopPropagation();
      el.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 400);
      try {
        localStorage.setItem(POS_KEY, String(Math.round(pos * 1000) / 1000));
      } catch {
        // private mode
      }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const docked = (child: ReactNode) => (
    <div ref={dock} className="zoom-dock" style={{ top: `${Math.round(at * 1000) / 10}%` }} onPointerDown={onDown}>
      {child}
    </div>
  );
  const show = (v: boolean) => {
    setOpen(v);
    try {
      localStorage.setItem(KEY, v ? '1' : '0');
    } catch {
      // private mode: remembered for now only
    }
  };
  if (!open) {
    return docked(
      <button type="button" className="zoom-handle" aria-label={strings.zoomShow} title={strings.zoomShow} onClick={() => show(true)}>
        <Line d={MAG} size={17} />
        {z > 1 ? <span className="zoom-handle-level">{Math.round(z * 100)}%</span> : <Line d="M15 6l-6 6 6 6" size={12} width={2.6} />}
      </button>,
    );
  }
  return docked(
    <div className="zoom-panel" role="group" aria-label={strings.zoomLevel}>
      <button type="button" className="zoom-hide" aria-label={strings.zoomHide} title={strings.zoomHide} onClick={() => show(false)}>
        <Line d="M9 6l6 6-6 6" size={14} width={2.6} />
      </button>
      <button type="button" aria-label={strings.zoomIn} title={strings.zoomIn} disabled={z >= max} onClick={onIn}>
        <Icon name="plus" size={20} />
      </button>
      <span className="zoom-level">{Math.round(z * 100)}%</span>
      <button type="button" aria-label={strings.zoomOut} title={strings.zoomOut} disabled={z <= 1} onClick={onOut}>
        <Icon name="minus" size={20} />
      </button>
      {z > 1 && (
        <>
          <span className="zoom-sep" aria-hidden="true" />
          <button type="button" aria-label={strings.zoomFit} title={strings.zoomFit} onClick={onFit}>
            <Icon name="fit" size={19} />
          </button>
        </>
      )}
      <span className="zoom-grip" aria-hidden="true" />
    </div>,
  );
}
