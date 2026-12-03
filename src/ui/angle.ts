import { useRef } from 'react';

/**
 * The angle to show for `target`, kept continuous: 270° → 0° goes on to 360° (one quarter turn
 * forward), not back by three. A new `key` (another page) starts afresh, so nothing spins.
 */
export function continuousAngle(s: { angle: number | null; key: unknown }, target: number, key: unknown): number {
  if (s.angle === null || s.key !== key) s.angle = target;
  else s.angle += ((((target - s.angle) % 360) + 540) % 360) - 180;
  s.key = key;
  return s.angle;
}

/** continuousAngle for a component. */
export function useContinuousAngle(target: number, key: unknown = null): number {
  const s = useRef<{ angle: number | null; key: unknown }>({ angle: null, key });
  return continuousAngle(s.current, target, key);
}
