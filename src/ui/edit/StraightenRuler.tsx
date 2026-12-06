import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { currentLanguage } from '../../i18n';
import { strings } from '../strings';
import { buzz } from '../motion';

/** Pixels of the scale per degree. */
const PPD = 14;
/** One tap on ‹ ›, and the scale's step (degrees). */
const STEP = 0.1;
/** Closer than this to 0° the scale stops at 0° (degrees). */
const SNAP = 0.25;

const round = (v: number) => Math.round(v * 10) / 10;
const PATHS = {
  zero: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  auto: 'M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8zM19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z',
  less: 'M15 6l-6 6 6 6',
  more: 'M9 6l6 6-6 6',
};
const Line = ({ d, size = 16 }: { d: string; size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.3}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

/** "+2,4°", "−1,7°", "0,0°" in the app's language. */
export function angleText(v: number): string {
  v = Math.round(v * 10) / 10;
  const n = Math.abs(v).toLocaleString(currentLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${v > 0.04 ? '+' : v < -0.04 ? '−' : ''}${n}°`;
}

/**
 * "Prostuj": the angle on a scale moved by a finger under a fixed pointer (like the photo editors of
 * phones), stopping at 0° with a short buzz; ‹ › for 0.1°, 0° back to the start, Auto straightens by itself.
 */
export function StraightenRuler({
  value,
  min,
  max,
  onChange,
  onAuto,
  onZero,
}: {
  value: number;
  min: number;
  max: number;
  onChange(v: number): void;
  /** Straighten by itself (missing: the page cannot be read). */
  onAuto?(): void;
  /** "0°" with motion: the angle glides back (missing: it jumps). */
  onZero?(): void;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  /** `snap`: a finger on the scale stops at 0° when it passes close; the arrows step by 0.1° freely. */
  const set = (v: number, snap = false) => {
    let next = round(clamp(v));
    if (snap && Math.abs(next) < SNAP) next = 0;
    if (next === 0 && value !== 0) buzz(8);
    if (next !== value) onChange(next);
  };
  const drag = useRef<{ id: number; x: number; from: number } | null>(null);
  /** Each tap on Auto plays its sparkle again. */
  const [sparks, setSparks] = useState(0);
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = { id: e.pointerId, x: e.clientX, from: value };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // a pointer the browser no longer tracks
    }
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    // the scale follows the finger: moved to the left, the numbers to the right come under the pointer
    set(d.from - (e.clientX - d.x) / PPD, true);
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };

  const ticks = [];
  for (let i = Math.round(min * 2); i <= Math.round(max * 2); i++) {
    const v = i / 2;
    const big = i % 10 === 0;
    const mid = !big && i % 2 === 0;
    ticks.push(
      <i key={i} className={`ruler-tick${big ? ' big' : mid ? ' mid' : ''}${v === 0 ? ' zero' : ''}`} style={{ left: v * PPD }}>
        {big && <b>{v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0'}°</b>}
      </i>,
    );
  }

  return (
    <div className="straighten-ruler">
      <div className="ruler-head">
        <button
          type="button"
          className="ruler-chip"
          aria-label={strings.straightenZero}
          disabled={value === 0}
          onClick={() => (onZero ? onZero() : set(0))}
        >
          <Line d={PATHS.zero} />
          0°
        </button>
        <span className="ruler-value" aria-hidden="true">
          {angleText(value)}
        </span>
        {onAuto ? (
          <button
            type="button"
            className={sparks ? 'ruler-chip auto play' : 'ruler-chip auto'}
            aria-label={strings.straightenAuto}
            onClick={() => {
              setSparks((n) => n + 1);
              onAuto();
            }}
          >
            <span key={sparks} className="ruler-auto-icon" aria-hidden="true">
              <Line d={PATHS.auto} />
              <i className="auto-spark a" />
              <i className="auto-spark b" />
              <i className="auto-spark c" />
            </span>
            Auto
          </button>
        ) : (
          <span className="ruler-chip-room" />
        )}
      </div>
      <div className="ruler-row">
        <button
          type="button"
          className="ruler-step"
          aria-label={strings.straightenLess}
          disabled={value <= min}
          onClick={() => set(value - STEP)}
        >
          <Line d={PATHS.less} size={18} />
        </button>
        <div className="ruler" aria-hidden="true" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="ruler-scale" style={{ transform: `translateX(${-value * PPD}px)` }}>
            {ticks}
          </div>
          <span className="ruler-pointer" />
        </div>
        <button
          type="button"
          className="ruler-step"
          aria-label={strings.straightenMore}
          disabled={value >= max}
          onClick={() => set(value + STEP)}
        >
          <Line d={PATHS.more} size={18} />
        </button>
      </div>
      {/* the same angle for the keyboard and screen readers */}
      <input
        className="visually-hidden"
        type="range"
        min={min}
        max={max}
        step={STEP}
        value={value}
        aria-label={strings.straightenAngle}
        aria-valuetext={angleText(value)}
        onChange={(e) => onChange(round(Number(e.target.value)))}
      />
    </div>
  );
}
