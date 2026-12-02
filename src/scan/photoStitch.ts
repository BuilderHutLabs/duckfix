/**
 * "Paragon" from photos, the canvas side: a small grey copy of a picture for matching, and the photos
 * put together at full size into one tall JPEG: each photo where matching placed it, matched once
 * more exactly along each cut, cut in its gap, then the picture cut to the paper.
 */
import { MAX_CANVAS_PIXELS } from '../export/rasterize';
import { alignAffine, bandPass, type Placed } from './stitch';
import { compose, invert, paperBox, type Mat } from './track';

/** The receipt is never wider than this in the result (px): plenty for print. */
const MAX_WIDTH = 2000;
/**
 * The paper's picture budget: half the canvas limit, so the crop screen can straighten it later
 * without making it smaller again (it reads only what is inside the frame).
 */
const BUDGET = MAX_CANVAS_PIXELS / 2;
/** Half the height of the strip along a cut that is matched exactly (share of a photo's width). */
const BAND = 0.12;
/** The strip is matched at most this wide (px). */
const BAND_W = 620;
/** Width of the quick first put-together, only to find the paper (px). */
const PREVIEW_W = 300;
/**
 * Table kept around the paper found (share of a photo's height above and below, of the paper's width
 * to the sides): if the paper was not found to its very end, the end is still there to frame by hand.
 */
const MARGIN_Y = 0.25;
const MARGIN_X = 0.08;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** `box` with table kept around it (`my` above and below, `mx` to the sides), within `extent`. */
export function withMargin(box: Box, extent: Box, mx: number, my: number): Box {
  return {
    x0: Math.max(extent.x0, box.x0 - mx),
    y0: Math.max(extent.y0, box.y0 - my),
    x1: Math.min(extent.x1, box.x1 + mx),
    y1: Math.min(extent.y1, box.y1 + my),
  };
}

/**
 * Result px per matching px: the photos' own sharpness (`native`), unless the paper (`pw` × `ph`
 * matching px) would get wider than MAX_WIDTH or bigger than `budget` pixels, or the whole picture
 * with the table kept around the paper (`rw` × `rh`) would not fit a canvas.
 */
export function outputScale(native: number, pw: number, ph: number, budget: number = BUDGET, rw = pw, rh = ph): number {
  return Math.min(native, MAX_WIDTH / pw, Math.sqrt(budget / (pw * ph)), Math.sqrt((MAX_CANVAS_PIXELS * 0.9) / (rw * rh)));
}

