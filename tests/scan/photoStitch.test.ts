import { grayForPaper, outputScale, withMargin } from '../../src/scan/photoStitch';

describe('Paragon: how big the put-together receipt is', () => {
  it('as sharp as the photos were taken (no shrinking to a fixed width)', () => {
    // photos 3072 px wide matched at 240 px: 12.8 photo px per matching px; paper 120 x 300 of those
    expect(outputScale(12.8, 120, 300, 8_000_000)).toBeCloseTo(12.8, 5);
  });

  it('never wider than 2000 px', () => {
    expect(120 * outputScale(30, 120, 200, 8_000_000)).toBeCloseTo(2000, 0);
  });

  it('a very long receipt: brought down to fit the picture budget', () => {
    const s = outputScale(12.8, 120, 2000, 8_000_000);
    expect(120 * s * 2000 * s).toBeLessThanOrEqual(8_000_000 + 1);
  });
});

describe('Paragon: the table kept around the receipt does not make it less sharp', () => {
  it('the budget goes to the paper; the whole picture only has to fit a canvas', () => {
    // paper 120 x 520 matching px, picture with the table 150 x 600: the paper alone fills the budget
    const s = outputScale(12.8, 120, 520, 8_000_000, 150, 600);
    expect(120 * s * 520 * s).toBeCloseTo(8_000_000, -3);
    expect(150 * s * 600 * s).toBeLessThanOrEqual(16_000_000 * 0.9);
  });

  it('a picture too big for a canvas: brought down to fit it', () => {
    const s = outputScale(30, 120, 520, 8_000_000, 400, 2000);
    expect(400 * s * 2000 * s).toBeCloseTo(16_000_000 * 0.9, -3);
  });
});

describe('Paragon: table kept around the receipt found', () => {
  const extent = { x0: 0, y0: 0, x1: 240, y1: 1000 };
  it('some table above, below and to the sides, so a missed end can still be framed by hand', () => {
    expect(withMargin({ x0: 60, y0: 200, x1: 180, y1: 800 }, extent, 10, 100)).toEqual({ x0: 50, y0: 100, x1: 190, y1: 900 });
  });
  it('never past the photos', () => {
    expect(withMargin({ x0: 5, y0: 30, x1: 238, y1: 980 }, extent, 10, 100)).toEqual(extent);
  });
});

describe('Paragon: looking for the paper in the put-together picture', () => {
  it('the grey where no photo reaches counts as table, never as paper (also when the paper is that dark)', () => {
    // RGBA: the grey fill, a paper pixel, a table pixel
    const px = new Uint8ClampedArray([128, 128, 128, 255, 140, 138, 132, 255, 120, 80, 40, 255]);
    const g = grayForPaper(px);
    expect(g[0]).toBe(0);
    expect(g[1]).toBeGreaterThan(130);
    expect(g[2]).toBeGreaterThan(60);
  });
});
