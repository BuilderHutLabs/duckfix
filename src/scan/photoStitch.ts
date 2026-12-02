/**
 * "Paragon" from photos, the canvas side: a small grey copy of a picture for matching, and the photos
 * put together at full size into one tall JPEG: each photo where matching placed it, matched once
 * more exactly along each cut, cut in its gap, then the picture cut to the paper.
 */
import { MAX_CANVAS_PIXELS } from '../export/rasterize';
import { alignAffine, bandPass, type Placed } from './stitch';
import { compose, invert, paperBox, type Mat } from './track';

/** Width the receipt is brought to in the result (px): sharp enough for print, light enough for a phone. */
const WIDTH = 1240;
/** Half the height of the strip along a cut that is matched exactly, at WIDTH (px). */
const BAND = 150;

/** A picture (video or photo) made small (`width` px wide) and grey, with how light it is on average. */
export function grabGray(
  src: CanvasImageSource & { width?: number; height?: number; videoWidth?: number; videoHeight?: number },
  canvas: HTMLCanvasElement,
  width: number,
): { gray: Uint8ClampedArray; w: number; h: number; light: number } | null {
  const vw = src.videoWidth ?? (src.width as number);
  const vh = src.videoHeight ?? (src.height as number);
  if (!vw || !vh) return null;
  const w = Math.min(width, vw);
  const h = Math.max(1, Math.round((vh * w) / vw));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx?.getImageData) return null;
  ctx.drawImage(src, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8ClampedArray(w * h);
  let sum = 0;
  for (let i = 0; i < gray.length; i++) {
    const v = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
    gray[i] = v;
    sum += v;
  }
  return { gray, w, h, light: sum / gray.length };
}

function toBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', 0.9));
}

function setMat(ctx: CanvasRenderingContext2D, m: Mat) {
  ctx.setTransform(m[0], m[3], m[1], m[4], m[2], m[5]);
}

