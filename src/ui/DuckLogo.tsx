import { useEffect, useRef, useState } from 'react';
import { motionOk } from './motion';
import { strings } from './strings';

/** How far the eye looks toward a tap (in the drawing's units) and how long it keeps looking (ms). */
const LOOK = 1.3;
const LOOK_MS = 1600;

/** How long one quack (two beak claps + the bubble) lasts; matches the CSS animations. */
export const QUACK_MS = 2600;

/** The duck artwork (same shapes as scripts/make-icons.mjs), with the beak in two halves. */
export function DuckArt({ size = 96 }: { size?: number }) {
  return (
    <svg className="duck-svg" viewBox="0 0 100 100" width={size} height={size}>
      <rect width="100" height="100" rx="22" fill="#fff8e1" />
      <g transform="translate(50 50) scale(0.8) translate(-52.5 -52)">
        {/* the tail wags after a quack, hinged where it meets the body (x 24, y 56) */}
        <path className="duck-tail" d="M24 56 L7 40 L14 66 Z" fill="#ffd60a" />
        <ellipse cx="46" cy="64" rx="33" ry="22" fill="#ffd60a" />
        <ellipse cx="68" cy="37" rx="19" ry="19" fill="#ffd60a" />
        {/* beak: two halves hinged near the head (x 78, y 42) */}
        <g transform="rotate(7 88 42)">
          <path className="duck-beak-lower" d="M77.5 42 A10.5 5.5 0 0 0 98.5 42 Z" fill="#e88a00" />
          <path className="duck-beak-upper" d="M77.5 42 A10.5 5.5 0 0 1 98.5 42 Z" fill="#ff9f0a" />
        </g>
        <ellipse cx="42" cy="65" rx="16" ry="10" transform="rotate(-14.3 42 65)" fill="#f2b900" />
        {/* the eye blinks (outer group) and looks around (inner group) on the start screen */}
        <g className="duck-eye">
          <g className="duck-pupil">
            <circle cx="73" cy="32" r="3.4" fill="#1c1c1e" />
            <circle cx="74.1" cy="30.9" r="1.1" fill="#fff" />
          </g>
        </g>
      </g>
    </svg>
  );
}

/**
 * The app icon drawn as SVG (same shapes as scripts/make-icons.mjs) so the beak can move.
 * The lower half of the beak opens twice and a "Kwa kwa!" bubble pops out. Tap to quack again.
 */
export function DuckLogo({ autoplay, delayMs = 0 }: { autoplay: boolean; delayMs?: number }) {
  // `round` changes on every quack so the CSS animations restart from the beginning
  const [round, setRound] = useState(autoplay && delayMs === 0 ? 1 : 0);

  // a delayed start (after the launch splash)
  useEffect(() => {
    if (!autoplay || delayMs === 0) return;
    const t = setTimeout(() => setRound((r) => r || 1), delayMs);
    return () => clearTimeout(t);
  }, [autoplay, delayMs]);
  const quacking = round > 0;

  useEffect(() => {
    if (!quacking) return;
    const t = setTimeout(() => setRound(0), QUACK_MS);
    return () => clearTimeout(t);
  }, [round, quacking]);

  // the eye looks toward a tap elsewhere on the screen, then back ahead
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!motionOk()) return;
    let back = 0;
    const look = (e: PointerEvent) => {
      const d = el.current;
      if (!d) return;
      const r = d.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy) || 1;
      d.style.setProperty('--lx', `${(dx / len) * LOOK}px`);
      d.style.setProperty('--ly', `${(dy / len) * LOOK}px`);
      window.clearTimeout(back);
      back = window.setTimeout(() => {
        d.style.removeProperty('--lx');
        d.style.removeProperty('--ly');
      }, LOOK_MS);
    };
    document.addEventListener('pointerdown', look, true);
    return () => {
      document.removeEventListener('pointerdown', look, true);
      window.clearTimeout(back);
    };
  }, []);

  return (
    <div
      ref={el}
      // after the splash the duck has just landed here: quack without popping in again
      // tapped again: a hop instead of popping in
      className={['duck', quacking && 'quacking', quacking && round === 1 && delayMs > 0 && 'landed', round > 1 && 'again']
        .filter(Boolean)
        .join(' ')}
      key={round}
      aria-hidden="true"
      onClick={() => setRound((r) => r + 1)}
    >
      <DuckArt />
      {quacking && <span className="duck-bubble">{strings.quack}</span>}
    </div>
  );
}
