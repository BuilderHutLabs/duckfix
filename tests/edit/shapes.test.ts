import { describe, expect, it } from 'vitest';
import { calloutBox, calloutFont, calloutOutline, calloutPath, nextNumber, numBox, straighten, tapTail } from '../../src/edit/shapes';
import type { Mark } from '../../src/model/document';

const W = 400;
const H = 566;

describe('straighten: Linia and Strzałka', () => {
  it('a nearly level line becomes level, and says so', () => {
    const s = straighten({ x: 0.1, y: 0.5 }, { x: 0.8, y: 0.52 }, W, H);
    expect(s.axis).toBe('h');
    expect(s.b).toEqual({ x: 0.8, y: 0.5 });
  });
  it('a nearly upright line becomes upright', () => {
    const s = straighten({ x: 0.3, y: 0.2 }, { x: 0.31, y: 0.7 }, W, H);
    expect(s.axis).toBe('v');
    expect(s.b).toEqual({ x: 0.3, y: 0.7 });
  });
  it('a slanting line stays as drawn', () => {
    const s = straighten({ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.4 }, W, H);
    expect(s.axis).toBeNull();
    expect(s.b).toEqual({ x: 0.5, y: 0.4 });
  });
  it('the angle is measured on the screen, not in page fractions', () => {
    // 0.05 of the width across, 0.002 of the height down: about 3° on screen
    expect(straighten({ x: 0.1, y: 0.5 }, { x: 0.15, y: 0.502 }, W, H).axis).toBe('h');
  });
});

describe('nextNumber: Numerek', () => {
  const num = (n: number): Mark => ({ id: `n${n}`, kind: 'num', color: 'blue', n, x: 0, y: 0, w: 0.04, h: 0.03 });
  it('counts on from the numbers on the page', () => {
    expect(nextNumber([])).toBe(1);
    expect(nextNumber([num(1), num(2), num(3)])).toBe(4);
  });
  it('after one was removed, the smallest free number comes next', () => {
    expect(nextNumber([num(1), num(3), num(4)])).toBe(2);
  });
  it('numBox: a circle centred on the finger, round on the screen', () => {
    const b = numBox(2, { x: 0.5, y: 0.5 }, W, H);
    expect(b.x + b.w / 2).toBeCloseTo(0.5);
    expect(b.y + b.h / 2).toBeCloseTo(0.5);
    expect(b.w * W).toBeCloseTo(b.h * H, 6);
    expect(numBox(3, { x: 0.5, y: 0.5 }, W, H).w).toBeGreaterThan(b.w);
  });
});

describe('Dymek', () => {
  const measure = (line: string, px: number) => line.length * px * 0.55;
  it('the box fits the text, centred where the finger lifted; its font comes from its height', () => {
    const b = calloutBox('Tu podpis', 2, { x: 0.5, y: 0.6 }, W, H, measure);
    expect(b.x + b.w / 2).toBeCloseTo(0.5);
    expect(b.y + b.h / 2).toBeCloseTo(0.6);
    const two = calloutBox('Tu podpis\ni data', 2, { x: 0.5, y: 0.6 }, W, H, measure);
    expect(two.h).toBeGreaterThan(b.h);
    expect(calloutFont({ text: 'Tu podpis', h: b.h })).toBeCloseTo(calloutFont({ text: 'Tu podpis\ni data', h: two.h }), 6);
  });

  it('the outline runs round the box with the tail out to the tip, on the side facing it', () => {
    const box = { x: 100, y: 100, w: 120, h: 40 };
    const below = calloutOutline(box, [130, 220]);
    expect(below).toContainEqual([130, 220]);
    expect(below).toHaveLength(7); // four corners, two base points, the tip
    const left = calloutOutline(box, [20, 120]);
    expect(left).toContainEqual([20, 120]);
    // the tail's base points lie on the side facing the tip
    const i = left.findIndex(([x, y]) => x === 20 && y === 120);
    expect(left[i - 1][0]).toBe(100);
    expect(left[(i + 1) % left.length][0]).toBe(100);
  });

  it('a tip inside the box: no tail, just the box', () => {
    expect(calloutOutline({ x: 0, y: 0, w: 100, h: 50 }, [50, 25])).toHaveLength(4);
  });
});

describe('Dymek looks like a speech bubble', () => {
  it('its box corners are rounded, the tail stays sharp', () => {
    const ops = calloutPath({ x: 100, y: 100, w: 120, h: 40 }, [130, 220], 8);
    // four rounded corners
    expect(ops.filter((o) => o[0] === 'Q')).toHaveLength(4);
    // the tail's tip is reached by a straight line
    expect(ops).toContainEqual(['L', 130, 220]);
    // it starts beside the top-left corner, not on it
    expect(ops[0]).toEqual(['M', 100, 108]);
  });

  it('a tap with no drag still gets a tail, down and to the left of the box', () => {
    const t = tapTail({ x: 0.5, y: 0.5 });
    expect(t.x).toBeLessThan(0.5);
    expect(t.y).toBeGreaterThan(0.53);
  });
});
