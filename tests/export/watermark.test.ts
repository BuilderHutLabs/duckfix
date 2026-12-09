import { watermarkLine, watermarkSpots } from '../../src/export/watermark';

describe('Znak wodny', () => {
  it('three diagonal lines by default, one large line, or tiles in a brick pattern over the page', () => {
    expect(watermarkSpots('diagonal').spots).toHaveLength(3);
    expect(watermarkSpots('single')).toEqual({ length: 0.72, spots: [[0, 0]] });
    const tiles = watermarkSpots('tiled');
    expect(tiles.spots.length).toBeGreaterThan(20);
    expect(tiles.length).toBeLessThan(0.3);
    // every other row is shifted by half a step
    const row = (a: number) => tiles.spots.filter(([across]) => Math.abs(across - a) < 1e-9).map(([, along]) => along);
    expect(row(0.21)[0] - row(0)[0]).toBeCloseTo(0.27);
  });

  it('with or without today’s date', () => {
    const d = new Date(2026, 11, 7);
    expect(watermarkLine(' KOPIA ', 'pl', d)).toBe('KOPIA – 7.12.2026');
    expect(watermarkLine(' KOPIA ', 'pl', d, false)).toBe('KOPIA');
  });
});
