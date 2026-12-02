import { alignAffine, bandPass, placePhotos, seamRow, type StitchPhoto } from '../../src/scan/stitch';
import { prepare } from '../../src/scan/track';
import { frameOf, makeReceipt, type FrameOpts } from './sweepFixture';

const RW = 200;
const RH = 1400;
const FW = 240;
const FH = 426;
const rec = makeReceipt(RW, RH, { seed: 5 });

/** A photo of the receipt from receipt row y down (the receipt 120 px wide unless said otherwise). */
function photo(y: number, o: Partial<FrameOpts> = {}): StitchPhoto & { o: FrameOpts } {
  const opts: FrameOpts = { y, frameW: FW, frameH: FH, paperW: 120, noise: 5, seed: y + 3, ...o };
  const gray = frameOf(rec, RW, RH, opts);
  return { gray, w: FW, h: FH, pic: prepare(gray, FW, FH), o: opts };
}

/** Is receipt row r blank paper (no print) a couple of rows around? */
function blankRow(r: number): boolean {
  for (let y = Math.max(0, Math.round(r) - 1); y <= Math.min(RH - 1, Math.round(r) + 1); y++)
    for (let x = 0; x < RW; x++) if (rec[y * RW + x] < 150) return false;
  return true;
}

/** Bilinear sample of a w × h float picture. */
function sample(src: Float32Array, w: number, h: number, x: number, y: number): number {
  const fx = Math.max(0, Math.min(w - 1.001, x));
  const fy = Math.max(0, Math.min(h - 1.001, y));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const ax = fx - x0;
  const ay = fy - y0;
  const i = y0 * w + x0;
  return (src[i] * (1 - ax) + src[i + 1] * ax) * (1 - ay) + (src[i + w] * (1 - ax) + src[i + w + 1] * ax) * ay;
}

describe('Paragon from photos: the exact match along a cut', () => {
  it('finds a small stretch, lean and move between two strips of the same print', () => {
    const w = 240;
    const h = 120;
    const g = frameOf(rec, RW, RH, { y: 300, frameW: w, frameH: h, paperW: 200, noise: 3 });
    const T = bandPass(Float32Array.from(g), w, h);
    // the other photo: the same print a little wider, leaning, moved (T's point p shows at A·p in I)
    const A = [1.03, 0.02, -3, -0.015, 0.98, 5];
    const I = new Float32Array(w * h);
    const det = A[0] * A[4] - A[1] * A[3];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        // I(q) = T(A⁻¹ q), in coordinates from the middle
        const qx = x - w / 2 - A[2];
        const qy = y - h / 2 - A[5];
        const px = (A[4] * qx - A[1] * qy) / det;
        const py = (-A[3] * qx + A[0] * qy) / det;
        I[y * w + x] = sample(T, w, h, px + w / 2, py + h / 2);
      }
    const r = alignAffine(T, I, w, h)!;
    expect(r).not.toBeNull();
    for (const [i, v] of A.entries()) expect(Math.abs(r.m[i] - v)).toBeLessThan(i === 2 || i === 5 ? 0.4 : 0.006);
    expect(r.ncc).toBeGreaterThan(0.9);
  });

  it('two unrelated strips: no match', () => {
    const w = 240;
    const h = 120;
    const a = bandPass(Float32Array.from(frameOf(rec, RW, RH, { y: 100, frameW: w, frameH: h, paperW: 200, noise: 3 })), w, h);
    const b = bandPass(Float32Array.from(frameOf(rec, RW, RH, { y: 900, frameW: w, frameH: h, paperW: 200, noise: 3 })), w, h);
    const r = alignAffine(a, b, w, h);
    expect(r === null || r.ncc < 0.5).toBe(true);
  });
});

describe('Paragon from photos: where to cut', () => {
  it('in a blank gap between lines of print, never through one (short lines count too)', () => {
    for (const y of [100, 380, 640]) {
      const p = photo(y);
      const cut = seamRow(p, FH * 0.4);
      // the photo's row → receipt row (120 px wide receipt of 200: 0.6 px per row)
      expect(blankRow(y + cut / 0.6)).toBe(true);
    }
  });
});

describe('Paragon from photos: three photos one under another', () => {
  // each photo a bit closer or further, leaning a little, the hand a little to the side
  const photos = [photo(0), photo(380, { paperW: 126, tiltDeg: 1.2, dx: 6 }), photo(740, { paperW: 115, tiltDeg: -1, dx: -5 })];

  it('every pair matches, every cut falls in a gap', () => {
    const r = placePhotos(photos);
    for (const a of r.agree) expect(a).toBeGreaterThan(0.6);
    expect(r.cuts).toHaveLength(2);
    // the picture's rows are the first photo's (0.6 px per receipt row), from its middle
    for (const c of r.cuts) expect(blankRow((c + FH / 2) / 0.6)).toBe(true);
  });

  it('each photo sits where it was taken (its top, in the first photo’s pixels)', () => {
    const r = placePhotos(photos);
    photos.forEach((p, i) => {
      const g = r.placed[i].global;
      const top = g[3] * 0 + g[4] * (-FH / 2) + g[5] + FH / 2; // its top middle
      expect(Math.abs(top - p.o.y * 0.6)).toBeLessThan(3);
    });
  });
});
