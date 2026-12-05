import type { Gray } from '../../edit/lines';
import type { Rgba } from '../../edit/fixText';
import type { Box } from '../../model/document';
import { rotatedBox } from '../../export/rasterize';
import { releaseCanvas } from '../../imaging/render';

/** Longest side of the copy of the page that is looked at (px). */
const MAX_SIDE = 1400;

/**
 * The preview picture as the saved page sees it (turned and straightened, the page box being the
 * bounding box of the turned picture), in RGBA. Null when the picture is not ready or the browser
 * cannot read it.
 */
export function pageImage(img: HTMLImageElement | null, angleDeg: number): Rgba | null {
  if (!img) return null;
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!nw || !nh) return null;
  const s = Math.min(1, MAX_SIDE / Math.max(nw, nh));
  const box = rotatedBox(nw * s, nh * s, angleDeg);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(box.w));
  canvas.height = Math.max(1, Math.round(box.h));
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.drawImage(img, (-nw * s) / 2, (-nh * s) / 2, nw * s, nh * s);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { width: canvas.width, height: canvas.height, data };
  } catch {
    return null; // a picture the canvas may not read
  } finally {
    releaseCanvas(canvas);
  }
}

/** The same page in grey levels, for "Pisanie na kropkach". */
export function grayOf(img: Rgba): Gray {
  const { width, height, data } = img;
  const lum = new Uint8Array(width * height);
  for (let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
  return { width, height, lum };
}

export function pageGray(img: HTMLImageElement | null, angleDeg: number): Gray | null {
  const rgba = pageImage(img, angleDeg);
  return rgba ? grayOf(rgba) : null;
}

/** A part of the page (fractions) as a picture, for the "Przed / Po" of "Popraw tekst". */
export function cropUrl(img: Rgba, box: Box): string | null {
  const x = Math.max(0, Math.floor(box.x * img.width));
  const y = Math.max(0, Math.floor(box.y * img.height));
  const w = Math.min(img.width - x, Math.ceil(box.w * img.width));
  const h = Math.min(img.height - y, Math.ceil(box.h * img.height));
  if (w < 1 || h < 1) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const part = ctx.createImageData(w, h);
    for (let row = 0; row < h; row++) {
      const from = ((y + row) * img.width + x) * 4;
      part.data.set(img.data.subarray(from, from + w * 4), row * w * 4);
    }
    ctx.putImageData(part, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    releaseCanvas(canvas);
  }
}