/** A picture (video or photo) made small (`width` px wide) and grey, with how light it is on average. */
export function grabGray(
  src: CanvasImageSource & {
    width?: number;
    height?: number;
    videoWidth?: number;
    videoHeight?: number;
  },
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

interface Region {
  left: number;
  top: number;
  /** canvas px per matching px */
  S: number;
  W: number;
  H: number;
}

/**
 * The photos (full-size JPEGs, top first) put together. `placed`/`cuts` from placePhotos, in the
 * small-frame pixels of the first photo (`placed[i].w` × `.h` is the small copy's size). First a quick
 * small one finds the paper, then the paper with some table around it is made, as sharp as the photos
 * are. `paper`: where the paper is in the result (shares of its width and height), to start framing
 * from; null when it was not found.
 */
export async function composePhotos(blobs: Blob[], placed: Placed[], cuts: number[]): Promise<{ blob: Blob; paper: Box | null }> {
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
  const S0 = PREVIEW_W / gw;
  const first = await drawPhotos(blobs, placed, cuts, { left, top, S: S0, W: PREVIEW_W, H: Math.max(1, Math.round(gh * S0)) }, 0, false);
  let region: Region;
  try {
    const box = paperOf(first.canvas);
    const extent: Box = { x0: left, y0: top, x1: right, y1: bottom };
    const found: Box = box
      ? { x0: left + box.x / S0, y0: top + box.y / S0, x1: left + (box.x + box.w) / S0, y1: top + (box.y + box.h) / S0 }
      : extent;
    const r = withMargin(found, extent, MARGIN_X * (found.x1 - found.x0), MARGIN_Y * placed[0].h);
    const bw = Math.max(1, r.x1 - r.x0);
    const bh = Math.max(1, r.y1 - r.y0);
    const S = outputScale(first.native, found.x1 - found.x0, found.y1 - found.y0, BUDGET, bw, bh);
    region = { left: r.x0, top: r.y0, S, W: Math.max(1, Math.round(bw * S)), H: Math.max(1, Math.round(bh * S)) };
  } finally {
    first.canvas.width = 0;
  }
  const full = await drawPhotos(blobs, placed, cuts, region, BAND * placed[0].w * region.S, true);
  try {
    // the paper once more, in the finished picture
    const b = paperOf(full.canvas, 0);
    const { width: W, height: H } = full.canvas;
    const paper = b ? { x0: b.x / W, y0: b.y / H, x1: (b.x + b.w) / W, y1: (b.y + b.h) / H } : null;
    return { blob: await toBlob(full.canvas), paper };
  } finally {
    full.canvas.width = 0;
  }
}

/**
 * Draws the photos into `r` (matching px from `r.left`/`r.top`, `r.S` canvas px each), each cut to
 * its part; with `exact`, matched once more along each cut in a strip `B` canvas px high on each side.
 * `native`: photo px per matching px of the first photo.
 */
async function drawPhotos(
  blobs: Blob[],
  placed: Placed[],
  cuts: number[],
  r: Region,
  B: number,
  exact: boolean,
): Promise<{ canvas: HTMLCanvasElement; native: number }> {
  const { left, top, S, W, H } = r;
  const rows = cuts.map((c) => (c - top) * S);
  const bs = Math.min(0.5, BAND_W / W); // the strip's px per canvas px
  const bw = Math.max(8, Math.round(W * bs));
  const bh = Math.max(8, Math.round(2 * B * bs));
  let native = 1;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  let prev: { img: ImageBitmap; m: Mat } | null = null;
  // a correction (canvas px → canvas px) carried over to every later photo
  let corr: Mat = [1, 0, 0, 0, 1, 0];
  try {
    const ctx = c.getContext('2d')!;
    // where no photo reaches stays table-grey (not paper-white): the paper is found without it
    ctx.fillStyle = `rgb(${FILL},${FILL},${FILL})`;
    ctx.fillRect(0, 0, W, H);
    for (const [i, blob] of blobs.entries()) {
      const p = placed[i];
      const img = await createImageBitmap(blob);
      const f = p.w / img.width; // small-frame px per photo px
      if (i === 0) native = 1 / f;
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
      if (exact && prev && i > 0) {
        // the strip along the cut, from both photos made smaller: matched exactly
        const y0 = Math.round(rows[i - 1] - B);
        const a = document.createElement('canvas');
        const b = document.createElement('canvas');
        try {
          const toBand: Mat = [bs, 0, 0, 0, bs, -bs * y0];
          for (const [cv, src] of [
            [a, prev],
            [b, { img, m }],
          ] as const) {
            cv.width = bw;
            cv.height = bh;
            const bctx = cv.getContext('2d', { willReadFrequently: true })!;
            bctx.fillStyle = '#808080';
            bctx.fillRect(0, 0, bw, bh);
            setMat(bctx, compose(toBand, src.m));
            bctx.drawImage(src.img, 0, 0);
          }
          const ta = bandPass(grayOf(a), bw, bh);
          const tb = bandPass(grayOf(b), bw, bh);
          const res = alignAffine(ta, tb, bw, bh);
          if (res && res.ncc >= 0.5) {
            // the strip's centred coordinates ↔ canvas px
            const D: Mat = [bs, 0, -bw / 2, 0, bs, -bs * y0 - bh / 2];
            const Wc = compose(invert(D), compose(res.m as Mat, D));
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
      ctx.imageSmoothingQuality = 'high';
      setMat(ctx, m);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
      prev?.img.close();
      prev = { img, m };
    }
    prev?.img.close();
    prev = null;
    return { canvas: c, native };
  } catch (e) {
    c.width = 0;
    throw e;
  } finally {
    prev?.img.close();
  }
}

/** The fill where no photo reaches (#808080). */
const FILL = 128;

/**
 * Grey of a put-together picture (RGBA) for finding the paper: the fill where no photo reaches is
 * made black, so it is table however dark the paper is.
 */
export function grayForPaper(px: Uint8ClampedArray): Uint8ClampedArray {
  const gray = new Uint8ClampedArray(px.length / 4);
  for (let i = 0; i < gray.length; i++) {
    const [r, g, b] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
    gray[i] = r === FILL && g === FILL && b === FILL ? 0 : (r * 3 + g * 6 + b) / 10;
  }
  return gray;
}

/** Where the paper is in the put-together picture (found on a small grey copy), with a little margin. */
function paperOf(c: HTMLCanvasElement, margin = 2): { x: number; y: number; w: number; h: number } | null {
  const k = Math.min(1, 300 / c.width);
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
    const b = paperBox(grayForPaper(px), w, h);
    if (!b) return null;
    const m = margin; // px of the small copy around the paper
    const x0 = Math.max(0, (b.x0 - m) / k);
    const y0 = Math.max(0, (b.y0 - m) / k);
    const x1 = Math.min(c.width, (b.x1 + m) / k);
    const y1 = Math.min(c.height, (b.y1 + m) / k);
    return {
      x: Math.round(x0),
      y: Math.round(y0),
      w: Math.max(1, Math.round(x1 - x0)),
      h: Math.max(1, Math.round(y1 - y0)),
    };
  } finally {
    s.width = 0;
  }
}
