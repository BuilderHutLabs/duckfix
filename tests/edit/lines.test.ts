import { describe, expect, it } from 'vitest';
import { findLine, textOnLine, type Gray } from '../../src/edit/lines';
import { FONT_FRAC, LINE_HEIGHT } from '../../src/edit/text';

const W = 600;
const H = 800;
function page(): Gray & { ink(x0: number, x1: number, y0: number, y1: number): void } {
  const lum = new Uint8Array(W * H).fill(255);
  return {
    width: W,
    height: H,
    lum,
    ink(x0, x1, y0, y1) {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) lum[y * W + x] = 20;
    },
  };
}
const dots = (p: ReturnType<typeof page>, x0: number, x1: number, y: number, step = 5) => {
  for (let x = x0; x <= x1; x += step) p.ink(x, x + 1, y, y + 1);
};
/** A word of "letters": blocks from the baseline up, with gaps between letters. */
const word = (p: ReturnType<typeof page>, x0: number, x1: number, base: number) => {
  for (let x = x0; x + 4 <= x1; x += 7) p.ink(x, x + 4, base - 11, base);
};
const at = (x: number, y: number) => ({ x: x / W, y: y / H });

describe('findLine: a line to write on near the finger', () => {
  it('finds a dotted line under the finger: where it starts and ends, and how high it lies', () => {
    const p = page();
    dots(p, 150, 550, 300);
    const l = findLine(p, at(300, 290))!;
    expect(l).not.toBeNull();
    expect(l.x0 * W).toBeCloseTo(150, -1);
    expect(l.x1 * W).toBeCloseTo(552, -1);
    expect(l.y * H).toBeCloseTo(300, 0);
  });

  it('a solid or dashed line too', () => {
    const solid = page();
    solid.ink(100, 500, 400, 400);
    expect(findLine(solid, at(250, 395))!.x0 * W).toBeCloseTo(100, 0);
    const dashed = page();
    for (let x = 100; x < 500; x += 12) dashed.ink(x, x + 6, 400, 401);
    expect(findLine(dashed, at(250, 395))).not.toBeNull();
  });

  it('starts after the label written before it ("Imię i nazwisko: ……")', () => {
    const p = page();
    word(p, 40, 140, 301);
    dots(p, 146, 550, 300);
    const l = findLine(p, at(300, 290))!;
    expect(l.x0 * W).toBeGreaterThanOrEqual(144);
  });

  it('the finger a little above or on the line still finds it; far away it does not', () => {
    const p = page();
    dots(p, 150, 550, 300);
    expect(findLine(p, at(300, 280))).not.toBeNull();
    expect(findLine(p, at(300, 304))).not.toBeNull();
    expect(findLine(p, at(300, 200))).toBeNull();
  });

  it('a line of ordinary text is not a line to write on', () => {
    const p = page();
    for (let x = 40; x < 560; x += 70) word(p, x, x + 55, 300);
    expect(findLine(p, at(300, 295))).toBeNull();
  });

  it('an empty part of the page or a short dash: nothing', () => {
    const p = page();
    expect(findLine(p, at(300, 300))).toBeNull();
    p.ink(280, 300, 300, 300);
    expect(findLine(p, at(290, 295))).toBeNull();
  });

  it('the free room over the line reaches up to what is written above it', () => {
    const p = page();
    dots(p, 150, 550, 260);
    dots(p, 150, 550, 300);
    const l = findLine(p, at(300, 292))!;
    expect(l.y * H).toBeCloseTo(300, 0);
    expect(l.room * H).toBeGreaterThan(30);
    expect(l.room * H).toBeLessThan(42);
  });
});

describe('textOnLine: the text standing on the line', () => {
  const measure = (line: string, px: number) => line.length * 0.5 * px;
  const pageW = 600;
  const pageH = 800;
  const line = { x0: 0.25, x1: 0.92, y: 0.375, room: 0.06 };

  it('starts at the beginning of the line and sits just over it, in the chosen size', () => {
    const b = textOnLine(line, 'Jan Kowalski', 2, pageW, pageH, measure);
    expect(b.x).toBeGreaterThanOrEqual(line.x0);
    expect(b.x).toBeLessThan(line.x0 + 0.01);
    expect(b.h).toBeCloseTo(FONT_FRAC[2] * LINE_HEIGHT);
    // the bottom of the box just under the line (descenders), the letters over it
    expect(b.y + b.h).toBeGreaterThan(line.y);
    expect(b.y + b.h).toBeLessThan(line.y + 0.25 * FONT_FRAC[2]);
  });

  it('little room over the line: smaller letters', () => {
    const b = textOnLine({ ...line, room: 0.02 }, 'Jan', 3, pageW, pageH, measure);
    expect(b.h).toBeLessThan(FONT_FRAC[3] * LINE_HEIGHT);
    expect(b.h).toBeLessThanOrEqual(0.02);
  });

  it('a text longer than the line gets smaller to end with the dots', () => {
    const long = 'ul. Bardzo Długa Nazwa Ulicy 123 m. 45, 00-950 Warszawa';
    const b = textOnLine({ ...line, x1: 0.6 }, long, 3, pageW, pageH, measure);
    expect(b.x + b.w).toBeLessThanOrEqual(0.6 + 1e-9);
    expect(b.h).toBeLessThan(FONT_FRAC[3] * LINE_HEIGHT);
  });
});
