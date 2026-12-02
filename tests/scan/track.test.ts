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
