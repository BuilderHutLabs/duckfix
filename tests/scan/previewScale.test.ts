import { frameBox, previewScale } from '../../src/scan/warp';

describe('the crop screen picture', () => {
  it('a usual photo: at most 1600 px on its long side', () => {
    expect(4000 * previewScale(4000, 3000)).toBeCloseTo(1600, 5);
  });
  it('a long receipt: at least 800 px across, so its ends can be read magnified', () => {
    expect(1300 * previewScale(1300, 7000)).toBeCloseTo(800, 5);
  });
  it('never bigger than the photo, nor longer than 6000 px', () => {
    expect(previewScale(600, 3000)).toBe(1);
    expect(20000 * previewScale(1000, 20000)).toBeCloseTo(6000, 5);
  });
});

describe('straightening reads only what is inside the frame', () => {
  it('the frame with a pixel of room, in whole pixels', () => {
    const q = [
      { x: 100.4, y: 1200.2 },
      { x: 900.6, y: 1190 },
      { x: 905, y: 4800.5 },
      { x: 98, y: 4810 },
    ] as const;
    expect(frameBox([...q] as never, 1000, 6000)).toEqual({ x: 97, y: 1189, w: 809, h: 3622 });
  });
  it('never past the photo', () => {
    const full = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 6000 },
      { x: 0, y: 6000 },
    ];
    expect(frameBox(full as never, 1000, 6000)).toEqual({ x: 0, y: 0, w: 1000, h: 6000 });
  });
});
