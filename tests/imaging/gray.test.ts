// @vitest-environment node
import { inkRatio, isNearBitonal, otsuThreshold, toGray } from '../../src/imaging/gray';
import { blankPage, syntheticTextPage } from '../helpers/synthetic';

describe('gray', () => {
  it('converts RGBA to luminance', () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]);
    const g = toGray(rgba, 3, 1);
    expect(Array.from(g.data)).toEqual([255, 0, 76]);
  });

  it('blank page has no ink', () => {
    const p = blankPage(200, 300);
    expect(inkRatio(p, otsuThreshold(p))).toBeLessThan(0.005);
  });

  it('text page has ink and Otsu separates black from white', () => {
    const p = syntheticTextPage(400, 500, 0);
    const t = otsuThreshold(p);
    expect(t).toBeGreaterThan(0);
    expect(t).toBeLessThanOrEqual(255);
    const r = inkRatio(p, t);
    expect(r).toBeGreaterThan(0.1);
    expect(r).toBeLessThan(0.6);
  });

  it('detects near-bitonal images', () => {
    expect(isNearBitonal(syntheticTextPage(400, 500, 0))).toBe(true);
    const mid = { data: new Uint8Array(100).fill(128), width: 10, height: 10 };
    expect(isNearBitonal(mid)).toBe(false);
  });
});

describe('contentInk (blank page detection)', () => {
  // the size pages are analysed at: A4 with its long side 2000 px
  const W = 1414;
  const H = 2000;
  const white = () => ({ data: new Uint8Array(W * H).fill(255), width: W, height: H });
  const paint = (img: { data: Uint8Array }, x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) img.data[y * W + x] = 0;
  };
  /** A line of `n` letters (each a little block) starting at (x, y), 20 px tall. */
  const line = (img: { data: Uint8Array }, x: number, y: number, n: number) => {
    for (let i = 0; i < n; i++) {
      paint(img, x + i * 16, y, 3, 20);
      paint(img, x + i * 16 + 3, y, 6, 3);
      paint(img, x + i * 16 + 3, y + 17, 6, 3);
    }
  };

  it('ignores a dark scanner border and shadows along the edges', async () => {
    const { contentInk } = await import('../../src/imaging/gray');
    const { BLANK_INK } = await import('../../src/orientation/policy');
    const img = white();
    paint(img, 0, 0, W, 60);
    paint(img, 0, H - 40, W, 40);
    paint(img, 0, 0, 30, H);
    paint(img, W - 50, 0, 50, H);
    expect(contentInk(img, 128)).toBeLessThan(BLANK_INK);
  });

  it('ignores dust specks', async () => {
    const { contentInk } = await import('../../src/imaging/gray');
    const img = white();
    for (let i = 0; i < 400; i++) paint(img, 50 + ((i * 97) % 1300), 50 + ((i * 131) % 1900), 2, 2);
    expect(contentInk(img, 128)).toBe(0);
  });

  it('a lone page number stays blank', async () => {
    const { contentInk } = await import('../../src/imaging/gray');
    const { BLANK_INK } = await import('../../src/orientation/policy');
    const img = white();
    line(img, 690, 1900, 2);
    expect(contentInk(img, 128)).toBeLessThan(BLANK_INK);
  });

  it('a reference number close to the top edge is content', async () => {
    const { contentInk } = await import('../../src/imaging/gray');
    const { BLANK_INK } = await import('../../src/orientation/policy');
    const img = white();
    line(img, 80, 40, 23); // "Reference: INV-2026-147", 2 % from the top
    expect(contentInk(img, 128)).toBeGreaterThan(BLANK_INK);
  });

  it('a footer line or a signature near the bottom edge is content', async () => {
    const { contentInk } = await import('../../src/imaging/gray');
    const { BLANK_INK } = await import('../../src/orientation/policy');
    const footer = white();
    line(footer, 600, 1950, 12); // "Strona 2 z 3"
    expect(contentInk(footer, 128)).toBeGreaterThan(BLANK_INK);

    const signature = white();
    for (let x = 0; x < 360; x++) paint(signature, 1000 + x, 1900 + Math.round(25 * Math.sin(x / 15)), 3, 3);
    expect(contentInk(signature, 128)).toBeGreaterThan(BLANK_INK);
  });
});
