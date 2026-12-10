import { describe, expect, it } from 'vitest';
import { findSignSpots, signFallback, signOnLine } from '../../src/edit/signDate';
import type { FixLine } from '../../src/edit/fixText';
import type { WriteLine } from '../../src/edit/lines';

const word = (text: string, x: number, y: number, w = 0.06, h = 0.012) => ({ text, x, y, w, h });
const line = (...words: ReturnType<typeof word>[]): FixLine => ({ text: words.map((w) => w.text).join(' '), words, box: words[0] });

/** A page with two dotted lines at y = 0.80: one on the left (0.1–0.4), one on the right (0.6–0.9). */
const formLines = (at: { x: number; y: number }): WriteLine | null => {
  if (at.y < 0.77 || at.y > 0.81) return null;
  if (at.x >= 0.08 && at.x <= 0.42) return { x0: 0.1, x1: 0.4, y: 0.8, room: 0.04 };
  if (at.x >= 0.58 && at.x <= 0.92) return { x0: 0.6, x1: 0.9, y: 0.8, room: 0.04 };
  return null;
};

describe('Podpis z datą: the lines "data" and "podpis"', () => {
  it('labels under the lines (a typical form): the date line on the left, the signature line on the right', () => {
    const lines = [
      line(word('Wniosek', 0.4, 0.1)),
      line(word('data', 0.23, 0.815)),
      line(word('podpis', 0.66, 0.815), word('wnioskodawcy', 0.73, 0.815)),
    ];
    const s = findSignSpots(lines, formLines);
    expect(s.date).toMatchObject({ x0: 0.1 });
    expect(s.sign).toMatchObject({ x0: 0.6 });
  });

  it('labels in brackets or another language count too', () => {
    const lines = [line(word('(data)', 0.23, 0.815)), line(word('(Unterschrift)', 0.66, 0.815))];
    const s = findSignSpots(lines, formLines);
    expect(s.date).not.toBeNull();
    expect(s.sign).not.toBeNull();
  });

  it('"Data: ………" (the line after the label) is found too', () => {
    const lines = [line(word('Data:', 0.02, 0.79))];
    expect(findSignSpots(lines, formLines).date).toMatchObject({ x0: 0.1 });
  });

  it('a word that only looks like it (dnia, podpisany… not) and a page without lines: nothing', () => {
    expect(findSignSpots([line(word('dnia', 0.23, 0.815))], formLines)).toEqual({ date: null, sign: null });
    expect(findSignSpots([line(word('data', 0.23, 0.815))], () => null)).toEqual({ date: null, sign: null });
  });

  it('one line for both ("podpis i data"): only the signature goes there', () => {
    const lines = [line(word('podpis', 0.2, 0.815), word('data', 0.3, 0.815))];
    const s = findSignSpots(lines, formLines);
    expect(s.sign).not.toBeNull();
    expect(s.date).toBeNull();
  });

  it('the signature sits in the middle of its line, its foot a little under it, inside the page', () => {
    const b = signOnLine({ x0: 0.6, x1: 0.9, y: 0.8, room: 0.04 }, 1.41, 3);
    expect(b.x + b.w / 2).toBeCloseTo(0.75);
    expect(b.w).toBeLessThanOrEqual(0.3);
    expect(b.y + b.h).toBeGreaterThan(0.8);
    expect(b.y + b.h).toBeLessThan(0.8 + b.h * 0.3);
  });

  it('without lines the signature goes low on the right, as "Podpisz" puts it', () => {
    const b = signFallback(1.41, 3);
    expect(b.x).toBe(0.55);
    expect(b.y + b.h).toBeCloseTo(0.82);
  });
});
