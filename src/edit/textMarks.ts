import type { HighlightColor, InkColor, Mark } from '../model/document';
import type { FixLine } from './fixText';

/** "Na tekście": the three ways of marking real words. */
export type TextMarkKind = 'highlight' | 'underline' | 'strike';

export interface WordAt {
  line: number;
  /** Word box in page fractions. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The words of a page in reading order, each with its line. */
export function readingWords(lines: FixLine[]): WordAt[] {
  return lines.flatMap((l, line) => l.words.map((w) => ({ line, x: w.x, y: w.y, w: w.w, h: w.h })));
}

/** The word under (or nearest to) a point; `aspect` = page height / width, so distances are real. */
export function wordAt(words: WordAt[], p: { x: number; y: number }, aspect: number): number {
  let best = -1;
  let bestD = Infinity;
  words.forEach((w, i) => {
    const dx = p.x < w.x ? w.x - p.x : p.x > w.x + w.w ? p.x - w.x - w.w : 0;
    const dy = (p.y < w.y ? w.y - p.y : p.y > w.y + w.h ? p.y - w.y - w.h : 0) * aspect;
    // a line above or below counts more than a word beside: the finger follows a line
    const d = Math.hypot(dx, dy * 2.5);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** One box per line over the words from `a` to `b` (either order), in reading order. */
export function selectedRuns(words: WordAt[], a: number, b: number): Array<{ x: number; y: number; w: number; h: number }> {
  if (a < 0 || b < 0) return [];
  const [i0, i1] = a <= b ? [a, b] : [b, a];
  const runs = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();
  for (let i = i0; i <= i1; i++) {
    const w = words[i];
    const r = runs.get(w.line);
    if (!r) runs.set(w.line, { x0: w.x, y0: w.y, x1: w.x + w.w, y1: w.y + w.h });
    else {
      r.x0 = Math.min(r.x0, w.x);
      r.y0 = Math.min(r.y0, w.y);
      r.x1 = Math.max(r.x1, w.x + w.w);
      r.y1 = Math.max(r.y1, w.y + w.h);
    }
  }
  return [...runs.values()].map((r) => ({ x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0 }));
}

/**
 * The marks for the chosen words: a highlighter band as tall as the letters, a line under them, or a
 * line through their middle. `aspect` = page height / width (the band's thickness is kept in page
 * widths, like every stroke).
 */
export function textMarks(
  runs: Array<{ x: number; y: number; w: number; h: number }>,
  kind: TextMarkKind,
  color: { highlight: HighlightColor; ink: InkColor },
  aspect: number,
): Mark[] {
  return runs.map((r): Mark => {
    const id = crypto.randomUUID();
    const pad = r.h * 0.12;
    if (kind === 'highlight') {
      const cy = r.y + r.h / 2;
      return {
        id,
        kind: 'highlight',
        color: color.highlight,
        points: [r.x - pad / aspect / 2, cy, r.x + r.w + pad / aspect / 2, cy],
        thick: (r.h + pad) * aspect,
      };
    }
    const y = kind === 'underline' ? Math.min(1, r.y + r.h + pad * 0.4) : r.y + r.h * 0.55;
    return { id, kind: 'pen', color: color.ink, points: [r.x, y, r.x + r.w, y] };
  });
}
