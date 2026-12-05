import type { CSSProperties } from 'react';
import { IconSparkle } from './icons';

/**
 * The sparkle of "the app does it by itself", playing once as it appears: the stars turn and grow,
 * three sparks fly out (the same as Auto in Prostuj). `delay` lines several of them up (ms).
 */
export function SparkleFx({ size, delay = 0 }: { size: number; delay?: number }) {
  return (
    <span className="sparkle-fx" style={{ '--fx-delay': `${delay}ms`, '--fx-r': `${Math.round(size * 0.85)}px` } as CSSProperties}>
      <IconSparkle size={size} />
      <i className="fx-spark a" />
      <i className="fx-spark b" />
      <i className="fx-spark c" />
    </span>
  );
}
