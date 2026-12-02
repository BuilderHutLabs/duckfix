import { releaseCanvas } from '../imaging/render';
import { toGray } from '../imaging/gray';
import { MAX_CANVAS_PIXELS } from '../export/rasterize';
import { detectQuad } from './detectQuad';
import { enhance, type ScanLook } from './enhance';
import { applyHomography, homography, warpSize, type Quad } from './quad';

/** A decoded camera photo: upright (EXIF applied) bitmap plus an object URL for display. */
export interface Photo {
  width: number;
  height: number;
  url: string;
  bitmap: ImageBitmap;
  close(): void;
}

/** Longest side of the copy the sheet is searched in. */
const DETECT_SIDE = 320;
/**
 * Working size of a camera photo (longest side). Phones shoot 12–50 MP; keeping that decoded
 * several times over (preview, detection, warp) ran Android out of memory. 2400 px is ~300 dpi on A4.
 */
export const WORK_SIDE = 2400;
/** The crop screen shows a small copy, not the original photo. */
const PREVIEW_SIDE = 1600;
/** Longest side of the source copy the warp samples from (iPad memory). */
const SOURCE_SIDE = 3200;
const JPEG_QUALITY = 0.85;

function canvas(w: number, h: number): HTMLCanvasElement {
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}

async function decodeFull(file: Blob): Promise<ImageBitmap> {
  // e.g. HEIC where createImageBitmap cannot decode it but <img> can (Safari)
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await createImageBitmap(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A long, narrow picture (a receipt): kept at full size, as far as this many pixels (a put-together receipt fits). */
export const LONG_PIXELS = MAX_CANVAS_PIXELS * 0.9;
const isLongNarrow = (w: number, h: number) => Math.max(w, h) > 2 * Math.min(w, h);

/**
 * Shrinks a bitmap that is over the working size (a long, narrow one: over LONG_PIXELS);
 * the big one is freed at once.
 */
async function shrink(bmp: ImageBitmap): Promise<ImageBitmap> {
  const long = Math.max(bmp.width, bmp.height);
  let k: number;
  if (isLongNarrow(bmp.width, bmp.height)) {
    k = Math.sqrt(LONG_PIXELS / (bmp.width * bmp.height));
    if (k >= 1) return bmp;
  } else {
    // resizeWidth fixes only the width, so a portrait photo may come back 2400×3200: that is fine
    if (long <= (WORK_SIDE * 4) / 3) return bmp;
    k = WORK_SIDE / long;
  }
  const c = canvas(Math.max(1, Math.floor(bmp.width * k)), Math.max(1, Math.floor(bmp.height * k)));
  try {
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return await createImageBitmap(c);
  } finally {
    releaseCanvas(c);
  }
}

async function decode(file: Blob): Promise<ImageBitmap> {
  let bmp: ImageBitmap;
  try {
    // decode straight at the working size (Chrome/Android downsamples while decoding)
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: WORK_SIDE, resizeQuality: 'high' });
    if (isLongNarrow(bmp.width, bmp.height)) {
      // a long receipt: 2400 px across would blow it up and the working size then crush it, so it
      // is decoded at its own size instead (such a picture is not big: it is narrow)
      bmp.close();
      bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    }
  } catch {
    bmp = await decodeFull(file);
  }
  return shrink(bmp);
}

/**
 * Preview px per photo px: the long side at most PREVIEW_SIDE, but a long, narrow picture (a receipt)
 * keeps at least 800 px across (up to 6000 px long), so its ends can be read magnified.
 */
export function previewScale(w: number, h: number): number {
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  return Math.min(1, Math.max(PREVIEW_SIDE / long, Math.min(800 / short, 6000 / long)));
}

async function previewUrl(bmp: ImageBitmap): Promise<string> {
  const k = previewScale(bmp.width, bmp.height);
  const c = canvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
  try {
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', 0.8),
    );
    return URL.createObjectURL(blob);
  } finally {
    releaseCanvas(c);
  }
}

export async function loadPhoto(file: Blob): Promise<Photo> {
  const bitmap = await decode(file);
  let url: string;
  try {
    url = await previewUrl(bitmap);
  } catch (e) {
    bitmap.close();
    throw e;
  }
  return {
    width: bitmap.width,
    height: bitmap.height,
    url,
    bitmap,
    close() {
      bitmap.close();
      URL.revokeObjectURL(url);
    },
  };
}

