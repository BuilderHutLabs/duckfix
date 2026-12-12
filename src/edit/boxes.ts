import type { Box } from '../model/document';
import type { Gray } from './lines';

/** Darker than this is ink (as for lines to write on). */
const INK = 150;
/** A kratka's side, as a fraction of the page width: from a small box on a dense form to a big one. */
const MIN_SIDE = 0.008;
const MAX_SIDE = 0.06;
/** How far beside the box the finger may land (fraction of the width), and the step it is looked for in. */
const REACH = 0.02;
const STEP = 0.005;
/** Of each side of the box, at least this part is ink; of its inside, at most this part. */
const SIDE_FILL = 0.75;
const INSIDE_MAX = 0.15;

/**
 * "Dotknij kratki": the empty square box nearest the finger (page fractions), or null. Looked for in
 * the page's picture: from points around the finger, out to the first ink on each side, kept when the
 * four sides are lines and the inside is empty.
 */
export function findCheckbox(g: Gray, at: { x: number; y: number }): Box | null {
  const { width: W, height: H, lum } = g;
  const dark = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && lum[y * W + x] < INK;
  const maxSide = Math.round(MAX_SIDE * W);
  const minSide = Math.max(4, Math.round(MIN_SIDE * W));
  const reach = Math.round(REACH * W);
  const step = Math.max(1, Math.round(STEP * W));
  const fx = Math.round(at.x * W);
  const fy = Math.round(at.y * H);
  /** The ink of a side: a column (or row) and its neighbours, along [a, b]. */
  const sideFill = (fixed: number, a: number, b: number, vertical: boolean) => {
    let n = 0;
    for (let i = a; i <= b; i++) {
      const hit = [-1, 0, 1].some((d) => (vertical ? dark(fixed + d, i) : dark(i, fixed + d)));
      if (hit) n++;
    }
    return n / Math.max(1, b - a + 1);
  };
  let best: { box: Box; d: number } | null = null;
  for (let oy = -reach; oy <= reach; oy += step)
    for (let ox = -reach; ox <= reach; ox += step) {
      const cx = fx + ox;
      const cy = fy + oy;
      if (dark(cx, cy)) continue;
      const walk = (dx: number, dy: number) => {
        for (let k = 1; k <= maxSide; k++) if (dark(cx + dx * k, cy + dy * k)) return k;
        return -1;
      };
      const l = walk(-1, 0);
      const r = walk(1, 0);
      const t = walk(0, -1);
      const b = walk(0, 1);
      if (l < 0 || r < 0 || t < 0 || b < 0) continue;
      const x0 = cx - l;
      const x1 = cx + r;
      const y0 = cy - t;
      const y1 = cy + b;
      const w = x1 - x0;
      const h = y1 - y0;
      if (w < minSide || h < minSide || w > maxSide || h > maxSide || w / h > 1.35 || h / w > 1.35) continue;
      // the outer edge: the walk stops on the inner side of a line, so step out over its thickness
      let ox0 = x0;
      while (ox0 > 0 && dark(ox0 - 1, cy)) ox0--;
      let ox1 = x1;
      while (ox1 < W - 1 && dark(ox1 + 1, cy)) ox1++;
      let oy0 = y0;
      while (oy0 > 0 && dark(cx, oy0 - 1)) oy0--;
      let oy1 = y1;
      while (oy1 < H - 1 && dark(cx, oy1 + 1)) oy1++;
      if (
        sideFill(x0, y0, y1, true) < SIDE_FILL ||
        sideFill(x1, y0, y1, true) < SIDE_FILL ||
        sideFill(y0, x0, x1, false) < SIDE_FILL ||
        sideFill(y1, x0, x1, false) < SIDE_FILL
      )
        continue;
      let inside = 0;
      let all = 0;
      for (let y = y0 + 2; y <= y1 - 2; y++)
        for (let x = x0 + 2; x <= x1 - 2; x++) {
          all++;
          if (dark(x, y)) inside++;
        }
      if (all && inside / all > INSIDE_MAX) continue;
      const box = { x: ox0 / W, y: oy0 / H, w: (ox1 + 1 - ox0) / W, h: (oy1 + 1 - oy0) / H };
      const mx = (ox0 + ox1) / 2 - fx;
      const my = (oy0 + oy1) / 2 - fy;
      const d = Math.hypot(mx, my);
      if (!best || d < best.d - 0.5) best = { box, d };
    }
  return best?.box ?? null;
}

/**
 * A tick or cross for a kratka: centred on it and square on the page; a tick a little bigger than the
 * box (as one is drawn by hand), a cross just inside it.
 */
export function tickInBox(box: Box, kind: 'check' | 'cross', pageW: number, pageH: number): Box {
  const side = Math.min(box.w * pageW, box.h * pageH) * (kind === 'check' ? 1.3 : 1.05);
  const w = side / pageW;
  const h = side / pageH;
  return { x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h };
}
