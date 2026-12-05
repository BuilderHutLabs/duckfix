import { FONT_FRAC, LINE_HEIGHT, type MarkSize } from './text';

/** A page as grey levels (0 black … 255 white), row after row. */
export interface Gray {
  width: number;
  height: number;
  lum: Uint8Array;
}

/** A line to write on ("……", "____" or a rule), as fractions of the page. */
export interface WriteLine {
  /** Where it starts and ends. */
  x0: number;
  x1: number;
  /** Its top edge. */
  y: number;
  /** Free room over it, up to what is written above (at most ROOM_MAX). */
  room: number;
}

/** Darker than this is ink. */
const INK = 150;
/** How far from the finger the line may lie (fractions of the page height): under it, and over it. */
const REACH_DOWN = 0.03;
const REACH_UP = 0.012;
/** Over a line to write on, this much of the page (height) is empty: room for the letters. */
const CLEAR_ABOVE = 0.012;
/** And a little under it. */
const CLEAR_BELOW = 0.004;
/** A line is at least this long (fraction of the page width). */
const MIN_LEN = 0.08;
/** Gaps between dots or dashes up to this long (fraction of the width) do not end it. */
const MAX_GAP = 0.025;
/** The finger may be this far beside the line (fraction of the width). */
const REACH_SIDE = 0.06;
/** Of a dotted line at least this part of its length is ink. */
const MIN_FILL = 0.2;
/** Room over a line is looked for up to this far (fraction of the height). */
const ROOM_MAX = 0.06;

type Col = 'line' | 'gap' | 'stop';

/**
 * "Pisanie na kropkach": the line to write on nearest to the finger (`at`, fractions of the page),
 * or null when there is none. A line is a long row of ink, thin, with nothing just over and under it
 * (so the bottom or top of ordinary text never counts), and it begins after the label before it.
 */
export function findLine(img: Gray, at: { x: number; y: number }): WriteLine | null {
  const { width: W, height: H, lum } = img;
  if (!W || !H) return null;
  const t = Math.max(2, Math.round(0.003 * H)); // thickness of a line, in rows
  const above = Math.max(4, Math.round(CLEAR_ABOVE * H));
  const below = Math.max(2, Math.round(CLEAR_BELOW * H));
  const ink = (x: number, y: number) => y >= 0 && y < H && lum[y * W + x] < INK;
  const count = (x: number, y0: number, y1: number) => {
    let n = 0;
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) if (lum[y * W + x] < INK) n++;
    return n;
  };
  const col = (x: number, r: number): Col => {
    const near = count(x, r, r + t) > 0;
    const over = count(x, r - above, r - 2) + count(x, r + t + 2, r + t + 1 + below);
    if (over > 1) return 'stop';
    return near ? 'line' : 'gap';
  };

  const tx = Math.round(at.x * (W - 1));
  const ty = Math.round(at.y * (H - 1));
  const maxGap = Math.max(3, Math.round(MAX_GAP * W));
  const side = Math.round(REACH_SIDE * W);

  const lineAt = (r: number): { x0: number; x1: number } | null => {
    if (!ink(tx, r) && count(tx, r, r + t) === 0) {
      // the finger may be between two dots or a little beside the line
      let found = -1;
      for (let d = 1; d <= side && found < 0; d++) {
        if (tx - d >= 0 && col(tx - d, r) === 'line') found = tx - d;
        else if (tx + d < W && col(tx + d, r) === 'line') found = tx + d;
      }
      if (found < 0) return null;
      return walk(found, r);
    }
    return col(tx, r) === 'line' ? walk(tx, r) : null;
  };
  const walk = (from: number, r: number) => {
    let x0 = from;
    let x1 = from;
    let filled = 1;
    for (const dir of [-1, 1]) {
      let gap = 0;
      for (let x = from + dir; x >= 0 && x < W; x += dir) {
        const c = col(x, r);
        if (c === 'stop') break;
        if (c === 'gap') {
          if (++gap > maxGap) break;
          continue;
        }
        gap = 0;
        filled++;
        if (dir < 0) x0 = x;
        else x1 = x;
      }
    }
    const len = x1 - x0 + 1;
    if (len < MIN_LEN * W || filled / len < MIN_FILL) return null;
    return { x0, x1 };
  };

  // the nearest row to the finger with a line on it
  const lo = Math.max(1, ty - Math.round(REACH_UP * H));
  const hi = Math.min(H - 2, ty + Math.round(REACH_DOWN * H));
  let best: { r: number; x0: number; x1: number } | null = null;
  for (let d = 0; ty - d >= lo || ty + d <= hi; d++) {
    for (const r of d === 0 ? [ty] : [ty + d, ty - d]) {
      if (r < lo || r > hi) continue;
      const l = lineAt(r);
      if (l) {
        best = { r, ...l };
        break;
      }
    }
    if (best) break;
  }
  if (!best) return null;

  // its top edge: the first row with ink along it
  const { x0, x1 } = best;
  const inkRow = (y: number) => {
    let n = 0;
    for (let x = x0; x <= x1; x++) if (lum[y * W + x] < INK) n++;
    return n;
  };
  let top = best.r;
  while (top > 0 && inkRow(top - 1) > 0 && best.r - top < t) top--;
  while (inkRow(top) === 0 && top < best.r + t) top++;

  // the room over it: up to the first row with some ink along it
  const enough = Math.max(2, Math.round((x1 - x0 + 1) * 0.02));
  const limit = Math.round(ROOM_MAX * H);
  let room = 1;
  while (room < limit && top - room - 1 >= 0 && inkRow(top - room - 1) < enough) room++;

  return { x0: x0 / W, x1: (x1 + 1) / W, y: top / H, room: room / H };
}

/** Space between the start of a line and the first letter (fraction of the page width). */
const PAD = 0.004;
/** The smallest letters a long text gets (font height, fraction of the page height). */
const MIN_FONT = 0.008;

/**
 * The box of a text written on a line: from its start, the letters just over it (descenders a little
 * below), the chosen size unless the room over the line is smaller, smaller still to end with the line.
 */
export function textOnLine(
  line: WriteLine,
  text: string,
  size: MarkSize,
  pageW: number,
  pageH: number,
  measure: (line: string, fontPx: number) => number,
): { x: number; y: number; w: number; h: number } {
  const rows = text.split('\n');
  const x = Math.min(line.x0 + PAD, line.x1);
  let f = Math.min(FONT_FRAC[size], (line.room * 0.8) / (rows.length * LINE_HEIGHT));
  const width = (font: number) => (Math.max(1, ...rows.map((l) => measure(l, font * pageH))) * 1.04) / pageW;
  let w = width(f);
  const room = line.x1 - x;
  if (w > room && room > 0) {
    f = Math.max(MIN_FONT, (f * room) / w);
    w = Math.min(room, width(f));
  }
  f = Math.max(MIN_FONT, f);
  const h = rows.length * LINE_HEIGHT * f;
  // glyphs sit in the middle of their 1.25 line box: the baseline ends ~0.93 font heights down
  const y = Math.max(0, line.y + 0.175 * f - h);
  return { x, y, w: Math.min(w, 1 - x), h };
}