/** Sheet corners in photo pixels, searched in a ≤ 400 px grey copy; null when not found. */
export function findSheet(photo: Photo): Quad | null {
  const k = Math.min(1, DETECT_SIDE / Math.max(photo.width, photo.height));
  const c = canvas(Math.max(1, Math.round(photo.width * k)), Math.max(1, Math.round(photo.height * k)));
  try {
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(photo.bitmap, 0, 0, c.width, c.height);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    const q = detectQuad(toGray(px, c.width, c.height), px);
    return q && (q.map((p) => ({ x: p.x / k, y: p.y / k })) as Quad);
  } finally {
    releaseCanvas(c);
  }
}

/** The frame's bounding box in the photo (whole pixels, a pixel of room around it, within the photo). */
export function frameBox(q: Quad, pw: number, ph: number): { x: number; y: number; w: number; h: number } {
  const x = Math.max(0, Math.floor(Math.min(...q.map((p) => p.x))) - 1);
  const y = Math.max(0, Math.floor(Math.min(...q.map((p) => p.y))) - 1);
  const x1 = Math.min(pw, Math.ceil(Math.max(...q.map((p) => p.x))) + 1);
  const y1 = Math.min(ph, Math.ceil(Math.max(...q.map((p) => p.y))) + 1);
  return { x, y, w: Math.max(1, x1 - x), h: Math.max(1, y1 - y) };
}

/**
 * Straightens the sheet inside `q` (photo pixels) into an upright JPEG, at most `maxSide` px on its
 * long side, sampled from a copy at most `sourceSide` px (both within the canvas budget).
 */
export async function warpToBlob(
  photo: Photo,
  q: Quad,
  filter: ScanLook = 'whiten',
  maxSide = 2400,
  sourceSide = SOURCE_SIDE,
): Promise<Blob> {
  const { w, h } = warpSize(q, maxSide);
  // sample from a copy of only what is inside the frame, no larger than needed (and within the
  // canvas budget): the table around a receipt does not take its sharpness
  const b = frameBox(q, photo.width, photo.height);
  const k = Math.min(1, sourceSide / Math.max(b.w, b.h), Math.sqrt(MAX_CANVAS_PIXELS / 2 / (b.w * b.h)));
  const sw = Math.max(1, Math.round(b.w * k));
  const sh = Math.max(1, Math.round(b.h * k));
  const src = canvas(sw, sh);
  const out = canvas(w, h);
  try {
    const sctx = src.getContext('2d', { willReadFrequently: true })!;
    sctx.drawImage(photo.bitmap, b.x, b.y, b.w, b.h, 0, 0, sw, sh);
    const s = sctx.getImageData(0, 0, sw, sh).data;
    releaseCanvas(src);

    const octx = out.getContext('2d')!;
    const o = octx.createImageData(w, h);
    // output pixel -> photo pixel (scaled copy)
    const rect: Quad = [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
    const H = homography(rect, q.map((p) => ({ x: (p.x - b.x) * k, y: (p.y - b.y) * k })) as Quad);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = applyHomography(H, { x: x + 0.5, y: y + 0.5 });
        const fx = Math.min(sw - 1.001, Math.max(0, p.x - 0.5));
        const fy = Math.min(sh - 1.001, Math.max(0, p.y - 0.5));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const ax = fx - x0;
        const ay = fy - y0;
        const i00 = (y0 * sw + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sw * 4;
        const i11 = i01 + 4;
        const di = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const top = s[i00 + c] + (s[i10 + c] - s[i00 + c]) * ax;
          const bot = s[i01 + c] + (s[i11 + c] - s[i01 + c]) * ax;
          o.data[di + c] = top + (bot - top) * ay;
        }
        o.data[di + 3] = 255;
      }
    }
    enhance(o.data, w, h, filter);
    octx.putImageData(o, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      out.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', JPEG_QUALITY),
    );
  } finally {
    releaseCanvas(src);
    releaseCanvas(out);
  }
}

/** Small straightened copy with the chosen look, for the crop screen preview (object URL). */
export async function warpPreview(photo: Photo, q: Quad, filter: ScanLook): Promise<string> {
  return URL.createObjectURL(await warpToBlob(photo, q, filter, 520));
}
