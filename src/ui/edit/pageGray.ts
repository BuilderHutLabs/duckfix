import type { Gray } from '../../edit/lines';
import { rotatedBox } from '../../export/rasterize';
import { releaseCanvas } from '../../imaging/render';

/** Longest side of the grey copy of the page looked at for lines to write on (px). */
const MAX_SIDE = 1400;

/**
 * The preview picture as the saved page sees it (turned and straightened, the page box being the
 * bounding box of the turned picture), in grey levels, for "Pisanie na kropkach". Null when the
 * picture is not ready or the browser cannot read it.
 */
export function pageGray(img: HTMLImageElement | null, angleDeg: number): Gray | null {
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
    const lum = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
    return { width: canvas.width, height: canvas.height, lum };
  } catch {
    return null; // a picture the canvas may not read
  } finally {
    releaseCanvas(canvas);
  }
}
