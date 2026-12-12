import type { Box, Mark, Page, Stamp } from '../model/document';
import { stampsOver, stampsUnder } from './layers';
import { CROSS_PATH, INK, LINE_HEIGHT, TICK_PATH, fontFrac, textFont } from './text';
import { HIGHLIGHT, HIGHLIGHT_ALPHA, HIGHLIGHT_FRAC, arrowHead, arrowShaftEnd, headFrac, lineFrac } from './draw';

/** Pixel rectangle of a crop on a w×h canvas: whole pixels, inside the canvas, at least 1×1. */
export function cropRect(crop: Box | undefined, w: number, h: number): { x: number; y: number; w: number; h: number } {
  if (!crop) return { x: 0, y: 0, w, h };
  const x = Math.min(w - 1, Math.max(0, Math.round(crop.x * w)));
  const y = Math.min(h - 1, Math.max(0, Math.round(crop.y * h)));
  const x1 = Math.max(x + 1, Math.min(w, Math.round((crop.x + crop.w) * w)));
  const y1 = Math.max(y + 1, Math.min(h, Math.round((crop.y + crop.h) * h)));
  return { x, y, w: x1 - x, h: y1 - y };
}

const COVER = { white: '#ffffff', black: '#000000' } as const;

/** Draws the marks of a page onto its saved image (w×h pixels, the page before crop). */
export function paintMarks(ctx: CanvasRenderingContext2D, marks: Mark[] | undefined, w: number, h: number): void {
  for (const m of marks ?? []) {
    // text and ticks turned with their page: drawn turned around their centre
    const rot = (m.kind === 'text' || m.kind === 'check' || m.kind === 'cross') && m.rot ? m.rot : 0;
    if (rot && 'w' in m) {
      const cx = (m.x + m.w / 2) * w;
      const cy = (m.y + m.h / 2) * h;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }
    paintMark(ctx, m, w, h);
    if (rot) ctx.restore();
  }
}

