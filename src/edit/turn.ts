import type { Box, Mark, Page, Stamp } from '../model/document';

export type Turn = 90 | -90 | 180;

/** Where a point of the page (fractions) lands after the page is turned clockwise by `t`. */
export function turnPoint(x: number, y: number, t: Turn): [number, number] {
  if (t === 90) return [1 - y, x];
  if (t === -90) return [y, 1 - x];
  return [1 - x, 1 - y];
}

/** A rectangle drawn on the page, turned with it. */
export function turnBox(b: Box, t: Turn): Box {
  const [ax, ay] = turnPoint(b.x, b.y, t);
  const [bx, by] = turnPoint(b.x + b.w, b.y + b.h, t);
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

/** A turn in degrees kept in 0..359 (none: undefined). */
function addTurn(rot: number | undefined, t: Turn): number | undefined {
  const r = ((((rot ?? 0) + t) % 360) + 360) % 360;
  return r === 0 ? undefined : r;
}

/**
 * Text, ticks and signatures turn with the page like everything else on it: their centre follows the
 * page, their real size stays (the box is their unturned size in the turned page) and they lie at the
 * new angle. `aspect` = width / height of the page before the turn.
 */
function turnAlong<T extends Box & { rot?: number }>(b: T, t: Turn, aspect: number): T {
  const out = turnSized(b, t, aspect);
  const rot = addTurn(b.rot, t);
  if (rot === undefined) delete out.rot;
  else out.rot = rot;
  return out;
}

function turnSized<T extends Box>(b: T, t: Turn, aspect: number): T {
  const [cx, cy] = turnPoint(b.x + b.w / 2, b.y + b.h / 2, t);
  const w = t === 180 ? b.w : Math.min(1, b.w * aspect);
  const h = t === 180 ? b.h : Math.min(1, b.h / aspect);
  const x = Math.min(Math.max(0, cx - w / 2), 1 - w);
  const y = Math.min(Math.max(0, cy - h / 2), 1 - h);
  return { ...b, x, y, w, h };
}

function turnMark(m: Mark, t: Turn, aspect: number): Mark {
  switch (m.kind) {
    case 'pen':
    case 'highlight': {
      const points: number[] = [];
      for (let i = 0; i + 1 < m.points.length; i += 2) points.push(...turnPoint(m.points[i], m.points[i + 1], t));
      // a band over words keeps its real height (it is kept in page widths, and the width changes)
      if (m.kind === 'highlight' && m.thick && t !== 180) return { ...m, points, thick: m.thick * aspect };
      return { ...m, points };
    }
    case 'arrow':
    case 'line': {
      const [x, y] = turnPoint(m.x, m.y, t);
      const [ex, ey] = turnPoint(m.x + m.w, m.y + m.h, t);
      return { ...m, x, y, w: ex - x, h: ey - y };
    }
    // a Numerek stays round, a Dymek keeps its text upright and its tail on the point it shows
    case 'num':
      return turnSized(m, t, aspect);
    case 'callout': {
      const [tx, ty] = turnPoint(m.tx, m.ty, t);
      return { ...turnSized(m, t, aspect), tx, ty };
    }
    case 'text':
    case 'check':
    case 'cross':
      return turnAlong(m, t, aspect);
    default:
      return { ...m, ...turnBox(m, t) };
  }
}

/** Everything placed on a page (marks, signatures, crop) turned along with it. */
export function turnPage(p: Page, t: Turn, aspect: number): Page {
  const out: Page = { ...p };
  if (p.marks) out.marks = p.marks.map((m) => turnMark(m, t, aspect));
  if (p.stamps) out.stamps = p.stamps.map((s: Stamp) => turnAlong(s, t, aspect));
  if (p.crop) out.crop = turnBox(p.crop, t);
  return out;
}

/** Width and height of the box around a page `aspect` wide (height 1) turned by `deg` degrees. */
function around(aspect: number, deg: number): { w: number; h: number } {
  const a = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return { w: aspect * c + s, h: aspect * s + c };
}

/**
 * "Prostuj": the page is turned from `from` to `to` degrees of tilt. Everything placed on it (covers,
 * text, ticks, drawings, signatures, the crop) is kept in the box around the turned page, so it
 * turns with the page: each item's middle follows the page, its real size stays, and it lies at the
 * new angle (a cover keeps hiding exactly what it hid). `aspect` = width / height of the page as it
 * is before any turn (the raw page).
 */
export function skewPage(p: Page, from: number, to: number, aspect: number): Page {
  const d = to - from;
  if (!d) return p;
  const base = effectiveRotationOf(p);
  const b0 = around(aspect, base + from);
  const b1 = around(aspect, base + to);
  const r = (d * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  /** A point of the page (fractions of the old box) in the new box. */
  const pt = (x: number, y: number): [number, number] => {
    const X = (x - 0.5) * b0.w;
    const Y = (y - 0.5) * b0.h;
    return [(X * cos - Y * sin) / b1.w + 0.5, (X * sin + Y * cos) / b1.h + 0.5];
  };
  const kx = b0.w / b1.w;
  const ky = b0.h / b1.h;
  const addRot = (rot: number | undefined) => {
    const v = ((((rot ?? 0) + d) % 360) + 360) % 360;
    return Math.abs(v) < 1e-9 || Math.abs(v - 360) < 1e-9 ? undefined : Math.round(v * 1000) / 1000;
  };
  /** A box turned about its middle: same real size, the middle moved, the angle added. */
  const boxAlong = <T extends Box & { rot?: number }>(b: T): T => {
    const [cx, cy] = pt(b.x + b.w / 2, b.y + b.h / 2);
    const w = b.w * kx;
    const h = b.h * ky;
    const out = { ...b, x: cx - w / 2, y: cy - h / 2, w, h };
    const rot = addRot(b.rot);
    if (rot === undefined) delete out.rot;
    else out.rot = rot;
    return out;
  };
  const marks = p.marks?.map((m): Mark => {
    switch (m.kind) {
      case 'pen':
      case 'highlight': {
        const points: number[] = [];
        for (let i = 0; i + 1 < m.points.length; i += 2) points.push(...pt(m.points[i], m.points[i + 1]));
        return m.kind === 'highlight' && m.thick ? { ...m, points, thick: m.thick * kx } : { ...m, points };
      }
      case 'arrow':
      case 'line': {
        const [x, y] = pt(m.x, m.y);
        const [ex, ey] = pt(m.x + m.w, m.y + m.h);
        return { ...m, x, y, w: ex - x, h: ey - y };
      }
      // round and upright: the middle follows the page, no angle of its own; a Dymek's tail stays on its spot
      case 'num': {
        const out = boxAlong(m);
        delete out.rot;
        return out;
      }
      case 'callout': {
        const out = boxAlong(m);
        delete out.rot;
        const [tx, ty] = pt(m.tx, m.ty);
        return { ...out, tx, ty };
      }
      default:
        return boxAlong(m);
    }
  });
  const stamps = p.stamps?.map((s) => boxAlong(s));
  // the crop stays a straight rectangle: the one around the turned crop (it keeps everything it showed)
  let crop = p.crop;
  if (crop) {
    const cs = [pt(crop.x, crop.y), pt(crop.x + crop.w, crop.y), pt(crop.x, crop.y + crop.h), pt(crop.x + crop.w, crop.y + crop.h)];
    const x0 = Math.max(0, Math.min(...cs.map((c) => c[0])));
    const y0 = Math.max(0, Math.min(...cs.map((c) => c[1])));
    const x1 = Math.min(1, Math.max(...cs.map((c) => c[0])));
    const y1 = Math.min(1, Math.max(...cs.map((c) => c[1])));
    crop = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  return {
    ...p,
    ...(marks ? { marks } : {}),
    ...(stamps ? { stamps } : {}),
    ...(crop ? { crop } : {}),
  };
}

/** The page's quarter turns (as document.ts effectiveRotation, without importing it back). */
function effectiveRotationOf(p: Page): number {
  const base = p.source.kind === 'pdf' ? p.source.baseRotation : 0;
  return (((base + p.rotation) % 360) + 360) % 360;
}
