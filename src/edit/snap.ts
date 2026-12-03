import type { Box } from '../model/document';

/** Lines an item being moved snaps to (page fractions): verticals `xs`, horizontals `ys`. */
export interface SnapLines {
  xs: number[];
  ys: number[];
}

/** The middle of the page and the edges and middles of the other items. */
export function snapLines(others: Box[]): SnapLines {
  const xs = [0.5];
  const ys = [0.5];
  for (const b of others) {
    xs.push(b.x, b.x + b.w / 2, b.x + b.w);
    ys.push(b.y, b.y + b.h / 2, b.y + b.h);
  }
  return { xs, ys };
}

/** The nearest of a box's three positions (start, middle, end) to a line within `tol`. */
function nearest(start: number, size: number, lines: number[], tol: number): { d: number; line: number | null } {
  let best = { d: 0, line: null as number | null, gap: tol };
  for (const at of [start, start + size / 2, start + size]) {
    for (const l of lines) {
      const gap = Math.abs(l - at);
      if (gap <= best.gap) best = { d: l - at, line: l, gap };
    }
  }
  return { d: best.d, line: best.line };
}

/**
 * How far to shift a moved box so an edge or its middle lies on a nearby line (within tolX / tolY),
 * and which lines it lies on now (for the guide lines), or null.
 */
export function snapMove(
  box: Box,
  lines: SnapLines,
  tolX: number,
  tolY: number,
): { dx: number; dy: number; gx: number | null; gy: number | null } {
  const x = nearest(box.x, box.w, lines.xs, tolX);
  const y = nearest(box.y, box.h, lines.ys, tolY);
  return { dx: x.d, dy: y.d, gx: x.line, gy: y.line };
}