function paintMark(ctx: CanvasRenderingContext2D, m: Mark, w: number, h: number): void {
  {
    if (m.kind === 'cover') {
      ctx.fillStyle = m.fill ?? COVER[m.color];
      if (m.rot) {
        // straightened with the page: turned about its middle, so it hides exactly what it hid
        ctx.save();
        ctx.translate((m.x + m.w / 2) * w, (m.y + m.h / 2) * h);
        ctx.rotate((m.rot * Math.PI) / 180);
        ctx.fillRect((-m.w * w) / 2, (-m.h * h) / 2, m.w * w, m.h * h);
        ctx.restore();
      } else ctx.fillRect(m.x * w, m.y * h, m.w * w, m.h * h);
    } else if (m.kind === 'text') {
      const px = fontFrac(m) * h;
      if (m.bg) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(m.x * w, m.y * h, m.w * w, m.h * h);
      }
      ctx.font = textFont(m, px);
      ctx.fillStyle = m.ink ?? INK[m.color];
      ctx.textBaseline = 'top';
      // page numbers sit centred or at the right edge of their box
      const at = m.align === 'center' ? (m.x + m.w / 2) * w : m.align === 'right' ? (m.x + m.w) * w : m.x * w;
      if (m.align) ctx.textAlign = m.align;
      // the line box is 1.25 font heights; the glyphs sit in its middle
      m.text.split('\n').forEach((line, i) => {
        ctx.fillText(line, at, m.y * h + (i * LINE_HEIGHT + (LINE_HEIGHT - 1) / 2) * px);
      });
      if (m.align) ctx.textAlign = 'start';
    } else if (m.kind === 'check' || m.kind === 'cross') {
      const bw = m.w * w;
      const bh = m.h * h;
      ctx.strokeStyle = INK[m.color];
      ctx.lineWidth = Math.min(bw, bh) * 0.12;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const line of m.kind === 'check' ? TICK_PATH : CROSS_PATH) {
        ctx.beginPath();
        line.forEach(([px, py], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, m.x * w + px * bw, m.y * h + py * bh));
        ctx.stroke();
      }
    } else if (m.kind === 'pen' || m.kind === 'highlight') {
      const pen = m.kind === 'pen';
      ctx.save();
      ctx.strokeStyle = pen ? INK[m.color] : HIGHLIGHT[m.color];
      ctx.lineWidth = (pen ? lineFrac(m) : (m.thick ?? HIGHLIGHT_FRAC)) * w;
      ctx.globalAlpha = pen ? 1 : HIGHLIGHT_ALPHA;
      ctx.lineCap = !pen && m.thick ? 'butt' : 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(m.points[0] * w, m.points[1] * h);
      // a single tap is a dot
      if (m.points.length === 2) ctx.lineTo(m.points[0] * w + 0.01, m.points[1] * h);
      for (let i = 2; i < m.points.length; i += 2) ctx.lineTo(m.points[i] * w, m.points[i + 1] * h);
      ctx.stroke();
      ctx.restore();
    } else if (m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'arrow') {
      ctx.strokeStyle = INK[m.color];
      ctx.fillStyle = INK[m.color];
      ctx.lineWidth = lineFrac(m) * w;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const turn = m.kind !== 'arrow' && m.rot ? (m.rot * Math.PI) / 180 : 0;
      if (m.kind === 'rect' && turn) {
        ctx.save();
        ctx.translate((m.x + m.w / 2) * w, (m.y + m.h / 2) * h);
        ctx.rotate(turn);
        ctx.strokeRect((-m.w * w) / 2, (-m.h * h) / 2, m.w * w, m.h * h);
        ctx.restore();
      } else if (m.kind === 'rect') {
        ctx.strokeRect(m.x * w, m.y * h, m.w * w, m.h * h);
      } else if (m.kind === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse((m.x + m.w / 2) * w, (m.y + m.h / 2) * h, Math.abs(m.w * w) / 2, Math.abs(m.h * h) / 2, turn, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const x0 = m.x * w,
          y0 = m.y * h,
          x1 = (m.x + m.w) * w,
          y1 = (m.y + m.h) * h;
        const size = headFrac(m) * w;
        const [ex, ey] = arrowShaftEnd(x0, y0, x1, y1, size, (lineFrac(m) * w) / 2);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        const [tip, a, b] = arrowHead(x0, y0, x1, y1, size);
        ctx.beginPath();
        ctx.moveTo(tip[0], tip[1]);
        ctx.lineTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
}

/** Draws the signatures of a page onto its saved image, each turned around its own centre. */
export async function paintStamps(ctx: CanvasRenderingContext2D, stamps: Stamp[] | undefined, w: number, h: number): Promise<void> {
  for (const s of stamps ?? []) {
    const img = new Image();
    img.src = s.src;
    await img.decode();
    const sw = s.w * w;
    const sh = s.h * h;
    ctx.save();
    if (s.opacity !== undefined && s.opacity < 1) ctx.globalAlpha = s.opacity; // "Przezroczystość"
    ctx.translate(s.x * w + sw / 2, s.y * h + sh / 2);
    ctx.rotate(((s.rot ?? 0) * Math.PI) / 180);
    ctx.drawImage(img, -sw / 2, -sh / 2, sw, sh);
    ctx.restore();
  }
}

/** Everything put on a page, in the order it lies: signatures "Pod spód", the drawings, the other signatures. */
export async function paintPageItems(
  ctx: CanvasRenderingContext2D,
  page: Pick<Page, 'stamps' | 'marks'>,
  w: number,
  h: number,
): Promise<void> {
  await paintStamps(ctx, stampsUnder(page.stamps), w, h);
  paintMarks(ctx, page.marks, w, h);
  await paintStamps(ctx, stampsOver(page.stamps), w, h);
}
