/**
 * "Paragon" from a few photos: how each photo sits against the one before it (taken with an overlap),
 * and where to cut between them: in a blank gap between two lines of print, never through a line.
 * Along each cut the two photos are matched once more, exactly, on the full-size pictures (a phone
 * tilts a little differently each time, so a match of the whole photo is not exact everywhere).
 */
import { IDENTITY, align, apply, blurBox, compose, invert, type Mat, type Pyr } from './track';

/** A photo ready for stitching: the small grey copy (w × h) and the same prepared for matching. */
export type StitchPhoto = { gray: Uint8ClampedArray; w: number; h: number; pic: Pyr };

/**
 * How photo `b` sits against photo `a` (a's points → b's points; b shows more of the receipt below
 * a, the phone moved down): tried from several overlaps, the best agreement wins.
 */
export function matchPhotos(a: Pyr, b: Pyr): { m: Mat; ncc: number } {
  const h = a.levels[0].h * 2;
  let best = { m: IDENTITY as Mat, ncc: -1 };
  // the phone may also have come closer or gone away between the photos
  for (const s of [1, 0.92, 1.08])
    for (let f = 0.15; f <= 0.9; f += 0.1) {
      const r = align(a, b, [s, 0, 0, 0, s, -f * h], 0.08);
      if (r.ncc > best.ncc) best = r;
    }
  return best;
}

/** The paper's columns in a small grey photo: light in many rows (the table is darker). */
function paperColumns(p: StitchPhoto): { x0: number; x1: number } {
  const { gray, w, h } = p;
  const hist = new Float64Array(256);
  for (const v of gray) hist[v]++;
  const at = (share: number) => {
    let n = 0;
    for (let i = 0; i < 256; i++) if ((n += hist[i]) >= gray.length * share) return i;
    return 255;
  };
  const lo = at(0.2);
  const hi = at(0.98);
  const thr = lo + (hi - lo) * 0.55;
  let x0 = -1;
  let x1 = -1;
  for (let x = 0; x < w; x++) {
    let n = 0;
    for (let y = 0; y < h; y += 2) if (gray[y * w + x] > thr) n++;
    if (n >= h / 2 / 3) {
      if (x0 < 0) x0 = x;
      x1 = x + 1;
    }
  }
  return x0 < 0 || x1 - x0 < w * 0.15 ? { x0: Math.round(w * 0.2), x1: Math.round(w * 0.8) } : { x0, x1 };
}

/** Details kept, light and shadows taken away (a w × h grey picture): print stands out, paper is ~0. */
export function bandPass(src: Float32Array, w: number, h: number): Float32Array {
  const soft = blurBox(src, w, h, 1);
  const slow = blurBox(src, w, h, 6);
  const out = new Float32Array(src.length);
  for (let i = 0; i < out.length; i++) out[i] = soft[i] - slow[i];
  return out;
}

/**
 * The row (in photo `a`'s pixels, from its top) to cut at between `a` and the next photo whose top
 * lies at row `from` of `a`: a blank gap of the paper in the middle of the overlap. A row counts as
 * blank only if no part of its width has print (a short price at the right side counts as print).
 */
export function seamRow(a: StitchPhoto, from: number): number {
  const { w, h } = a;
  const bp = bandPass(Float32Array.from(a.gray), w, h);
  const cols = paperColumns(a);
  const c0 = Math.max(2, cols.x0 + 2);
  const c1 = Math.min(w - 2, cols.x1 - 2);
  const blocks = 8;
  const bw = Math.max(1, (c1 - c0) / blocks);
  // per row, its most printed part
  const ink = new Float64Array(h);
  for (let y = 0; y < h; y++) {
    let most = 0;
    for (let b = 0; b < blocks; b++) {
      const x0 = Math.round(c0 + b * bw);
      const x1 = Math.round(c0 + (b + 1) * bw);
      let s = 0;
      for (let x = x0; x < x1; x++) s += Math.abs(bp[y * w + x]);
      most = Math.max(most, s / Math.max(1, x1 - x0));
    }
    ink[y] = most;
  }
  const span = h - from;
  // the middle 60% of the overlap: away from both photos' edges
  const lo = Math.max(3, Math.floor(from + span * 0.2));
  const hi = Math.min(h - 4, Math.ceil(from + span * 0.8));
  if (hi <= lo) return (from + h) / 2;
  const mid = (lo + hi) / 2;
  let best = lo;
  let bestE = Infinity;
  for (let y = lo; y <= hi; y++) {
    // a gap is clear over a few rows, not just one
    let e = 0;
    for (let d = -2; d <= 2; d++) e = Math.max(e, ink[y + d]);
    // of equally clear rows, the one nearer the middle of the overlap
    e += Math.abs(y - mid) * 1e-3;
    if (e < bestE) {
      bestE = e;
      best = y;
    }
  }
  return best;
}

