import { useEffect, useRef, useState } from 'react';
import { useAppStore } from './store';
import { strings } from './strings';

/** How long "✓ Gotowe · N stron" stays after the last page is checked (ms). */
const DONE_MS = 2000;

/**
 * While the pages are checked: a thin bar under the toolbar fills up and a small pill counts the
 * pages ("Sprawdzam strony · 3/12"); each checked page gets its own ✓ (PageThumb). At the end the bar
 * turns green and the pill says "✓ Gotowe · 12 stron", then both go by themselves. It lies over the
 * pages and never pushes them down.
 */
export function Progress() {
  const { phase, progress, preparing, error } = useAppStore();
  const analyzing = phase === 'analyzing';
  const [finished, setFinished] = useState<number | null>(null);
  const was = useRef(analyzing);
  const total = useRef(progress.total);
  if (analyzing) total.current = progress.total;

  useEffect(() => {
    const from = was.current;
    was.current = analyzing;
    if (analyzing) return setFinished(null);
    if (!from || phase === 'home' || error) return;
    setFinished(total.current);
    const t = window.setTimeout(() => setFinished(null), DONE_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyzing]);

  if (!analyzing && finished === null) return null;
  const { done } = progress;
  const all = analyzing ? progress.total : (finished ?? 0);
  const pct = analyzing ? (all ? (100 * done) / all : 0) : 100;
  return (
    <div
      className={analyzing ? 'progress' : 'progress done'}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={all}
      aria-valuenow={analyzing ? done : all}
    >
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="progress-pill" role="status">
        {analyzing ? (
          <span className="progress-spin" aria-hidden="true" />
        ) : (
          <span className="progress-ok" aria-hidden="true">
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
        )}
        <span className="progress-text">
          {analyzing ? (preparing ? strings.preparingRecognition : strings.analyzing(done, all)) : strings.analyzedAll(all)}
        </span>
      </span>
    </div>
  );
}
