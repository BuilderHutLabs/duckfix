import { useBackdropClose } from './backdrop';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { motionOk } from './motion';
import type { ScanFilter } from '../scan/enhance';
import { applyCanvasFilter } from '../imaging/filter';
import { paintPageItems } from '../edit/paint';
import { releaseCanvas, renderPage } from '../imaging/render';
import { effectiveRotation } from '../model/document';
import { useAppStore } from './store';
import { strings } from './strings';

const LOOKS: readonly ScanFilter[] = ['whiten', 'bw', 'color'];
/** Size of the pictures of each look (longest side, px): big enough for the before / after view. */
const PREVIEW_SIDE = 560;

/** The page drawn upright (its turn applied), so the before / after line stays straight. */
function upright(base: HTMLCanvasElement, turn: number): HTMLCanvasElement {
  const t = ((turn % 360) + 360) % 360;
  const c = document.createElement('canvas');
  const side = t === 90 || t === 270;
  c.width = side ? base.height : base.width;
  c.height = side ? base.width : base.height;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((t * Math.PI) / 180);
    ctx.drawImage(base, -base.width / 2, -base.height / 2);
  }
  return c;
}

/** The first chosen page in each look, as small pictures (none until they are drawn). */
function useLookPreviews(pageId: string | undefined, turn: number): Partial<Record<ScanFilter, string>> {
  const s = useAppStore();
  const page = s.doc.pages.find((p) => p.id === pageId);
  const [urls, setUrls] = useState<Partial<Record<ScanFilter, string>>>({});
  useEffect(() => {
    if (!page) return;
    let live = true;
    void (async () => {
      try {
        const source = s.getSource(page.source.fileId);
        if (!source) return;
        const raw = await renderPage(source, page.source, PREVIEW_SIDE);
        const base = upright(raw, turn);
        releaseCanvas(raw);
        const out: Partial<Record<ScanFilter, string>> = {};
        for (const f of LOOKS) {
          const c = document.createElement('canvas');
          c.width = base.width;
          c.height = base.height;
          const ctx = c.getContext('2d');
          ctx?.drawImage(base, 0, 0);
          applyCanvasFilter(c, f);
          // what was put on the page (a template's text, signatures) is not changed by the look: drawn on top
          if (ctx) await paintPageItems(ctx, page, c.width, c.height);
          out[f] = c.toDataURL('image/jpeg', 0.8);
          releaseCanvas(c);
        }
        releaseCanvas(base);
        if (live) setUrls(out);
      } catch {
        /* no pictures: the names and hints are enough */
      }
    })();
    return () => {
      live = false;
    };
    // drawn once per sheet, for the first chosen page
  }, [pageId]); // eslint-disable-line react-hooks/exhaustive-deps
  return urls;
}

/** "Filtr": Wybielony / Czarno-biały / Kolor for the chosen pages, with small pictures and the current look marked. */
export function FilterSheet({ ids }: { ids: string[] }) {
  const backdrop = useBackdropClose(() => s.closeFilterSheet());
  const s = useAppStore();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && s.closeFilterSheet();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s]);
  const chosen = s.doc.pages.filter((p) => ids.includes(p.id));
  const looksNow = new Set(chosen.map((p) => p.filter ?? 'color'));
  const current = looksNow.size === 1 ? [...looksNow][0] : null;
  const turn = chosen[0] ? effectiveRotation(chosen[0]) : 0;
  const previews = useLookPreviews(chosen[0]?.id, turn);
  // the "after" side: the look chosen now, or Wybielony while the pages are still in colour
  const after: ScanFilter = current && current !== 'color' ? current : 'whiten';
  const afterName = after === 'bw' ? strings.filterBw : strings.filterWhiten;
  const options: [ScanFilter, string, string][] = [
    ['whiten', strings.filterWhiten, strings.filterWhitenHint],
    ['bw', strings.filterBw, strings.filterBwHint],
    ['color', strings.filterColor, strings.filterColorHint],
  ];
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={strings.pageLook}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.pageLook}</h2>
        <p className="sheet-sub">{strings.pageLookCount(ids.length)}</p>
        <LookCompare before={previews.color} after={previews[after]} afterName={afterName} />
        {options.map(([f, label, hint]) => (
          <button
            key={f}
            type="button"
            className={current === f ? 'sheet-choice look-choice on' : 'sheet-choice look-choice'}
            aria-label={label}
            aria-pressed={current === f}
            onClick={() => s.setFilter(ids, f)}
          >
            <span className="look-pic" aria-hidden="true">
              {previews[f] && <img src={previews[f]} alt="" />}
            </span>
            <span className="look-text">
              <span className="sheet-option-label">{label}</span>
              <span className="sheet-option-hint">{hint}</span>
            </span>
            <span className="look-check" aria-hidden="true">
              {current === f ? '✓' : ''}
            </span>
          </button>
        ))}
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={() => s.closeFilterSheet()}>
            {strings.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Where the line starts, and where it glides to once the pictures are there (a hint that it moves). */
const HINT_FROM = 82;
const MIDDLE = 50;

/**
 * Before / after: the page in colour on the left, in the chosen look on the right, split by a line
 * the finger moves (or the arrow keys).
 */
function LookCompare({ before, after, afterName }: { before?: string; after?: string; afterName: string }) {
  const [pos, setPos] = useState(MIDDLE);
  const box = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const hinted = useRef(false);

  // the first time the pictures show, the line glides in from the right: it can be moved
  useEffect(() => {
    if (!before || !after || hinted.current || !motionOk()) return;
    hinted.current = true;
    const t0 = performance.now();
    let raf = 0;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 700);
      const ease = 1 - Math.pow(1 - k, 3);
      setPos(HINT_FROM + (MIDDLE - HINT_FROM) * ease);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [before, after]);

  const moveTo = (x: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r?.width) setPos(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100)));
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    held.current = true;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // a pointer the browser no longer tracks
    }
    moveTo(e.clientX);
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0;
    if (!d) return;
    e.preventDefault();
    setPos((p) => Math.min(100, Math.max(0, p + d)));
  };

  return (
    <div
      ref={box}
      className="look-compare no-sheet-drag"
      role="slider"
      tabIndex={0}
      aria-label={strings.lookCompare}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pos)}
      onPointerDown={onDown}
      onPointerMove={(e) => held.current && moveTo(e.clientX)}
      onPointerUp={() => (held.current = false)}
      onPointerCancel={() => (held.current = false)}
      onKeyDown={onKey}
    >
      {before ? <img className="look-compare-pic" src={before} alt="" draggable={false} /> : <span className="look-compare-blank" />}
      {after && before && (
        <img
          className="look-compare-pic look-compare-after"
          src={after}
          alt=""
          draggable={false}
          style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
        />
      )}
      {before && after && (
        <>
          <span className="look-compare-line" style={{ left: `${pos}%` }} aria-hidden="true">
            <span className="look-compare-knob">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 7l-5 5 5 5M15 7l5 5-5 5" />
              </svg>
            </span>
          </span>
          <span className="look-compare-tag left" aria-hidden="true">
            {strings.lookBefore}
          </span>
          <span className="look-compare-tag right" aria-hidden="true">
            {strings.lookAfter(afterName)}
          </span>
        </>
      )}
    </div>
  );
}
