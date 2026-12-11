import { stampLines, type StampInk, type StampKind } from './stamps';

const INK: Record<StampInk, string> = { red: '#c8102e', blue: '#1f4aa8' };
/** Height of the main line's letters, px: drawn large so a stamp put on an A4 page prints at over 300 dpi. */
const U = 192;
/** The app's own font (loaded with the app), so a stamp looks the same on every phone and computer. */
export const STAMP_FONT = '"IBM Plex Sans", "Segoe UI", Roboto, Arial, sans-serif';
const PAD_X = 0.42 * U;
const PAD_Y = 0.26 * U;
const GAP = 0.12 * U;
/** One thin frame with slightly rounded corners, as an office stamp has. */
const FRAME = 0.045 * U;
const RADIUS = 0.12 * U;

/**
 * Asks the browser for the stamp's font (semibold and medium, with the Polish letters), so the first
 * stamp drawn is not in a stand-in font. Resolves at once where fonts cannot be asked for.
 */
export function stampFontReady(): Promise<unknown> {
  const fonts = typeof document !== 'undefined' ? (document as Document & { fonts?: FontFaceSet }).fonts : undefined;
  if (!fonts?.load) return Promise.resolve();
  const sample = 'ZAPŁACONO WPŁYNĘŁO ŚĆŻŹ 0123456789';
  return Promise.all([fonts.load(`600 32px ${STAMP_FONT}`, sample), fonts.load(`500 32px ${STAMP_FONT}`, sample)]).catch(() => {});
}
void stampFontReady();

type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };

/**
 * A ready-made stamp as a transparent PNG (data URL) with its width/height ratio: its lines in IBM
 * Plex Sans (the big ones semibold and a little spaced out, the small ones medium), one thin frame.
 * "Wpłynęło" is written from the left, with its case number or a line to write one on.
 */
export function stampImage(kind: StampKind, ink: StampInk, day: Date = new Date(), caseNo?: string): { src: string; aspect: number } {
  const lines = stampLines(kind, day, caseNo);
  const big = (size: number) => size >= 0.5;
  const font = (size: number) => `${big(size) ? 600 : 500} ${Math.round(size * U)}px ${STAMP_FONT}`;
  const spacing = (size: number) => `${(big(size) ? 0.06 : 0.02) * size * U}px`;
  // the signature line is dots with "podpis" under it
  const rows = lines.flatMap((l) =>
    l.kind === 'sign'
      ? [
          { text: '', size: 0.42, dots: true, blank: false, left: false },
          { text: l.text.split('\n')[1] ?? '', size: l.size, dots: false, blank: false, left: false },
        ]
      : [{ text: l.text, size: l.size, dots: false, blank: l.kind === 'blank', left: l.align === 'left' }],
  );
  const measure = document.createElement('canvas').getContext('2d') as Ctx;
  const widths = rows.map((r) => {
    if (r.dots) return 0;
    measure.font = font(r.size);
    if ('letterSpacing' in measure) measure.letterSpacing = spacing(r.size);
    // a blank line leaves room to write the number by hand
    return measure.measureText(r.text).width + (r.blank ? 2.2 * U : 0);
  });
  const inner = Math.max(...widths, 2.6 * U);
  const w = Math.ceil(inner + 2 * PAD_X);
  const h = Math.ceil(rows.reduce((n, r) => n + r.size * U * 1.08, 0) + GAP * (rows.length - 1) + 2 * PAD_Y);

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d') as Ctx;
  ctx.globalAlpha = 0.9; // a little like ink
  ctx.strokeStyle = INK[ink];
  ctx.fillStyle = INK[ink];
  ctx.lineWidth = FRAME;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(FRAME / 2, FRAME / 2, w - FRAME, h - FRAME, RADIUS);
  else ctx.rect(FRAME / 2, FRAME / 2, w - FRAME, h - FRAME);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  let y = PAD_Y;
  for (const r of rows) {
    const lh = r.size * U * 1.08;
    if (r.dots) {
      ctx.save();
      ctx.lineWidth = 0.03 * U;
      ctx.setLineDash([0.05 * U, 0.07 * U]);
      ctx.beginPath();
      ctx.moveTo(w * 0.2, y + lh * 0.7);
      ctx.lineTo(w * 0.8, y + lh * 0.7);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.font = font(r.size);
      if ('letterSpacing' in ctx) ctx.letterSpacing = spacing(r.size);
      ctx.textAlign = r.left ? 'left' : 'center';
      const x = r.left ? PAD_X : w / 2;
      ctx.fillText(r.text, x, y + lh / 2);
      if (r.blank) {
        const tw = ctx.measureText(r.text).width;
        ctx.save();
        ctx.lineWidth = 0.025 * U;
        ctx.beginPath();
        ctx.moveTo(x + tw + 0.08 * U, y + lh * 0.8);
        ctx.lineTo(w - PAD_X, y + lh * 0.8);
        ctx.stroke();
        ctx.restore();
      }
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    }
    y += lh + GAP;
  }
  return { src: c.toDataURL('image/png'), aspect: w / h };
}
