import { describe, expect, it } from 'vitest';
import { fixLines, pdfTextLines, replaceBoxes, sampleColors, uncovered, type FixLine } from '../../src/edit/fixText';
import type { Mark } from '../../src/model/document';

const line = (words: Array<[string, number, number, number, number]>) => ({
  words: words.map(([text, x0, y0, x1, y1]) => ({ text, bbox: { x0, y0, x1, y1 } })),
});

describe('fixLines: the words a page was read to, ready to be tapped', () => {
  it('words and their line, as boxes on the whole page', () => {
    const [l] = fixLines([
      line([
        ['Jan', 0.25, 0.24, 0.29, 0.255],
        ['Kowalski', 0.3, 0.24, 0.4, 0.255],
      ]),
    ]);
    expect(l.text).toBe('Jan Kowalski');
    expect(l.words.map((w) => w.text)).toEqual(['Jan', 'Kowalski']);
    expect(l.words[1]).toMatchObject({ x: 0.3, y: 0.24 });
    expect(l.words[1].w).toBeCloseTo(0.1);
    expect(l.box.x).toBe(0.25);
    expect(l.box.w).toBeCloseTo(0.15);
  });

  it('a cropped page was read cropped: back to fractions of the whole page', () => {
    const [l] = fixLines([line([['A', 0, 0, 0.5, 0.5]])], { x: 0.2, y: 0.1, w: 0.5, h: 0.4 });
    expect(l.words[0]).toMatchObject({ x: 0.2, y: 0.1, w: 0.25, h: 0.2 });
  });

  it('empty words and lines are left out', () => {
    expect(fixLines([line([[' ', 0, 0, 0.1, 0.1]]), line([])])).toEqual([]);
  });
});

describe('uncovered: words already replaced are not offered again', () => {
  it('a word under a cover is left out', () => {
    const lines = fixLines([
      line([
        ['Jan', 0.25, 0.24, 0.29, 0.255],
        ['Kowalski', 0.3, 0.24, 0.4, 0.255],
      ]),
    ]);
    const cover: Mark = { id: 'c', kind: 'cover', color: 'white', x: 0.295, y: 0.235, w: 0.11, h: 0.025 };
    const left = uncovered(lines, [cover]);
    expect(left[0].words.map((w) => w.text)).toEqual(['Jan']);
  });
});

describe('sampleColors: the paper and the ink of a word', () => {
  const W = 200;
  const H = 100;
  function img(paper: number[], ink: number[]) {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) data.set([...paper, 255], i * 4);
    // the word: strokes of ink inside the box 50..150 × 40..60
    for (let y = 40; y < 60; y++) for (let x = 50; x < 150; x++) if (x % 4 < 2) data.set([...ink, 255], (y * W + x) * 4);
    return { width: W, height: H, data };
  }
  const box = { x: 0.25, y: 0.4, w: 0.5, h: 0.2 };

  it('cream paper and blue ink', () => {
    const c = sampleColors(img([240, 235, 220], [30, 40, 120]), box);
    expect(c.paper).toBe('#f0ebdc');
    expect(c.ink).toBe('#1e2878');
  });

  it('no contrast (nothing written): black ink on the paper colour', () => {
    const c = sampleColors(img([250, 250, 250], [245, 245, 245]), box);
    expect(c.ink).toBe('#111111');
  });
});

describe('replaceBoxes: where the cover and the new text go', () => {
  const measure = (s: string, px: number) => s.length * 0.5 * px;
  const word = { x: 0.3, y: 0.24, w: 0.1, h: 0.015 };

  it('the cover is the old word with a little margin, not reaching far down (dots under it stay)', () => {
    const { cover } = replaceBoxes(word, 'Nowak', 600, 800, measure);
    expect(cover.x).toBeLessThan(word.x);
    expect(cover.x + cover.w).toBeGreaterThan(word.x + word.w);
    expect(cover.y).toBeLessThan(word.y);
    expect(cover.y + cover.h).toBeLessThan(word.y + word.h + 0.25 * word.h);
  });

  it('the new letters are as tall as the old ones and start where they started', () => {
    const { text } = replaceBoxes(word, 'Nowak', 600, 800, measure);
    expect(text.x).toBe(word.x);
    const em = text.h / 1.25;
    expect(em).toBeGreaterThan(word.h);
    expect(em).toBeLessThan(word.h * 1.5);
    expect(text.y).toBeLessThan(word.y);
    expect(text.w).toBeCloseTo((5 * 0.5 * em * 800 * 1.04) / 600);
  });
});

// a line object built by hand stays usable by the sheet
const _l: FixLine = { text: '', words: [], box: { x: 0, y: 0, w: 0, h: 0 } };
void _l;

describe('reading a PDF’s own text into lines of words', () => {
  // a page 600 × 800, upright: the viewport flips y (PDF y grows up)
  const vt = [1, 0, 0, -1, 0, 800];
  const item = (str: string, x: number, baseline: number, size: number, width: number) => ({
    str,
    transform: [size, 0, 0, size, x, 800 - baseline],
    width,
  });

  it('words of a text item, side by side, from the top of the letters to the baseline', () => {
    const [l] = pdfTextLines([item('Jan Kowalski', 150, 200, 12, 72)], vt, 600, 800);
    expect(l.words.map((w) => w.text)).toEqual(['Jan', 'Kowalski']);
    const [jan, kow] = l.words;
    expect(jan.bbox.x0).toBeCloseTo(150 / 600);
    expect(kow.bbox.x1).toBeCloseTo(222 / 600);
    expect(jan.bbox.y1).toBeCloseTo(200 / 800);
    expect(jan.bbox.y0).toBeLessThan(200 / 800);
    expect(kow.bbox.x0).toBeGreaterThan(jan.bbox.x1);
  });

  it('items on the same baseline make one line, others their own', () => {
    const lines = pdfTextLines(
      [item('Imię i nazwisko:', 50, 200, 10, 80), item('Jan Kowalski', 150, 200.5, 12, 72), item('Adres:', 50, 230, 10, 30)],
      vt,
      600,
      800,
    );
    expect(lines.map((l) => l.words.map((w) => w.text).join(' '))).toEqual(['Imię i nazwisko: Jan Kowalski', 'Adres:']);
  });

  it('a turned page: the viewport turns the boxes with it; text running up or down is left out', () => {
    expect(pdfTextLines([{ str: 'pion', transform: [0, 12, -12, 0, 100, 100], width: 30 }], vt, 600, 800)).toEqual([]);
  });
});

describe('fixLines tidies what the recognition read off dotted lines', () => {
  it('dots after a word are cut off, marks with no letters or digits are left out', () => {
    const [l] = fixLines([
      line([
        ['„Jan', 0.1, 0.1, 0.2, 0.12],
        ['Kowalski......', 0.21, 0.1, 0.4, 0.12],
        ['—', 0.41, 0.1, 0.45, 0.12],
      ]),
    ]);
    expect(l.words.map((w) => w.text)).toEqual(['Jan', 'Kowalski']);
  });
});
