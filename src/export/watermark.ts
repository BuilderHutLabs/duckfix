import type { WatermarkImage } from './exportPdf';

/** "Znak wodny": how it lies on the page, its colour and how strong it is. */
export type WatermarkStyle = 'diagonal' | 'tiled' | 'single';
export type WatermarkColor = 'gray' | 'red' | 'blue';
export type WatermarkStrength = 1 | 2 | 3;
export interface WatermarkOptions {
  text: string;
  style: WatermarkStyle;
  color: WatermarkColor;
  strength: WatermarkStrength;
  /** Today's date after the text ("Kopia dla banku – 22.11.2026"). */
  date: boolean;
}
/** What the export draws: the finished line and how. */
export interface WatermarkSpec {
  line: string;
  style: WatermarkStyle;
  color: WatermarkColor;
  strength: WatermarkStrength;
}

export const WM_DEFAULTS = { style: 'diagonal', color: 'gray', strength: 2, date: true } as const;
export const WM_INK: Record<WatermarkColor, string> = { gray: '#4a4a4a', red: '#c62828', blue: '#1a3a9c' };
export const WM_OPACITY: Record<WatermarkStrength, number> = { 1: 0.12, 2: 0.2, 3: 0.32 };

/** The watermark line: the user's text, with today's date unless left off. */
export function watermarkLine(text: string, lang: string, today = new Date(), date = true): string {
  return date ? `${text.trim()} – ${today.toLocaleDateString(lang)}` : text.trim();
}

/**
 * Where the lines go, along the page diagonal (as seen): `length` is one line's share of the
 * diagonal; each spot is [across, along], in shares of the page's shorter side.
 */
export function watermarkSpots(style: WatermarkStyle): { length: number; spots: Array<[number, number]> } {
  if (style === 'single') return { length: 0.72, spots: [[0, 0]] };
  if (style === 'tiled') {
    const spots: Array<[number, number]> = [];
    for (let across = -3; across <= 3; across++) {
      // every other row shifted by half a step: a brick pattern, like a banknote
      const shift = across % 2 ? 0.27 : 0;
      for (let along = -3; along <= 3; along++) spots.push([across * 0.21, along * 0.54 + shift]);
    }
    return { length: 0.24, spots };
  }
  return {
    length: 0.5,
    spots: [
      [-0.25, 0],
      [0, 0],
      [0.25, 0],
    ],
  };
}

const FONT = '700 72px system-ui, "Segoe UI", Roboto, Arial, sans-serif';

/** The line drawn as a picture (any letters the phone's font has: ą, ł, ß, ñ…), transparent around. */
export async function watermarkPng(line: string, color: WatermarkColor = 'gray'): Promise<WatermarkImage> {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  ctx.font = FONT;
  const w = Math.ceil(ctx.measureText(line).width) + 48;
  c.width = w;
  c.height = 110;
  ctx.font = FONT;
  ctx.fillStyle = WM_INK[color];
  ctx.textBaseline = 'middle';
  ctx.fillText(line, 24, 56);
  const blob = await new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'),
  );
  const png = new Uint8Array(await blob.arrayBuffer());
  c.width = 0;
  return { png, width: w, height: 110 };
}

/** The same watermark drawn straight onto a page picture (JPG export). */
export function paintWatermark(ctx: CanvasRenderingContext2D, spec: WatermarkSpec, w: number, h: number): void {
  const diag = Math.hypot(w, h);
  const { length, spots } = watermarkSpots(spec.style);
  ctx.save();
  ctx.globalAlpha = WM_OPACITY[spec.strength];
  ctx.fillStyle = WM_INK[spec.color];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // font size so one line covers its share of the diagonal
  ctx.font = FONT;
  const k = (diag * length) / Math.max(1, ctx.measureText(spec.line).width);
  ctx.font = FONT.replace('72px', `${Math.round(72 * k)}px`);
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.atan2(h, w));
  const side = Math.min(w, h);
  for (const [across, along] of spots) ctx.fillText(spec.line, along * side, across * side);
  ctx.restore();
}
