import { describe, expect, it } from 'vitest';
import { keepSpot } from '../../src/ui/edit/zoomKeep';

/** A page 0.707 wide for 1 high, fitted in a stage w × h. */
const box = (w: number, h: number) => {
  const k = Math.min(w / 0.707, h / 1);
  const pw = 0.707 * k;
  const ph = k;
  return { left: (w - pw) / 2, top: (h - ph) / 2, width: pw, height: ph, stageW: w, stageH: h };
};
/** Where a page point (fractions) is on the screen. */
const at = (zm: { z: number; x: number; y: number }, r: ReturnType<typeof box>, fx: number, fy: number) => ({
  x: zm.x + zm.z * (r.left + fx * r.width),
  y: zm.y + zm.z * (r.top + fy * r.height),
});

describe('keepSpot: the tool panel grows while zoomed in', () => {
  const r0 = box(390, 640);
  const r1 = box(390, 470); // the panel took 170 px
  const zm = { z: 3.5, x: -500, y: -700 };

  it('the page stays as large on the screen', () => {
    const k = keepSpot(zm, r0, r1);
    expect(k.z * r1.width).toBeCloseTo(zm.z * r0.width, 6);
  });

  it('the spot at the top-left of what is seen stays put: the page does not run away', () => {
    const k = keepSpot(zm, r0, r1);
    // the page point under the screen's top-left before…
    const fx = (0 - zm.x) / zm.z / r0.width - r0.left / r0.width;
    const fy = (0 - zm.y) / zm.z / r0.height - r0.top / r0.height;
    const p = at(k, r1, fx, fy);
    expect(p.x).toBeCloseTo(0, 3);
    expect(p.y).toBeCloseTo(0, 3);
  });

  it('a selected item that would end up under the panel is moved up just into sight', () => {
    // an item low on what was seen (its bottom at 560 px, under where the panel now is)
    const fy = ((560 + 700) / 3.5 - r0.top) / r0.height - 0.02;
    const sel = { x: 0.4, y: fy, w: 0.05, h: 0.02 };
    const before = at(zm, r0, sel.x, sel.y + sel.h);
    expect(before.y).toBeGreaterThan(r1.stageH); // would be hidden
    const k = keepSpot(zm, r0, r1, sel);
    const after = at(k, r1, sel.x, sel.y + sel.h);
    expect(after.y).toBeLessThanOrEqual(r1.stageH - 12 + 1e-6);
    expect(after.y).toBeGreaterThan(r1.stageH - 40);
  });

  it('back to the full page when the zoom would drop to 100% or less', () => {
    expect(keepSpot({ z: 1.02, x: 0, y: 0 }, r0, box(390, 700))).toEqual({ z: 1, x: 0, y: 0 });
  });
});
