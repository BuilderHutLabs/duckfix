import { align, apply, invert, paperBox, prepare } from '../../src/scan/track';
import { frameOf, makeReceipt } from './sweepFixture';

const RW = 200;
const RH = 1200;
const rec = makeReceipt(RW, RH);
const frame = (y: number, paperW = 100, tiltDeg = 0) =>
  prepare(frameOf(rec, RW, RH, { y, frameW: 160, frameH: 240, paperW, noise: 6, seed: y + 1, tiltDeg }), 160, 240);

describe('Paragon: matching two pictures of the receipt', () => {
  it('finds how far down the second one is, also when the phone came closer and turned a little', () => {
    const a = frame(100);
    const b = frame(180, 106, 1.5); // 80 receipt rows further down, a bit bigger, turned
    const r = align(a, b, [1, 0, 0, 0, 1, -30], 0.35);
    expect(r.ncc).toBeGreaterThan(0.8);
    // b's top lies 80 receipt rows (40 px of a) down a
    const down = apply(invert(r.m), 0, -120).y + 120;
    expect(Math.abs(down - 40)).toBeLessThan(2);
    expect(Math.abs(Math.hypot(r.m[0], r.m[3]) - 1.06)).toBeLessThan(0.02);
  });

  it('two different parts of the receipt: no match', () => {
    expect(align(frame(100), frame(900), [1, 0, 0, 0, 1, -30], 0.2).ncc).toBeLessThan(0.65);
  });
});

describe('Paragon: the paper in a picture', () => {
  it('the table around it is left out', () => {
    const w = 200;
    const h = 300;
    const g = new Uint8ClampedArray(w * h).fill(90); // table
    for (let y = 40; y < 280; y++) for (let x = 50; x < 150; x++) g[y * w + x] = (x + y) % 9 ? 235 : 60; // paper with print
    const b = paperBox(g, w, h)!;
    expect(Math.abs(b.x0 - 50)).toBeLessThanOrEqual(3);
    expect(Math.abs(b.x1 - 150)).toBeLessThanOrEqual(3);
    expect(Math.abs(b.y0 - 40)).toBeLessThanOrEqual(3);
    expect(Math.abs(b.y1 - 280)).toBeLessThanOrEqual(3);
  });

  it('no paper to be seen: nothing to cut', () => {
    expect(paperBox(new Uint8ClampedArray(100 * 100).fill(90), 100, 100)).toBeNull();
  });
});

describe('Paragon: the paper in a long put-together picture', () => {
  /** A long receipt on a table: paper from `px0` to `px1`, rows `py0`..`py1`, lit `topLight`..`bottomLight`. */
  const longPicture = (o: {
    w: number;
    h: number;
    px0: number;
    px1: number;
    py0: number;
    py1: number;
    topLight: number;
    bottomLight: number;
    shadow?: (t: number) => number;
    noise?: number;
  }) => {
    const g = new Uint8ClampedArray(o.w * o.h);
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
    for (let y = 0; y < o.h; y++) {
      const t = y / o.h;
      const light = (o.topLight + (o.bottomLight - o.topLight) * t) * (o.shadow ? o.shadow(t) : 1); // less light at the top (the phone's shadow)
      for (let x = 0; x < o.w; x++) {
        const onPaper = x >= o.px0 && x < o.px1 && y >= o.py0 && y < o.py1;
        // the table a little darker too where the light is less; wood grain in stripes
        const table = (60 + 40 * Math.sin(x * 0.7 + y * 0.05) ** 2) * (light / 235);
        const text = onPaper && y % 14 < 3 && (x * 13 + y) % 7 < 4; // short lines of print
        g[y * o.w + x] = Math.round((onPaper ? (text ? 70 : light) : table) + (rnd() - 0.5) * (o.noise ?? 12));
      }
    }
    return g;
  };

  it('a receipt darker at the top than at the bottom: its top is kept', () => {
    const o = { w: 140, h: 900, px0: 25, px1: 120, py0: 60, py1: 860, topLight: 165, bottomLight: 240 };
    const b = paperBox(longPicture(o), o.w, o.h)!;
    expect(Math.abs(b.y0 - o.py0)).toBeLessThanOrEqual(6);
    expect(Math.abs(b.y1 - o.py1)).toBeLessThanOrEqual(6);
    expect(Math.abs(b.x0 - o.px0)).toBeLessThanOrEqual(4);
    expect(Math.abs(b.x1 - o.px1)).toBeLessThanOrEqual(4);
  });

  it('a deep shadow over the top that fades quickly: the top is kept', () => {
    // light at the top is 55% of the rest, back to full a quarter of the way down
    const o = {
      w: 140,
      h: 900,
      px0: 25,
      px1: 120,
      py0: 20,
      py1: 880,
      topLight: 235,
      bottomLight: 235,
      shadow: (t: number) => Math.min(1, 0.55 + 1.8 * t),
    };
    const b = paperBox(longPicture(o), o.w, o.h)!;
    expect(Math.abs(b.y0 - o.py0)).toBeLessThanOrEqual(6);
    expect(Math.abs(b.y1 - o.py1)).toBeLessThanOrEqual(6);
  });

  it('a dim, grainy top and black where no photo reached at the sides: the top is kept', () => {
    const o = {
      w: 140,
      h: 900,
      px0: 30,
      px1: 110,
      py0: 20,
      py1: 880,
      topLight: 235,
      bottomLight: 235,
      noise: 40,
      shadow: (t: number) => Math.min(1, 0.5 + 1.5 * t),
    };
    const g = longPicture(o);
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (x < 8 || x >= o.w - 6) g[y * o.w + x] = 0;
    const b = paperBox(g, o.w, o.h)!;
    expect(Math.abs(b.y0 - o.py0)).toBeLessThanOrEqual(8);
    expect(Math.abs(b.x0 - o.px0)).toBeLessThanOrEqual(5);
    expect(Math.abs(b.x1 - o.px1)).toBeLessThanOrEqual(5);
  });

  it('a receipt that fills most of the width: its top and bottom are found, not cut into', () => {
    const o = { w: 140, h: 900, px0: 8, px1: 134, py0: 40, py1: 870, topLight: 215, bottomLight: 230 };
    const b = paperBox(longPicture(o), o.w, o.h)!;
    expect(Math.abs(b.y0 - o.py0)).toBeLessThanOrEqual(6);
    expect(Math.abs(b.y1 - o.py1)).toBeLessThanOrEqual(6);
  });

  it('light wood around the receipt: the wood is not taken for paper', () => {
    const o = { w: 140, h: 600, px0: 30, px1: 110, py0: 80, py1: 540, topLight: 235, bottomLight: 235 };
    const g = longPicture(o);
    for (let y = 0; y < o.h; y++)
      for (let x = 0; x < o.w; x++)
        if (!(x >= o.px0 && x < o.px1 && y >= o.py0 && y < o.py1)) g[y * o.w + x] = 150 + 40 * (Math.sin(x * 0.5) > 0 ? 1 : 0);
    const b = paperBox(g, o.w, o.h)!;
    expect(Math.abs(b.y0 - o.py0)).toBeLessThanOrEqual(6);
    expect(Math.abs(b.x0 - o.px0)).toBeLessThanOrEqual(4);
    expect(Math.abs(b.x1 - o.px1)).toBeLessThanOrEqual(4);
  });
});
