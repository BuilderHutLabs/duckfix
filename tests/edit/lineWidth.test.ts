import { describe, expect, it } from 'vitest';
import { HEAD_FRAC, LINE_DEFAULT, LINE_MAX, PEN_FRAC, headFrac, lineFrac, lineLevel, penFrac } from '../../src/edit/draw';
import { INK } from '../../src/edit/text';
import { INK_COLORS, type Mark } from '../../src/model/document';
import { loadEditStyle, rememberInk, saveEditStyle } from '../../src/ui/edit/style';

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
  it('remembers a line thickness and the two inks used last', () => {
    localStorage.clear();
    const s = loadEditStyle();
    expect(s.line).toBe(LINE_DEFAULT);
    expect(s.recent).toEqual(['green', 'orange']);
    saveEditStyle({ ...s, line: 8, recent: rememberInk(s.recent, 'teal') });
    expect(loadEditStyle()).toMatchObject({ line: 8, recent: ['teal', 'green'] });
  });

  it('black, blue, red and white always stay in the row, so they are not remembered', () => {
    expect(rememberInk(['green', 'orange'], 'red')).toEqual(['green', 'orange']);
    // a colour already in the row stays where it is: the dots never jump under the finger
    expect(rememberInk(['green', 'orange'], 'orange')).toEqual(['green', 'orange']);
    // a new one from the palette comes first, the older of the two goes
    expect(rememberInk(['green', 'orange'], 'teal')).toEqual(['teal', 'green']);
  });

  it('a broken or old saved style falls back safely', () => {
    localStorage.clear();
    localStorage.setItem(Object.keys(localStorage)[0] ?? 'x', 'y');
    saveEditStyle({ ink: 'black', size: 2, highlight: 'yellow', line: 99, recent: ['nope' as never, 'navy'] });
    expect(loadEditStyle()).toMatchObject({ line: LINE_DEFAULT, recent: ['navy', 'green'] });
  });
});
