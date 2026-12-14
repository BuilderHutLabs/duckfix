import { paintMarks } from '../../src/edit/paint';
import { simplify, arrowHead, HIGHLIGHT, PEN_FRAC } from '../../src/edit/draw';
import { INK } from '../../src/edit/text';
import type { Mark } from '../../src/model/document';

function fakeCtx() {
  const calls: Array<[string, unknown[]]> = [];
  const ctx: Record<string, unknown> = { calls };
  for (const f of [
    'fillRect',
    'save',
    'restore',
    'beginPath',
    'moveTo',
    'lineTo',
    'stroke',
    'fill',
    'fillText',
    'ellipse',
    'strokeRect',
    'closePath',
    'translate',
    'rotate',
    'arc',
    'quadraticCurveTo',
  ])
    ctx[f] = (...a: unknown[]) => {
      calls.push([f, a]);
      if (f === 'stroke' || f === 'fill') calls.push([`${f}:alpha`, [ctx.globalAlpha ?? 1]]);
    };
  return ctx as unknown as CanvasRenderingContext2D & { calls: typeof calls };
}

describe('simplify a finger stroke', () => {
  it('keeps both ends and drops points that lie on the line', () => {
    const pts = [0, 0, 0.1, 0.1, 0.2, 0.2, 0.3, 0.3, 0.3, 0.6];
    expect(simplify(pts, 0.002)).toEqual([0, 0, 0.3, 0.3, 0.3, 0.6]);
  });
  it('keeps a real bend', () => {
    expect(simplify([0, 0, 0.5, 0.2, 1, 0], 0.002)).toEqual([0, 0, 0.5, 0.2, 1, 0]);
  });
  it('a single point stays', () => {
    expect(simplify([0.4, 0.4], 0.002)).toEqual([0.4, 0.4]);
  });
});

describe('painting drawings for the saved page', () => {
  it('pen: one path through every point, as curves (no corners), in ink colour, thin', () => {
    const ctx = fakeCtx();
    paintMarks(ctx, [{ id: 'p', kind: 'pen', color: 'blue', points: [0.1, 0.1, 0.2, 0.3, 0.4, 0.2] }], 1000, 2000);
    expect(ctx.calls.filter(([f]) => f === 'moveTo')).toEqual([['moveTo', [100, 200]]]);
    // bends at the middle point, ends where the finger lifted
    expect(ctx.calls.filter(([f]) => f === 'quadraticCurveTo')).toEqual([['quadraticCurveTo', [200, 600, 300, 500]]]);
    expect(ctx.calls.filter(([f]) => f === 'lineTo')).toEqual([['lineTo', [400, 400]]]);
    expect(ctx.strokeStyle).toBe(INK.blue);
    expect(ctx.lineWidth).toBeCloseTo(1000 * PEN_FRAC);
  });

  it('highlighter: wide, see-through, in its own colour', () => {
    const ctx = fakeCtx();
    paintMarks(ctx, [{ id: 'h', kind: 'highlight', color: 'yellow', points: [0.1, 0.5, 0.9, 0.5] }], 1000, 2000);
    expect(ctx.calls).toContainEqual(['stroke:alpha', [0.35]]);
    expect(ctx.strokeStyle).toBe(HIGHLIGHT.yellow);
  });

  it('rectangle and ellipse are outlines; an arrow is a line ending inside a filled head at its end', () => {
    const ctx = fakeCtx();
    const marks: Mark[] = [
      { id: 'r', kind: 'rect', color: 'red', x: 0.1, y: 0.1, w: 0.2, h: 0.1 },
      { id: 'e', kind: 'ellipse', color: 'red', x: 0.5, y: 0.5, w: 0.2, h: 0.1 },
      { id: 'a', kind: 'arrow', color: 'black', x: 0.8, y: 0.8, w: -0.3, h: -0.2 },
    ];
    paintMarks(ctx, marks, 1000, 2000);
    expect(ctx.calls).toContainEqual(['strokeRect', [100, 200, 200, 200]]);
    expect(ctx.calls.find(([f]) => f === 'ellipse')![1].slice(0, 4)).toEqual([600, 1100, 100, 100]);
    expect(ctx.calls).toContainEqual(['moveTo', [800, 1600]]);
    // the head starts at the tip; the line stops inside the head, short of the tip
    const tip = ctx.calls.filter(([f]) => f === 'moveTo')[1][1] as number[];
    expect(tip[0]).toBeCloseTo(500);
    expect(tip[1]).toBeCloseTo(1200);
    const [, [ex, ey]] = ctx.calls.find(([f]) => f === 'lineTo')! as [string, number[]];
    expect(ex).toBeGreaterThan(500);
    expect(ey).toBeGreaterThan(1200);
    expect(Math.hypot(ex - 500, ey - 1200)).toBeLessThan(30); // within the head (30 px long here)
    expect(ctx.calls.filter(([f]) => f === 'fill')).toHaveLength(1);
  });

  it('arrow head points back along the arrow from its tip', () => {
    // arrow to the right: the head's two back corners are left of the tip, above and below
    const [tip, a, b] = arrowHead(0, 0, 100, 0, 20);
    expect(tip).toEqual([100, 0]);
    expect(a[0]).toBeLessThan(100);
    expect(b[0]).toBeLessThan(100);
    expect(Math.sign(a[1])).toBe(-Math.sign(b[1]));
  });
});

describe('the new shapes in the saved file', () => {
  it('Linia is one straight stroke with no head; a filled rectangle gets a pale wash under its outline', () => {
    const ctx = fakeCtx();
    paintMarks(
      ctx,
      [
        { id: 'l', kind: 'line', color: 'blue', x: 0.1, y: 0.5, w: 0.6, h: 0 },
        { id: 'r', kind: 'rect', color: 'green', x: 0.1, y: 0.1, w: 0.2, h: 0.1, filled: true },
      ],
      1000,
      2000,
    );
    expect(ctx.calls).toContainEqual(['moveTo', [100, 1000]]);
    expect(ctx.calls).toContainEqual(['lineTo', [700, 1000]]);
    expect(ctx.calls.filter(([f]) => f === 'fill')).toHaveLength(0); // no arrow head
    expect(ctx.calls).toContainEqual(['fillRect', [100, 200, 200, 200]]);
    expect(ctx.calls).toContainEqual(['strokeRect', [100, 200, 200, 200]]);
  });

  it('Numerek is a filled circle with its number; Dymek a white box with a tail and its text', () => {
    const ctx = fakeCtx();
    paintMarks(
      ctx,
      [
        { id: 'n', kind: 'num', color: 'red', n: 7, x: 0.5, y: 0.5, w: 0.05, h: 0.025 },
        { id: 'c', kind: 'callout', color: 'black', text: 'Tu podpis', tx: 0.1, ty: 0.9, x: 0.4, y: 0.6, w: 0.3, h: 0.05 },
      ],
      1000,
      2000,
    );
    expect(ctx.calls.find(([f]) => f === 'arc')![1].slice(0, 3)).toEqual([525, 1025, 25]);
    expect(ctx.calls).toContainEqual(['fillText', ['7', 525, expect.any(Number)]]);
    expect(ctx.calls).toContainEqual(['lineTo', [100, 1800]]); // the tail reaches the spot it shows
    expect(ctx.calls.some(([f, a]) => f === 'fillText' && a[0] === 'Tu podpis')).toBe(true);
  });
});
