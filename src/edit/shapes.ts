import type { Box, Mark } from '../model/document';
import { LINE_HEIGHT, type MarkSize } from './text';

/** Within this many degrees of level or upright, Linia and Strzałka are straightened. */
const STRAIGHT_DEG = 6;

/**
 * "Linia", "Strzałka": a line drawn nearly level or upright is made exactly so (the angle as seen on
 * the screen, `pageW` × `pageH` px). `axis` says which, for the guide shown while drawing.
 */
export function straighten(
  a: { x: number; y: number },
  b: { x: number; y: number },
  pageW: number,
  pageH: number,
): { b: { x: number; y: number }; axis: 'h' | 'v' | null } {
  const dx = (b.x - a.x) * pageW;
  const dy = (b.y - a.y) * pageH;
  if (Math.hypot(dx, dy) < 1) return { b, axis: null };
  const deg = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
  if (deg <= STRAIGHT_DEG) return { b: { x: b.x, y: a.y }, axis: 'h' };
  if (deg >= 90 - STRAIGHT_DEG) return { b: { x: a.x, y: b.y }, axis: 'v' };
  return { b, axis: null };
}

/** "Numerek": its circle's width as a fraction of the page width, for the three sizes. */
export const NUM_FRAC = { 1: 0.035, 2: 0.045, 3: 0.06 } as const;

/** The number the next Numerek gets: the smallest one not on the page yet. */
export function nextNumber(marks: Mark[] | undefined): number {
  const used = new Set((marks ?? []).flatMap((m) => (m.kind === 'num' ? [m.n] : [])));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

/** A Numerek's box: centred on the finger, round on the screen, kept on the page. */
export function numBox(size: MarkSize, at: { x: number; y: number }, pageW: number, pageH: number): Box {
  const w = NUM_FRAC[size];
  const h = (w * pageW) / pageH;
  return { x: Math.min(Math.max(0, at.x - w / 2), 1 - w), y: Math.min(Math.max(0, at.y - h / 2), 1 - h), w, h };
}

/** "Dymek": the room round its text, in font heights. */
export const CALLOUT_PAD = 0.5;
/** A Dymek's font for the three sizes (fraction of the page height), as a text's. */
const CALLOUT_FONT = { 1: 0.016, 2: 0.02, 3: 0.028 } as const;

/** A Dymek's font height (fraction of the page height): its box height drives it, so resizing scales the text. */
export function calloutFont(m: { text: string; h: number }): number {
  const lines = Math.max(1, m.text.split('\n').length);
  return m.h / (lines * LINE_HEIGHT + 2 * CALLOUT_PAD);
}

/** A new Dymek's box: fitted round its text, centred where the finger lifted, kept on the page. */
export function calloutBox(
  text: string,
  size: MarkSize,
  at: { x: number; y: number },
  pageW: number,
  pageH: number,
  measure: (line: string, px: number) => number,
): Box {
  const font = CALLOUT_FONT[size];
  const lines = text.split('\n');
  const px = font * pageH;
  const widest = Math.max(px, ...lines.map((l) => measure(l, px)));
  const w = Math.min(1, (widest + 2 * CALLOUT_PAD * px) / pageW);
  const h = Math.min(1, font * (lines.length * LINE_HEIGHT + 2 * CALLOUT_PAD));
  return { x: Math.min(Math.max(0, at.x - w / 2), 1 - w), y: Math.min(Math.max(0, at.y - h / 2), 1 - h), w, h };
}

/**
 * The outline of a Dymek (px): round its box, clockwise from the top-left corner, with a tail out to
 * the tip from the side that faces it. A tip inside the box: just the box.
 */
export function calloutOutline(b: { x: number; y: number; w: number; h: number }, tip: [number, number]): Array<[number, number]> {
  const [tx, ty] = tip;
  const x1 = b.x + b.w;
  const y1 = b.y + b.h;
  const corners: Array<[number, number]> = [
    [b.x, b.y],
    [x1, b.y],
    [x1, y1],
    [b.x, y1],
  ];
  if (tx >= b.x && tx <= x1 && ty >= b.y && ty <= y1) return corners;
  // the side facing the tip: by how far out it is, in box halves
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const ox = (tx - cx) / (b.w / 2);
  const oy = (ty - cy) / (b.h / 2);
  const side = Math.abs(ox) > Math.abs(oy) ? (ox > 0 ? 'right' : 'left') : oy > 0 ? 'bottom' : 'top';
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  if (side === 'top' || side === 'bottom') {
    const half = Math.min(b.w * 0.15, b.h * 0.6);
    const mid = clamp(tx, b.x + half * 1.5, x1 - half * 1.5);
    if (side === 'top')
      return [
        [b.x, b.y],
        [mid - half, b.y],
        [tx, ty],
        [mid + half, b.y],
        [x1, b.y],
        [x1, y1],
        [b.x, y1],
      ];
    return [
      [b.x, b.y],
      [x1, b.y],
      [x1, y1],
      [mid + half, y1],
      [tx, ty],
      [mid - half, y1],
      [b.x, y1],
    ];
  }
  const half = Math.min(b.h * 0.3, b.w * 0.15);
  const mid = clamp(ty, b.y + half * 1.2, y1 - half * 1.2);
  if (side === 'right')
    return [
      [b.x, b.y],
      [x1, b.y],
      [x1, mid - half],
      [tx, ty],
      [x1, mid + half],
      [x1, y1],
      [b.x, y1],
    ];
  return [
    [b.x, b.y],
    [x1, b.y],
    [x1, y1],
    [b.x, y1],
    [b.x, mid + half],
    [tx, ty],
    [b.x, mid - half],
  ];
}

/** "Wypełnienie": how strongly a filled Prostokąt or Kółko is tinted with its ink (the text under it shows). */
export const FILL_ALPHA = 0.18;
