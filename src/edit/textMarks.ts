import type { HighlightColor, InkColor, Mark } from '../model/document';
import { letterWidth, type FixLine } from './fixText';
import { LINE_DEFAULT, levelFrac } from './draw';

/** "Na tekście": the three ways of marking real words. */
export type TextMarkKind = 'highlight' | 'underline' | 'strike';

export interface WordAt {
  line: number;
  /** Word box in page fractions. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** What the word says ("Skreśl", "Kółko": the pieces of "Pan/Pani"). */
  text?: string;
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
  /** "Grubość" of an underline or a strike-through. */
  lw?: number,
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
    return { id, kind: 'pen', color: color.ink, points: [r.x, y, r.x + r.w, y], ...(lw ? { lw } : {}) };
  });
}

/** "Skreśl" and "Kółko" in Znaki: the two marks put on a word of a form with a tap. */
export type WordMarkKind = 'strike' | 'circle';

/** Marks around a word piece that are not part of it: "Pani*" is struck as "Pani", "(TAK)" circled as "TAK". */
const EDGE = /[*.,;:()[\]"„”'‚!?]/u;

/**
 * The words of a form as "Skreśl" and "Kółko" see them: "Pan/Pani*" is two words, "Pan" and "Pani"
 * (the slash and the star are not part of either), so one tap strikes only the needless one. A piece
 * gets its share of the word's box by how wide its letters are.
 */
export function formWords(lines: FixLine[]): WordAt[] {
  const out: WordAt[] = [];
  lines.forEach((l, line) => {
    for (const w of l.words) {
      const chars = [...w.text];
      const widths = chars.map(letterWidth);
      const total = widths.reduce((a, b) => a + b, 0) || 1;
      let i = 0;
      while (i < chars.length) {
        let j = i;
        while (j < chars.length && chars[j] !== '/') j++;
        // [i, j) is one piece; leave out the marks at its edges
        let a = i;
        let b = j;
        while (a < b && EDGE.test(chars[a])) a++;
        while (b > a && EDGE.test(chars[b - 1])) b--;
        const text = chars.slice(a, b).join('');
        if (/[\p{L}\p{N}]/u.test(text)) {
          const before = widths.slice(0, a).reduce((s, x) => s + x, 0);
          const own = widths.slice(a, b).reduce((s, x) => s + x, 0);
          out.push({ line, x: w.x + (w.w * before) / total, y: w.y, w: (w.w * own) / total, h: w.h, text });
        }
        i = j + 1;
      }
    }
  });
  return out;
}

/** How far from a word a tap still means it, in page widths (about a fingertip on a phone). */
const REACH = 0.05;

/** The word a tap means, or -1 when the finger is away from every word. `aspect` = page height / width. */
export function nearWord(words: WordAt[], p: { x: number; y: number }, aspect: number): number {
  const i = wordAt(words, p, aspect);
  if (i < 0) return -1;
  const w = words[i];
  const dx = p.x < w.x ? w.x - p.x : p.x > w.x + w.w ? p.x - w.x - w.w : 0;
  const dy = (p.y < w.y ? w.y - p.y : p.y > w.y + w.h ? p.y - w.y - w.h : 0) * aspect;
  return Math.hypot(dx, dy) <= REACH ? i : -1;
}

/** "Skreśl": a line through the middle of each run of words, ending inside it (a pen line has round ends). */
export function strikeMarks(runs: Array<{ x: number; y: number; w: number; h: number }>, ink: InkColor, lw: number = LINE_DEFAULT): Mark[] {
  return runs.map((r): Mark => {
    const y = r.y + r.h * 0.55;
    const end = Math.min(levelFrac(lw) / 2, r.w / 4);
    return { id: crypto.randomUUID(), kind: 'pen', color: ink, points: [r.x + end, y, r.x + r.w - end, y], lw };
  });
}

/** "Kółko": a snug oval around each run of words, in ink. `aspect` = page height / width. */
export function circleMarks(
  runs: Array<{ x: number; y: number; w: number; h: number }>,
  ink: InkColor,
  aspect: number,
  lw: number = LINE_DEFAULT,
): Mark[] {
  return runs.map((r): Mark => {
    // the oval passes outside the word's corners: a little wider than the word and half again as tall
    const padX = r.w * 0.12 + r.h * aspect * 0.35;
    const padY = r.h * 0.55;
    return { id: crypto.randomUUID(), kind: 'ellipse', color: ink, x: r.x - padX, y: r.y - padY, w: r.w + padX * 2, h: r.h + padY * 2, lw };
  });
}

/** A tap away from any word (or a page with no text): a short line or a small oval where the finger is. */
export function wordMarkAt(kind: WordMarkKind, p: { x: number; y: number }, ink: InkColor, lw: number = LINE_DEFAULT): Mark {
  const id = crypto.randomUUID();
  if (kind === 'strike') return { id, kind: 'pen', color: ink, points: [p.x - 0.05, p.y, p.x + 0.05, p.y], lw };
  const w = 0.1;
  const h = 0.026;
  return { id, kind: 'ellipse', color: ink, x: p.x - w / 2, y: p.y - h / 2, w, h, lw };
}

/**
 * "Zetka": an empty part of a form crossed out with a Z, so nothing can be written in later. One pen
 * line along the top, across, and along the bottom of the dragged box (moved, recoloured, rubbed out
 * like any line).
 */
export function zMark(
  box: { x: number; y: number; w: number; h: number },
  ink: InkColor,
  id: string = crypto.randomUUID(),
  lw: number = LINE_DEFAULT,
): Mark {
  const { x, y, w, h } = box;
  return { id, kind: 'pen', color: ink, points: [x, y, x + w, y, x, y + h, x + w, y + h], lw, sharp: true };
}
