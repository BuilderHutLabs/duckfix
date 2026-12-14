import type { HighlightColor } from '../model/document';
import { steady } from '../signature/strokes';

/** Highlighter colours (see-through over the text). */
export const HIGHLIGHT: Record<HighlightColor, string> = {
  yellow: '#ffd600',
  green: '#4cd964',
  pink: '#ff6fae',
  blue: '#4fc3f7',
  orange: '#ffa726',
  lemon: '#fff176',
  lime: '#c6ff00',
  mint: '#64ffda',
  turquoise: '#26c6da',
  sky: '#81d4fa',
  lavender: '#b39ddb',
  violet: '#b388ff',
  raspberry: '#ff4081',
  peach: '#ffab91',
  gray: '#bdbdbd',
};
export const HIGHLIGHT_ALPHA = 0.35;
/** Line widths as fractions of the page width. */
export const PEN_FRAC = 0.004;
export const HIGHLIGHT_FRAC = 0.024;
/** Pen thickness steps (Cienkie / Średnie / Grube) as multiples of PEN_FRAC. */
export const PEN_WIDTH = { 1: 1, 2: 2, 3: 3.5 } as const;
export const penFrac = (width: 1 | 2 | 3 | undefined) => PEN_FRAC * PEN_WIDTH[width ?? 1];

/** "Grubość": twelve line thicknesses as multiples of PEN_FRAC (level 3 is the line every shape had). */
const LINE_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 3.5, 4.25, 5, 6] as const;
export const LINE_MAX = LINE_STEPS.length;
export const LINE_DEFAULT = 3;
/** The old pen steps (Cienkie / Średnie / Grube) on the new scale: the same lines. */
const OLD_LEVEL = { 1: 3, 2: 6, 3: 9 } as const;
type Lined = { kind: string; lw?: number; width?: 1 | 2 | 3 };

/** A line's thickness 1–12: its own, else its old pen step, else the shapes' usual line. */
export function lineLevel(m: Lined): number {
  if (m.lw) return Math.min(LINE_MAX, Math.max(1, Math.round(m.lw)));
  return m.kind === 'pen' && m.width ? OLD_LEVEL[m.width] : LINE_DEFAULT;
}
/** A level as a fraction of the page width. */
export const levelFrac = (level: number) => PEN_FRAC * LINE_STEPS[Math.min(LINE_MAX, Math.max(1, Math.round(level))) - 1];
/** Line width of a pen line, shape or arrow as a fraction of the page width. */
export const lineFrac = (m: Lined) => levelFrac(lineLevel(m));
/** An arrow's head: today's size, bigger on a thick line so the head still shows. */
export const headFrac = (m: Lined) => HEAD_FRAC * Math.max(1, LINE_STEPS[lineLevel(m) - 1] / 2);
/** Arrow head length as a fraction of the page width. */
export const HEAD_FRAC = 0.03;

/** Fewer points for a finger stroke (Ramer–Douglas–Peucker); both ends are kept. Flat [x0, y0, x1, y1, …]. */
export function simplify(points: number[], tolerance: number): number[] {
  const n = points.length / 2;
  if (n <= 2) return points.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = points[a * 2],
      ay = points[a * 2 + 1];
    const bx = points[b * 2],
      by = points[b * 2 + 1];
    const len = Math.hypot(bx - ax, by - ay);
    let far = -1;
    let farD = tolerance;
    for (let i = a + 1; i < b; i++) {
      const px = points[i * 2],
        py = points[i * 2 + 1];
      const d = len === 0 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
      if (d > farD) {
        farD = d;
        far = i;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i * 2], points[i * 2 + 1]);
  return out;
}

/** Tip and the two back corners of an arrow head at (x1, y1), coming from (x0, y0); pixels. */
export function arrowHead(x0: number, y0: number, x1: number, y1: number, size: number): Array<[number, number]> {
  const a = Math.atan2(y1 - y0, x1 - x0);
  const spread = Math.PI / 7;
  return [
    [x1, y1],
    [x1 - size * Math.cos(a - spread), y1 - size * Math.sin(a - spread)],
    [x1 - size * Math.cos(a + spread), y1 - size * Math.sin(a + spread)],
  ];
}

/**
 * Where an arrow's line ends: inside the head, far enough from the tip that its round end (radius
 * `half`) stays within the head's sides, so a thick line never shows past the tip.
 */
export function arrowShaftEnd(x0: number, y0: number, x1: number, y1: number, size: number, half: number): [number, number] {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (!len) return [x1, y1];
  const back = Math.min(len, Math.min(size * 0.9, Math.max(size * 0.5, half / Math.sin(Math.PI / 7) + half * 0.2)));
  return [x1 - ((x1 - x0) / len) * back, y1 - ((y1 - y0) / len) * back];
}

/**
 * A stroke stretched with its box (a corner dragged): each point keeps its place within the box. A box
 * with no width or height (a straight line) keeps that side as it was.
 */
export function scaleStroke(
  points: number[],
  from: { x: number; y: number; w: number; h: number },
  to: { x: number; y: number; w: number; h: number },
): number[] {
  const flatX = from.w < 1e-9;
  const flatY = from.h < 1e-9;
  return points.map((v, i) =>
    i % 2 ? (flatY ? v : to.y + ((v - from.y) / from.h) * to.h) : flatX ? v : to.x + ((v - from.x) / from.w) * to.w,
  );
}

/** Bounding box of a stroke (fractions). */
export function strokeBox(points: number[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    x0 = Math.min(x0, points[i]);
    x1 = Math.max(x1, points[i]);
    y0 = Math.min(y0, points[i + 1]);
    y1 = Math.max(y1, points[i + 1]);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * "Wygładź" for Pióro: the trembling of a finger taken out, as for a signature. Points (page
 * fractions, flat) are evened out as they are on the screen (`w` × `h` px), so the line is as smooth
 * at any zoom; it starts and ends where the finger did.
 */
export function smoothPen(points: number[], w: number, h: number): number[] {
  if (points.length < 6) return points.slice();
  const pts = [];
  for (let i = 0; i + 1 < points.length; i += 2) pts.push({ x: points[i] * w, y: points[i + 1] * h });
  return steady(pts).flatMap((p) => [p.x / w, p.y / h]);
}
