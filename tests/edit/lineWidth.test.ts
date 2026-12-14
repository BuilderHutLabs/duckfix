import { describe, expect, it } from 'vitest';
import { sharpStroke, strokeOps } from '../../src/edit/draw';
import { zMark } from '../../src/edit/textMarks';
import { smoothPen } from '../../src/edit/draw';
import { textMarks } from '../../src/edit/textMarks';
import {
  HEAD_FRAC,
  LINE_DEFAULT,
  LINE_MAX,
  PEN_FRAC,
  arrowShaftEnd,
  headFrac,
  scaleStroke,
  lineFrac,
  lineLevel,
  penFrac,
} from '../../src/edit/draw';
import { INK } from '../../src/edit/text';
import { INK_COLORS, type Mark } from '../../src/model/document';
import { loadEditStyle, saveEditStyle, swapInRow } from '../../src/ui/edit/style';

const pen = (extra: Partial<Extract<Mark, { kind: 'pen' }>> = {}): Mark => ({
  id: 'p',
  kind: 'pen',
  color: 'black',
  points: [0, 0, 1, 1],
  ...extra,
});
const box = { x: 0.1, y: 0.1, w: 0.2, h: 0.1 };
const shape = (kind: 'rect' | 'ellipse' | 'arrow', lw?: number): Mark => ({
  id: kind,
  kind,
  color: 'black',
  ...box,
  ...(lw ? { lw } : {}),
});

describe('line thickness 1 to 12', () => {
  it('a drawing saved before keeps its look: old pen steps 1, 2, 3 and shapes without a thickness', () => {
    expect(lineFrac(pen())).toBeCloseTo(penFrac(1), 9);
    expect(lineFrac(pen({ width: 2 }))).toBeCloseTo(penFrac(2), 9);
    expect(lineFrac(pen({ width: 3 }))).toBeCloseTo(penFrac(3), 9);
    expect(lineFrac(shape('rect'))).toBeCloseTo(PEN_FRAC, 9);
    expect(lineLevel(pen({ width: 2 }))).toBe(6);
    expect(lineLevel(shape('ellipse'))).toBe(LINE_DEFAULT);
  });

  it('a new thickness wins over the old step and grows with the level', () => {
    expect(lineFrac(pen({ width: 3, lw: 1 }))).toBeLessThan(PEN_FRAC);
    let last = 0;
    for (let lw = 1; lw <= LINE_MAX; lw++) {
      const f = lineFrac(shape('arrow', lw));
      expect(f).toBeGreaterThan(last);
      last = f;
    }
    expect(last).toBeLessThanOrEqual(PEN_FRAC * 6);
  });

  it('a thick arrow: the line stops inside the head, so it never shows past the tip', () => {
    for (const lw of [1, 3, 8, 12]) {
      const m = shape('arrow', lw);
      const size = headFrac(m) * 1000;
      const half = (lineFrac(m) * 1000) / 2;
      // pointing straight up, 500 px long
      const [, ey] = arrowShaftEnd(100, 600, 100, 100, size, half);
      expect(ey - half).toBeGreaterThan(100 + 1); // the round end stays below the tip
      expect(ey).toBeLessThan(100 + size); // and reaches into the head (no gap)
    }
  });

  it('an arrow head grows with a thick line, never below today’s size', () => {
    expect(headFrac(shape('arrow'))).toBe(HEAD_FRAC);
    expect(headFrac(shape('arrow', LINE_MAX))).toBeGreaterThan(HEAD_FRAC * 2);
  });
});

describe('20 ink colours', () => {
  it('keeps the old seven and adds more, each with its own paint', () => {
    expect(INK_COLORS.slice(0, 7)).toEqual(['black', 'blue', 'red', 'green', 'orange', 'purple', 'white']);
    expect(INK_COLORS).toHaveLength(20);
    expect(new Set(INK_COLORS.map((c) => INK[c])).size).toBe(20);
  });
});

describe('the edit style on this phone', () => {
  it('remembers a line thickness and an own row of six inks', () => {
    localStorage.clear();
    const s = loadEditStyle();
    expect(s.line).toBe(LINE_DEFAULT);
    expect(s.row).toEqual(['black', 'blue', 'red', 'green', 'orange', 'white']);
    saveEditStyle({ ...s, line: 8, row: swapInRow(s.row, 'blue', 'teal') });
    expect(loadEditStyle()).toMatchObject({ line: 8, row: ['black', 'teal', 'red', 'green', 'orange', 'white'] });
  });

  it('a colour from the palette takes the place of the chosen one, any of the six', () => {
    const row = ['black', 'blue', 'red', 'green', 'orange', 'white'] as const;
    expect(swapInRow([...row], 'black', 'navy')).toEqual(['navy', 'blue', 'red', 'green', 'orange', 'white']);
    expect(swapInRow([...row], 'white', 'gold')).toEqual(['black', 'blue', 'red', 'green', 'orange', 'gold']);
    // already in the row: nothing moves
    expect(swapInRow([...row], 'black', 'red')).toEqual([...row]);
    // the chosen colour is not in the row (an older mark): the fourth place takes it
    expect(swapInRow([...row], 'purple', 'teal')).toEqual(['black', 'blue', 'red', 'teal', 'orange', 'white']);
  });

  it('a broken or older saved style falls back safely (the old "last two" become the row)', () => {
    localStorage.clear();
    saveEditStyle({
      ink: 'black',
      size: 2,
      highlight: 'yellow',
      line: 99,
      row: ['nope' as never],
      hlRow: [],
      filled: false,
      smooth: false,
      eraser: 2,
    });
    expect(loadEditStyle()).toMatchObject({ line: LINE_DEFAULT, row: ['black', 'blue', 'red', 'green', 'orange', 'white'] });
    const key = Object.keys(localStorage).find((k) => k.includes('edit-style'))!;
    localStorage.setItem(key, JSON.stringify({ ink: 'teal', recent: ['teal', 'navy'] }));
    expect(loadEditStyle()).toMatchObject({ ink: 'teal', row: ['black', 'blue', 'red', 'teal', 'navy', 'white'] });
  });
});