type Level = { d: Float32Array; w: number; h: number; gx: Float32Array; gy: Float32Array };

function withGradients(d: Float32Array, w: number, h: number): Level {
  const gx = new Float32Array(d.length);
  const gy = new Float32Array(d.length);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      gx[i] = (d[i + 1] - d[i - 1]) / 2;
      gy[i] = (d[i + w] - d[i - w]) / 2;
    }
  return { d, w, h, gx, gy };
}

function halve(d: Float32Array, w: number, h: number): Float32Array {
  const hw = w >> 1;
  const hh = h >> 1;
  const o = new Float32Array(hw * hh);
  for (let y = 0; y < hh; y++)
    for (let x = 0; x < hw; x++) {
      const i = 2 * y * w + 2 * x;
      o[y * hw + x] = (d[i] + d[i + 1] + d[i + w] + d[i + w + 1]) / 4;
    }
  return o;
}

function bilinear(L: { d: Float32Array; w: number }, qx: number, qy: number): number {
  const x0 = qx | 0;
  const y0 = qy | 0;
  const ax = qx - x0;
  const ay = qy - y0;
  const j = y0 * L.w + x0;
  return (L.d[j] * (1 - ax) + L.d[j + 1] * ax) * (1 - ay) + (L.d[j + L.w] * (1 - ax) + L.d[j + L.w + 1] * ax) * ay;
}

/**
 * How picture `I` sits against picture `T` (both w × h, band-passed): T's point p (from the middle)
 * shows at A·p in I, A = [a b c; d e f]. Gauss-Newton on two sizes; null when it does not settle on
 * a small correction.
 */
export function alignAffine(
  T: Float32Array,
  I: Float32Array,
  w: number,
  h: number,
  init: number[] = [1, 0, 0, 0, 1, 0],
): { m: number[]; ncc: number } | null {
  const Ts = [withGradients(T, w, h), withGradients(halve(T, w, h), w >> 1, h >> 1)];
  const Is = [withGradients(I, w, h), withGradients(halve(I, w, h), w >> 1, h >> 1)];
  let m = [...init];
  for (let l = 1; l >= 0; l--) {
    const t = Ts[l];
    const im = Is[l];
    const sc = 2 ** l;
    let ml = [m[0], m[1], m[2] / sc, m[3], m[4], m[5] / sc];
    const cx = t.w / 2;
    const cy = t.h / 2;
    const step = l === 0 ? 2 : 1;
    for (let it = 0; it < 40; it++) {
      const H = new Float64Array(36);
      const g = new Float64Array(6);
      let n = 0;
      for (let y = 2; y < t.h - 2; y += step) {
        const py = y - cy;
        for (let x = 2; x < t.w - 2; x += step) {
          const px = x - cx;
          const qx = ml[0] * px + ml[1] * py + ml[2] + cx;
          const qy = ml[3] * px + ml[4] * py + ml[5] + cy;
          if (qx < 0 || qy < 0 || qx >= im.w - 1 || qy >= im.h - 1) continue;
          const i = y * t.w + x;
          const e = bilinear(im, qx, qy) - t.d[i];
          const tx = t.gx[i];
          const ty = t.gy[i];
          const sd = [tx * px, tx * py, tx, ty * px, ty * py, ty];
          for (let r = 0; r < 6; r++) {
            g[r] += sd[r] * e;
            for (let c = r; c < 6; c++) H[r * 6 + c] += sd[r] * sd[c];
          }
          n++;
        }
      }
      if (n < 100) return null;
      for (let r = 0; r < 6; r++) for (let c = 0; c < r; c++) H[r * 6 + c] = H[c * 6 + r];
      const dp = solve(H, g, 6);
      if (!dp) return null;
      // m ← m ∘ W(dp)⁻¹
      const W = [1 + dp[0], dp[1], dp[2], dp[3], 1 + dp[4], dp[5]];
      const det = W[0] * W[4] - W[1] * W[3];
      if (Math.abs(det) < 1e-9) return null;
      const iv = [W[4] / det, -W[1] / det, 0, -W[3] / det, W[0] / det, 0];
      iv[2] = -(iv[0] * W[2] + iv[1] * W[5]);
      iv[5] = -(iv[3] * W[2] + iv[4] * W[5]);
      ml = [
        ml[0] * iv[0] + ml[1] * iv[3],
        ml[0] * iv[1] + ml[1] * iv[4],
        ml[0] * iv[2] + ml[1] * iv[5] + ml[2],
        ml[3] * iv[0] + ml[4] * iv[3],
        ml[3] * iv[1] + ml[4] * iv[4],
        ml[3] * iv[2] + ml[4] * iv[5] + ml[5],
      ];
      if (Math.abs(dp[2]) + Math.abs(dp[5]) < 0.005 && Math.abs(dp[0]) + Math.abs(dp[1]) + Math.abs(dp[3]) + Math.abs(dp[4]) < 1e-5) break;
    }
    m = [ml[0], ml[1], ml[2] * sc, ml[3], ml[4], ml[5] * sc];
  }
  // a cut is matched by a small correction, not a different place
  if (Math.abs(m[0] - 1) > 0.1 || Math.abs(m[4] - 1) > 0.1 || Math.abs(m[1]) > 0.1 || Math.abs(m[3]) > 0.1) return null;
  if (Math.abs(m[2]) > w * 0.2 || Math.abs(m[5]) > h * 0.2) return null;
  return { m, ncc: correlation(Ts[0], Is[0], m) };
}

