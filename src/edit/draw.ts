import type { HighlightColor } from '../model/document';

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

/** "Wygładź" for Pióro: the line is laid out in steps this long on the screen (px)… */
const PEN_STEP = 3;
/** …and each step is evened out with this many steps on each side (about 24 px each way). */
const PEN_REACH = 8;

/**
 * "Wygładź" for Pióro: the trembling of a finger taken out, also from a fast stroke whose points lie
 * far apart. The line (page fractions, flat) is first laid out in even, small steps as it is on the
 * screen (`w` × `h` px, so it is as smooth at any zoom), then each step is averaged with the ones
 * around it (nearer ones count more), twice. It starts and ends where the finger did.
 */
export function smoothPen(points: number[], w: number, h: number): number[] {
  if (points.length < 6) return points.slice();
  const raw: Array<{ x: number; y: number }> = [];
  for (let i = 0; i + 1 < points.length; i += 2) raw.push({ x: points[i] * w, y: points[i + 1] * h });
  // even steps along the line
  const even = [raw[0]];
  let left = PEN_STEP;
  for (let i = 1; i < raw.length; i++) {
    let a = raw[i - 1];
    const b = raw[i];
    let len = Math.hypot(b.x - a.x, b.y - a.y);
    while (len >= left) {
      const t = left / len;
      a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      even.push(a);
      len -= left;
      left = PEN_STEP;
    }
    left -= len;
  }
  const last = raw[raw.length - 1];
  if (Math.hypot(even[even.length - 1].x - last.x, even[even.length - 1].y - last.y) > 0.01) even.push(last);
  const pass = (p: Array<{ x: number; y: number }>) =>
    p.map((q, i) => {
      // near the ends, as far on both sides: the line starts and ends where the finger did
      const r = Math.min(PEN_REACH, i, p.length - 1 - i);
      if (r === 0) return q;
      let x = 0;
      let y = 0;
      let wt = 0;
      for (let k = -r; k <= r; k++) {
        const wk = r + 1 - Math.abs(k);
        x += p[i + k].x * wk;
        y += p[i + k].y * wk;
        wt += wk;
      }
      return { x: x / wt, y: y / wt };
    });
  return pass(pass(even)).flatMap((q) => [q.x / w, q.y / h]);
}

/** A step of a drawn line: move, straight, or a curve (control point, end). */
export type StrokeOp = ['M', number, number] | ['L', number, number] | ['Q', number, number, number, number];

/**
 * A line kept with sharp corners: a Zetka (its own mark, or one saved before that mark existed, known
 * by its shape: along the top, across, along the bottom). Other lines are drawn as curves.
 */
export function sharpStroke(m: { kind: string; points: number[]; sharp?: boolean }): boolean {
  if (m.sharp) return true;
  const p = m.points;
  return p.length === 8 && p[1] === p[3] && p[5] === p[7] && p[0] === p[4] && p[2] === p[6];
}

/**
 * How a pen or highlighter line is drawn (`sx` × `sy`: the page in the units drawn in): through the
 * middles of its steps with the points as the bends, so a circle stays round whatever the zoom and
 * however few points it kept. `sharp`: straight steps (a Zetka).
 */
export function strokeOps(points: number[], sx: number, sy: number, sharp = false): StrokeOp[] {
  const n = points.length / 2;
  const x = (i: number) => points[i * 2] * sx;
  const y = (i: number) => points[i * 2 + 1] * sy;
  const ops: StrokeOp[] = [['M', x(0), y(0)]];
  if (n < 3 || sharp) {
    for (let i = 1; i < n; i++) ops.push(['L', x(i), y(i)]);
    return ops;
  }
  for (let i = 1; i < n - 1; i++) ops.push(['Q', x(i), y(i), (x(i) + x(i + 1)) / 2, (y(i) + y(i + 1)) / 2]);
  ops.push(['L', x(n - 1), y(n - 1)]);
  return ops;
}
