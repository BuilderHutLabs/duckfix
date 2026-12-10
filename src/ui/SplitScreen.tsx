import { useEffect, useState } from 'react';
import { effectiveRotation, type Page } from '../model/document';
import { useAppStore } from './store';
import { strings } from './strings';
import { createThumbnailCache, type ThumbnailCache } from './thumbnails';
import { useThumb } from './useThumb';
import { useBackLayer } from './backStack';
import { cutsFor, partsOf, type SplitMode } from './splitParts';

/** One colour per part, in turn: the app's own accent first, then clearly different ones. */
const PART_COLORS = ['var(--accent)', '#2f80ed', '#2b9a66', '#9b51e0', '#d6336c', '#0c8599'];
const partColor = (n: number) => PART_COLORS[n % PART_COLORS.length];

const Scissors = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="6" cy="6" r="3" />
    <circle cx="6" cy="18" r="3" />
    <path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12" />
  </svg>
);

function SplitThumb({ page, number, part, cache }: { page: Page; number: number; part: number | null; cache: ThumbnailCache }) {
  const s = useAppStore();
  const thumb = useThumb(cache, page, s.sources.get(page.source.fileId));
  return (
    // not cut yet (part null): a plain page, no colour and no part number
    <div
      className={part === null ? 'thumb split-thumb whole' : 'thumb split-thumb'}
      style={part === null ? undefined : { ['--c' as string]: partColor(part) }}
    >
      <div className="thumb-box">
        {thumb?.status === 'ready' ? (
          <img
            className="thumb-frame"
            src={thumb.url}
            alt=""
            draggable={false}
            style={{ transform: `rotate(${effectiveRotation(page)}deg)` }}
          />
        ) : (
          <div className="thumb-pending" />
        )}
      </div>
      <span className="thumb-number" aria-hidden="true">
        {number}
      </span>
      {part !== null && (
        <span className="split-part-tag" aria-hidden="true">
          {part + 1}
        </span>
      )}
    </div>
  );
}

/**
 * "Podziel": the pages as in the editor, with scissors between them. A tap cuts there (or undoes it);
 * "Co stronę" and "Co N stron" set the cuts at once. The button opens the save sheet for the parts.
 */
export function SplitScreen() {
  const s = useAppStore();
  const [cache] = useState(() => createThumbnailCache());
  const [mode, setMode] = useState<SplitMode>('cuts');
  const [chosen, setChosen] = useState<Set<number>>(() => new Set());
  const [every, setEvery] = useState(2);
  useEffect(() => () => cache.clear(), [cache]);
  useEffect(() => cache.retain(new Set(s.doc.pages.map((p) => p.id))), [cache, s.doc]);
  useBackLayer(true, s.endTool);
  // Esc on a computer closes it, as the ✕ (a sheet over it closes itself first)
  const endTool = s.endTool;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.sheet-backdrop')) return;
      endTool();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [endTool]);

  const pages = s.doc.pages;
  const n = pages.length;
  const cuts = cutsFor(mode, n, chosen, every);
  const parts = partsOf(
    pages.map((_, i) => i),
    cuts,
  );
  const partAt = new Map(parts.flatMap((part, k) => part.map((i) => [i, k] as const)));
  const ranges = parts.map((part) => (part.length === 1 ? `${part[0] + 1}` : `${part[0] + 1}–${part[part.length - 1] + 1}`));
  const ready = parts.length >= 2;

  /** A scissors tap: from the cuts shown now, this one turned on or off. */
  const toggle = (i: number) => {
    const next = new Set(cuts);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setChosen(next);
    setMode('cuts');
  };

  return (
    <section className="split-screen" aria-label={strings.splitTitle}>
      <header className="toolbar">
        <button type="button" className="btn btn-icon" aria-label={strings.close} title={strings.close} onClick={() => s.endTool()}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <h1 className="toolbar-title">{strings.splitTitle}</h1>
        <span className="toolbar-spacer" />
      </header>
      {n < 2 ? (
        <p className="tool-lead">{strings.splitOnePage}</p>
      ) : (
        <>
          <div className="segmented split-modes" role="group" aria-label={strings.splitModes}>
            {(
              [
                ['each', strings.splitModeEach],
                ['cuts', strings.splitModeCuts],
                ['every', strings.splitModeEvery],
              ] as const
            ).map(([v, label]) => (
              <button key={v} type="button" aria-pressed={mode === v} onClick={() => setMode(v)}>
                {label}
              </button>
            ))}
          </div>
          {mode === 'every' ? (
            <div className="split-every">
              <button
                type="button"
                className="btn btn-icon"
                aria-label={strings.splitFewer}
                disabled={every <= 2}
                onClick={() => setEvery(every - 1)}
              >
                −
              </button>
              <span>{strings.splitEvery(every)}</span>
              <button
                type="button"
                className="btn btn-icon"
                aria-label={strings.splitMore}
                disabled={every >= n - 1}
                onClick={() => setEvery(every + 1)}
              >
                +
              </button>
            </div>
          ) : (
            <p className="tool-lead split-tip">
              <span className="split-tip-icon">
                <Scissors />
              </span>
              {strings.splitTip}
            </p>
          )}
        </>
      )}
      <main className="grid-wrap split-grid">
        <div className="grid">
          {pages.map((page, i) => (
            <div className="cell" key={page.id}>
              {i > 0 && (
                <button
                  type="button"
                  className={cuts.has(i) ? 'insert-btn split-cut on' : 'insert-btn split-cut'}
                  aria-label={strings.splitCut(i + 1)}
                  aria-pressed={cuts.has(i)}
                  onClick={() => toggle(i)}
                >
                  <span>
                    <Scissors />
                  </span>
                </button>
              )}
              <SplitThumb page={page} number={i + 1} part={ready ? (partAt.get(i) ?? 0) : null} cache={cache} />
            </div>
          ))}
        </div>
      </main>
      <footer className="action-bar tool-bar">
        {ready && (
          <div className="split-chips">
            {ranges.map((r, k) => (
              <span key={r} className="split-chip" style={{ ['--c' as string]: partColor(k) }}>
                {r}
              </span>
            ))}
          </div>
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!ready || s.busy !== null}
          onClick={() => s.splitInto(parts.map((part) => part.map((i) => pages[i].id)))}
        >
          {ready ? strings.splitGoN(parts.length) : strings.splitPickCuts}
        </button>
      </footer>
    </section>
  );
}