/** Grey float picture of a canvas region. */
function grayOf(c: HTMLCanvasElement): Float32Array {
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const g = new Float32Array(c.width * c.height);
  for (let i = 0; i < g.length; i++) g[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
  return g;
}

/**
 * The photos (full-size JPEGs, top first) put together. `placed`/`cuts` from placePhotos, in the
 * small-frame pixels of the first photo (`placed[i].w` × `.h` is the small copy's size).
 */
export async function composePhotos(blobs: Blob[], placed: Placed[], cuts: number[]): Promise<Blob> {
  // the picture's extent: all of every photo
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const p of placed)
    for (const [x, y] of [
      [-p.w / 2, -p.h / 2],
      [p.w / 2, -p.h / 2],
      [p.w / 2, p.h / 2],
      [-p.w / 2, p.h / 2],
    ]) {
      const g = p.global;
      const gx = g[0] * x + g[1] * y + g[2];
      const gy = g[3] * x + g[4] * y + g[5];
      left = Math.min(left, gx);
      right = Math.max(right, gx);
      top = Math.min(top, gy);
      bottom = Math.max(bottom, gy);
    }
  const gw = Math.max(1, right - left);
  const gh = Math.max(1, bottom - top);
  const S = Math.min(WIDTH / gw, Math.sqrt(MAX_CANVAS_PIXELS / (gw * gh)));
  const W = Math.max(1, Math.round(gw * S));
  const H = Math.max(1, Math.round(gh * S));
  const rows = cuts.map((c) => (c - top) * S);
  const B = Math.max(40, Math.round((BAND * W) / WIDTH));

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const band = (n: number) => {
    const b = document.createElement('canvas');
    b.width = Math.max(8, Math.round(W / 2));
    b.height = Math.max(8, n);
    return b;
  };
  let prev: { img: ImageBitmap; m: Mat } | null = null;
  // a correction (canvas px → canvas px) carried over to every later photo
  let corr: Mat = [1, 0, 0, 0, 1, 0];
  try {
    const ctx = c.getContext('2d')!;
    // where no photo reaches stays table-grey (not paper-white): the paper is found without it
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, W, H);
    for (const [i, blob] of blobs.entries()) {
      const p = placed[i];
      const img = await createImageBitmap(blob);
      const f = p.w / img.width; // small-frame px per photo px
      const g = p.global;
      // photo px → small frame (from its middle) → the receipt's picture → this canvas
      const base: Mat = [
        S * g[0] * f,
        S * g[1] * f,
        S * (g[2] - g[0] * (p.w / 2) - g[1] * (p.h / 2) - left),
        S * g[3] * f,
        S * g[4] * f,
        S * (g[5] - g[3] * (p.w / 2) - g[4] * (p.h / 2) - top),
      ];
      let m = compose(corr, base);
      if (prev && i > 0) {
        // the strip along the cut, from both photos at half size: matched exactly
        const y0 = Math.round(rows[i - 1] - B);
        const a = band(B);
        const b = band(B);
        try {
          const toBand: Mat = [0.5, 0, 0, 0, 0.5, -0.5 * y0];
          for (const [cv, src] of [
            [a, prev],
            [b, { img, m }],
          ] as const) {
            const bctx = cv.getContext('2d', { willReadFrequently: true })!;
            bctx.fillStyle = '#808080';
            bctx.fillRect(0, 0, cv.width, cv.height);
            setMat(bctx, compose(toBand, src.m));
            bctx.drawImage(src.img, 0, 0);
          }
          const ta = bandPass(grayOf(a), a.width, a.height);
          const tb = bandPass(grayOf(b), b.width, b.height);
          const r = alignAffine(ta, tb, a.width, a.height);
          if (r && r.ncc >= 0.5) {
            // the band's centred coordinates ↔ canvas px
            const D: Mat = [0.5, 0, -a.width / 2, 0, 0.5, -0.5 * y0 - a.height / 2];
            const Wc = compose(invert(D), compose(r.m as Mat, D));
            corr = compose(invert(Wc), corr);
            m = compose(corr, base);
          }
        } finally {
          a.width = 0;
          b.width = 0;
        }
      }
      const from = i === 0 ? 0 : Math.floor(rows[i - 1]);
      const to = i === blobs.length - 1 ? H : Math.ceil(rows[i]);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, from, W, Math.max(0, to - from));
      ctx.clip();
      setMat(ctx, m);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
      prev?.img.close();
      prev = { img, m };
    }
    prev?.img.close();
    prev = null;
    const box = paperOf(c);
    if (!box) return await toBlob(c);
    const out = document.createElement('canvas');
    out.width = box.w;
    out.height = box.h;
    try {
      out.getContext('2d')!.drawImage(c, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      return await toBlob(out);
    } finally {
      out.width = 0;
    }
  } finally {
    prev?.img.close();
    c.width = 0;
  }
}

/** Where the paper is in the put-together picture (found on a small grey copy), with a little margin. */
function paperOf(c: HTMLCanvasElement): { x: number; y: number; w: number; h: number } | null {
  const k = Math.min(1, 200 / c.width);
  const w = Math.max(1, Math.round(c.width * k));
  const h = Math.max(1, Math.round(c.height * k));
  const s = document.createElement('canvas');
  s.width = w;
  s.height = h;
  try {
    const ctx = s.getContext('2d', { willReadFrequently: true });
    if (!ctx?.getImageData) return null;
    ctx.drawImage(c, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const gray = new Uint8ClampedArray(w * h);
    for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
    const b = paperBox(gray, w, h);
    if (!b) return null;
    const m = 2; // px of the small copy around the paper
    const x0 = Math.max(0, (b.x0 - m) / k);
    const y0 = Math.max(0, (b.y0 - m) / k);
    const x1 = Math.min(c.width, (b.x1 + m) / k);
    const y1 = Math.min(c.height, (b.y1 + m) / k);
    return { x: Math.round(x0), y: Math.round(y0), w: Math.max(1, Math.round(x1 - x0)), h: Math.max(1, Math.round(y1 - y0)) };
  } finally {
    s.width = 0;
  }
}
