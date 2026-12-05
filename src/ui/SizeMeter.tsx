import { useEffect, useState } from 'react';
import { formatSize } from '../i18n';
import { motionOk } from './motion';

/** How long the size counts down (ms). */
const COUNT_MS = 1100;

/**
 * "Kompresuj": the file's size counting down from before to after, with a bar that shrinks
 * and how much smaller it got.
 */
export function SizeMeter({ from, to }: { from: number; to: number }) {
  const [shown, setShown] = useState(() => (motionOk() ? from : to));
  useEffect(() => {
    if (!motionOk()) return setShown(to);
    const t0 = performance.now();
    let frame = 0;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / COUNT_MS);
      const ease = 1 - Math.pow(1 - k, 3);
      setShown(from + (to - from) * ease);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [from, to]);
  const less = from > 0 ? Math.round((1 - to / from) * 100) : 0;
  return (
    <div className="size-meter" aria-label={`${formatSize(from)} → ${formatSize(to)}`}>
      <div className="size-meter-row" aria-hidden="true">
        <span className="size-meter-from">{formatSize(from)}</span>
        <span className="size-meter-arrow">→</span>
        <strong className="size-meter-now">{formatSize(shown)}</strong>
        {less > 0 && <span className="size-meter-less">−{less}%</span>}
      </div>
      <div className="size-meter-bar" aria-hidden="true">
        <span style={{ width: `${from > 0 ? Math.max(2, (shown / from) * 100) : 100}%` }} />
      </div>
    </div>
  );
}