describe('scaleStroke: a pen line (Zetka) stretched by its corners', () => {
  it('moves every point with the box', () => {
    const z = [0.1, 0.5, 0.8, 0.5, 0.1, 0.7, 0.8, 0.7];
    const out = scaleStroke(z, { x: 0.1, y: 0.5, w: 0.7, h: 0.2 }, { x: 0.1, y: 0.4, w: 0.35, h: 0.4 });
    [0.1, 0.4, 0.45, 0.4, 0.1, 0.8, 0.45, 0.8].forEach((v, i) => expect(out[i]).toBeCloseTo(v, 9));
  });
  it('a flat line (no height) keeps its height and only grows long', () => {
    const out = scaleStroke([0.2, 0.3, 0.4, 0.3], { x: 0.2, y: 0.3, w: 0.2, h: 0 }, { x: 0.2, y: 0.3, w: 0.4, h: 0.02 });
    [0.2, 0.3, 0.6, 0.3].forEach((v, i) => expect(out[i]).toBeCloseTo(v, 9));
  });
});

describe('Przekreśl and Podkreśl in Zakreślacz take the thickness', () => {
  it('a strike and an underline drawn at 7 are stored as 7; a highlight band is not a line', () => {
    const runs = [{ x: 0.1, y: 0.2, w: 0.2, h: 0.012 }];
    const color = { highlight: 'yellow' as const, ink: 'black' as const };
    expect(textMarks(runs, 'strike', color, 1.41, 7)[0]).toMatchObject({ kind: 'pen', lw: 7 });
    expect(textMarks(runs, 'underline', color, 1.41, 7)[0]).toMatchObject({ kind: 'pen', lw: 7 });
    expect(textMarks(runs, 'highlight', color, 1.41, 7)[0]).not.toHaveProperty('lw');
  });
});

describe('smoothPen: "Wygładź" for Pióro', () => {
  // a straight line drawn with a shaky finger: up and down by 3 px every point, 400 × 600 px page
  const W = 400;
  const H = 600;
  const shaky: number[] = [];
  for (let i = 0; i <= 40; i++) shaky.push((50 + i * 6) / W, (300 + (i % 2 ? 3 : -3)) / H);
  /** The most the line strays from y = 300 px, away from its ends (they stay where the finger was). */
  const wobble = (pts: number[]) => {
    let most = 0;
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i] * W;
      if (x > 80 && x < 260) most = Math.max(most, Math.abs(pts[i + 1] * H - 300));
    }
    return most;
  };

  it('takes out the trembling of a finger, on the screen as seen', () => {
    const out = smoothPen(shaky, W, H);
    expect(wobble(shaky)).toBeCloseTo(3);
    expect(wobble(out)).toBeLessThan(1);
  });

  it('a fast stroke too (its points far apart): the zigzag of a hurried finger is evened out', () => {
    const fast: number[] = [];
    for (let i = 0; i <= 8; i++) fast.push((40 + i * 40) / W, (300 + (i % 2 ? 8 : -8)) / H);
    const out = smoothPen(fast, W, H);
    expect(wobble(fast)).toBeCloseTo(8);
    let most = 0;
    for (let i = 0; i < out.length; i += 2) {
      const x = out[i] * W;
      if (x > 100 && x < 300) most = Math.max(most, Math.abs(out[i + 1] * H - 300));
    }
    expect(most).toBeLessThan(4);
  });

  it('starts and ends where the finger did', () => {
    const out = smoothPen(shaky, W, H);
    expect(out.slice(0, 2)).toEqual(shaky.slice(0, 2));
    expect(out.slice(-2)).toEqual(shaky.slice(-2));
  });
});

describe('strokeOps: a pen line drawn as curves, not corners', () => {
  // a circle drawn with 12 points
  const circle: number[] = [];
  for (let i = 0; i <= 12; i++) circle.push(0.5 + 0.2 * Math.cos((i / 12) * Math.PI * 2), 0.5 + 0.2 * Math.sin((i / 12) * Math.PI * 2));
  it('through the middles of its steps, with the points as the bends: no sharp corners', () => {
    const ops = strokeOps(circle, 100, 100);
    expect(ops[0]).toEqual(['M', circle[0] * 100, circle[1] * 100]);
    expect(ops.filter((o) => o[0] === 'Q')).toHaveLength(11);
    expect(ops[ops.length - 1][0]).toBe('L'); // it ends where the finger lifted
  });
  it('a Zetka keeps its sharp corners', () => {
    const z = zMark({ x: 0.1, y: 0.5, w: 0.7, h: 0.2 }, 'black');
    if (z.kind !== 'pen') throw new Error('pen');
    expect(strokeOps(z.points, 100, 100, sharpStroke(z)).every((o) => o[0] !== 'Q')).toBe(true);
    // a Zetka saved before (no mark of its own) is known by its shape
    expect(sharpStroke({ kind: 'pen', points: z.points })).toBe(true);
    expect(sharpStroke({ kind: 'pen', points: circle })).toBe(false);
  });
});