function solve(A: Float64Array, b: Float64Array, n: number): number[] | null {
  const M = Array.from({ length: n }, (_, r) => [...Array.from({ length: n }, (_, c) => A[r * n + c]), b[r]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / M[i][i]);
}

/** Correlation of T and the moved I where they overlap (0 with too little overlap). */
function correlation(t: Level, im: Level, m: number[]): number {
  let st = 0;
  let si = 0;
  let stt = 0;
  let sii = 0;
  let sti = 0;
  let n = 0;
  const cx = t.w / 2;
  const cy = t.h / 2;
  for (let y = 2; y < t.h - 2; y += 2)
    for (let x = 2; x < t.w - 2; x += 2) {
      const qx = m[0] * (x - cx) + m[1] * (y - cy) + m[2] + cx;
      const qy = m[3] * (x - cx) + m[4] * (y - cy) + m[5] + cy;
      if (qx < 0 || qy < 0 || qx >= im.w - 1 || qy >= im.h - 1) continue;
      const v = bilinear(im, qx, qy);
      const tv = t.d[y * t.w + x];
      st += tv;
      si += v;
      stt += tv * tv;
      sii += v * v;
      sti += tv * v;
      n++;
    }
  if (n < (((t.w - 4) * (t.h - 4)) / 4) * 0.3) return 0;
  const cov = sti - (st * si) / n;
  const vt = stt - (st * st) / n;
  const vi = sii - (si * si) / n;
  return vt > 0 && vi > 0 ? cov / Math.sqrt(vt * vi) : 0;
}

/** Where a photo sits in the receipt's picture (the first photo's small pixels, from its middle). */
export type Placed = { global: Mat; w: number; h: number };

/**
 * The photos placed one under another: each one's place in the receipt's picture, and the rows of
 * the picture where one photo gives way to the next (cut in a gap between lines).
 */
export function placePhotos(photos: StitchPhoto[]): { placed: Placed[]; cuts: number[]; agree: number[] } {
  const placed: Placed[] = [];
  const cuts: number[] = [];
  const agree: number[] = [];
  let g: Mat = IDENTITY;
  photos.forEach((p, i) => {
    if (i > 0) {
      const a = photos[i - 1];
      const whole = matchPhotos(a.pic, p.pic);
      agree.push(whole.ncc);
      // where the new photo's top lies in the previous one (rows from its top), and the cut there
      const topInPrev = apply(invert(whole.m), 0, -a.h / 2).y + a.h / 2;
      const cut = seamRow(a, Math.max(0, topInPrev));
      cuts.push(apply(g, 0, cut - a.h / 2).y);
      g = compose(g, invert(whole.m));
    }
    placed.push({ global: g, w: p.w, h: p.h });
  });
  return { placed, cuts, agree };
}
