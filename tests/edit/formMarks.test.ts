import { describe, expect, it } from 'vitest';
import { circleMarks, formWords, nearWord, strikeMarks, wordMarkAt, zMark } from '../../src/edit/textMarks';
import { PEN_FRAC } from '../../src/edit/draw';
import type { FixLine } from '../../src/edit/fixText';

const A4 = 297 / 210;
const line = (words: Array<[string, number, number]>, y = 0.2, h = 0.012): FixLine => {
  const ws = words.map(([text, x, w]) => ({ text, x, y, w, h }));
  return { text: words.map((w) => w[0]).join(' '), words: ws, box: { x: ws[0].x, y, w: 0.5, h } };
};

describe('formWords: the words "Skreśl" and "Kółko" point at', () => {
  it('cuts "Pan/Pani*" at the slash into "Pan" and "Pani", without the star', () => {
    const ws = formWords([line([['Pan/Pani*', 0.1, 0.1]])]);
    expect(ws.map((w) => w.text)).toEqual(['Pan', 'Pani']);
    const [pan, pani] = ws;
    expect(pan.x).toBeCloseTo(0.1, 5);
    expect(pan.x + pan.w).toBeLessThan(pani.x);
    // "Pani" ends before the star at the end of the box
    expect(pani.x + pani.w).toBeLessThan(0.2 - 0.001);
    expect(pani.x + pani.w).toBeGreaterThan(0.18);
  });

  it('drops a lone slash and keeps plain words whole', () => {
    const ws = formWords([
      line([
        ['Jestem', 0.1, 0.06],
        ['/', 0.17, 0.01],
        ['nie', 0.19, 0.03],
        ['jestem*', 0.23, 0.07],
      ]),
    ]);
    expect(ws.map((w) => w.text)).toEqual(['Jestem', 'nie', 'jestem']);
    expect(ws[0]).toMatchObject({ x: 0.1, w: 0.06 });
    expect(ws.every((w) => w.line === 0)).toBe(true);
  });
});

describe('nearWord', () => {
  const ws = formWords([
    line([
      ['TAK', 0.5, 0.04],
      ['NIE', 0.58, 0.04],
    ]),
  ]);
  it('finds the word under the finger', () => {
    expect(nearWord(ws, { x: 0.52, y: 0.206 }, A4)).toBe(0);
    expect(nearWord(ws, { x: 0.6, y: 0.206 }, A4)).toBe(1);
  });
  it('finds no word far from the text (the mark goes where the finger is)', () => {
    expect(nearWord(ws, { x: 0.2, y: 0.6 }, A4)).toBe(-1);
  });
});

describe('circleMarks', () => {
  it('puts an oval in ink around the whole word', () => {
    const [m] = circleMarks([{ x: 0.5, y: 0.2, w: 0.04, h: 0.012 }], 'blue', A4);
    expect(m.kind).toBe('ellipse');
    if (m.kind !== 'ellipse') return;
    expect(m.color).toBe('blue');
    // the word's corners lie inside the oval
    const cx = m.x + m.w / 2;
    const cy = m.y + m.h / 2;
    for (const [px, py] of [
      [0.5, 0.2],
      [0.54, 0.212],
    ]) {
      expect(((px - cx) / (m.w / 2)) ** 2 + ((py - cy) / (m.h / 2)) ** 2).toBeLessThan(1);
    }
    // a snug oval, not a big circle
    expect(m.w).toBeLessThan(0.04 * 1.8);
  });
});

describe('wordMarkAt: no word near the finger', () => {
  it('strikes a short line where the finger is', () => {
    const m = wordMarkAt('strike', { x: 0.4, y: 0.5 }, 'black');
    expect(m.kind).toBe('pen');
    if (m.kind !== 'pen') return;
    expect(m.points[1]).toBe(0.5);
    expect(m.points[3]).toBe(0.5);
    expect((m.points[0] + m.points[2]) / 2).toBeCloseTo(0.4, 5);
  });
  it('draws an oval centred on the finger', () => {
    const m = wordMarkAt('circle', { x: 0.4, y: 0.5 }, 'red');
    expect(m).toMatchObject({ kind: 'ellipse', color: 'red' });
    if (m.kind !== 'ellipse') return;
    expect(m.x + m.w / 2).toBeCloseTo(0.4, 5);
    expect(m.y + m.h / 2).toBeCloseTo(0.5, 5);
  });
});

describe('strikeMarks', () => {
  it('the line stays within the word: its round ends do not reach the slash before it', () => {
    const [m] = strikeMarks([{ x: 0.2, y: 0.3, w: 0.05, h: 0.012 }], 'black');
    expect(m.kind).toBe('pen');
    if (m.kind !== 'pen') return;
    expect(m.points[0] - PEN_FRAC / 2).toBeGreaterThanOrEqual(0.2);
    expect(m.points[2] + PEN_FRAC / 2).toBeLessThanOrEqual(0.25);
    expect(m.points[1]).toBeCloseTo(0.3 + 0.012 * 0.55, 6);
  });
});

describe('zMark: "Zetka" over an empty part of a page', () => {
  it('is one pen line: along the top, across, and along the bottom of the dragged box', () => {
    const m = zMark({ x: 0.1, y: 0.5, w: 0.7, h: 0.2 }, 'blue');
    expect(m).toMatchObject({ kind: 'pen', color: 'blue' });
    if (m.kind !== 'pen') return;
    [0.1, 0.5, 0.8, 0.5, 0.1, 0.7, 0.8, 0.7].forEach((v, i) => expect(m.points[i]).toBeCloseTo(v, 9));
  });
});
