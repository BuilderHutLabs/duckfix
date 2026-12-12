import { describe, expect, it } from 'vitest';
import { findCheckbox, tickInBox } from '../../src/edit/boxes';
import type { Gray } from '../../src/edit/lines';

/** A white page of 600 × 850 px. */
function page(): Gray {
  return { width: 600, height: 850, lum: new Uint8Array(600 * 850).fill(255) };
}
const ink = (g: Gray, x: number, y: number) => (g.lum[y * g.width + x] = 20);
/** An empty box with a 2 px outline, like a form's kratka. */
function square(g: Gray, x0: number, y0: number, side: number) {
  for (let i = 0; i <= side; i++)
    for (const t of [0, 1]) {
      ink(g, x0 + i, y0 + t);
      ink(g, x0 + i, y0 + side - t);
      ink(g, x0 + t, y0 + i);
      ink(g, x0 + side - t, y0 + i);
    }
}
const at = (x: number, y: number) => ({ x: x / 600, y: y / 850 });

describe('findCheckbox: the kratka under the finger', () => {
  it('finds the box tapped inside', () => {
    const g = page();
    square(g, 100, 200, 16);
    const b = findCheckbox(g, at(108, 208))!;
    expect(b).not.toBeNull();
    expect(b.x * 600).toBeCloseTo(100, 0);
    expect(b.y * 850).toBeCloseTo(200, 0);
    expect(b.w * 600).toBeCloseTo(17, 0); // pixels 100 to 116
    expect(b.h * 850).toBeCloseTo(17, 0);
  });

  it('a finger a little beside the box still finds it', () => {
    const g = page();
    square(g, 100, 200, 16);
    const b = findCheckbox(g, at(124, 212));
    expect(b && b.x * 600).toBeCloseTo(100, 0);
  });

  it('picks the nearest of two boxes side by side', () => {
    const g = page();
    square(g, 100, 200, 16);
    square(g, 160, 200, 16);
    expect(findCheckbox(g, at(166, 207))!.x * 600).toBeCloseTo(160, 0);
  });

  it('no box: an empty spot, a lone line to write on, or a big frame', () => {
    const g = page();
    for (let x = 50; x < 400; x++) ink(g, x, 400); // a line to write on
    square(g, 300, 600, 120); // a frame round a whole paragraph
    expect(findCheckbox(g, at(300, 100))).toBeNull();
    expect(findCheckbox(g, at(200, 395))).toBeNull();
    expect(findCheckbox(g, at(360, 660))).toBeNull();
  });
});

describe('tickInBox', () => {
  it('a tick a little bigger than the box, centred on it, square on the page', () => {
    const box = { x: 100 / 600, y: 200 / 850, w: 16 / 600, h: 16 / 850 };
    const t = tickInBox(box, 'check', 600, 850);
    expect((t.x + t.w / 2) * 600).toBeCloseTo(108, 3);
    expect((t.y + t.h / 2) * 850).toBeCloseTo(208, 3);
    expect(t.w * 600).toBeCloseTo(t.h * 850, 6);
    expect(t.w * 600).toBeGreaterThan(16);
    expect(t.w * 600).toBeLessThan(16 * 1.5);
    // a cross stays inside the box
    expect(tickInBox(box, 'cross', 600, 850).w * 600).toBeLessThanOrEqual(16 * 1.05);
  });
});
