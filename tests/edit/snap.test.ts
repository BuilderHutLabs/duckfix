import { describe, expect, it } from 'vitest';
import { snapLines, snapMove } from '../../src/edit/snap';

describe('snapMove', () => {
  const lines = { xs: [0.2, 0.5], ys: [0.3] };
  it('pulls the nearest edge or middle onto a line within reach, and says which line', () => {
    // left edge at 0.205 → 0.2
    const a = snapMove({ x: 0.205, y: 0.6, w: 0.1, h: 0.1 }, lines, 0.01, 0.01);
    expect(a.dx).toBeCloseTo(-0.005);
    expect(a).toMatchObject({ dy: 0, gx: 0.2, gy: null });
    // middle at 0.496 → 0.5; top at 0.295 → 0.3
    const r = snapMove({ x: 0.446, y: 0.295, w: 0.1, h: 0.1 }, lines, 0.01, 0.01);
    expect(r.dx).toBeCloseTo(0.004);
    expect(r.dy).toBeCloseTo(0.005);
    expect(r.gx).toBe(0.5);
    expect(r.gy).toBe(0.3);
  });

  it('nothing in reach: no change', () => {
    expect(snapMove({ x: 0.7, y: 0.7, w: 0.1, h: 0.1 }, lines, 0.01, 0.01)).toEqual({ dx: 0, dy: 0, gx: null, gy: null });
  });
});

describe('snapLines', () => {
  it('the middle of the page, its margins, and the edges and middles of the other items', () => {
    const l = snapLines([{ x: 0.1, y: 0.2, w: 0.2, h: 0.1 }]);
    expect(l.xs).toEqual([0.5, 0.095, 0.905, 0.1, 0.2, 0.30000000000000004]);
    expect(l.ys).toEqual([0.5, 0.08, 0.92, 0.2, 0.25, 0.30000000000000004]);
  });

  it('a box moved near the left margin lines up with it', () => {
    const s = snapMove({ x: 0.1, y: 0.4, w: 0.2, h: 0.05 }, snapLines([]), 0.01, 0.01);
    expect(s.gx).toBe(0.095);
    expect(s.dx).toBeCloseTo(-0.005);
  });
});
