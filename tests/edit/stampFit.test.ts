import { fitStamp } from '../../src/edit/stampFit';

describe('fitStamp (a signature or stamp keeps its own shape on any page)', () => {
  it("portrait page: the wanted width, the height from the picture's shape", () => {
    const b = fitStamp(0.3, 0.707, 2, 0.4);
    expect(b.w).toBeCloseTo(0.3);
    expect(b.h).toBeCloseTo((0.3 * 0.707) / 2);
  });

  it('landscape page, a round stamp: too tall is made smaller as a whole, never stretched sideways', () => {
    const pageAspect = 1.414;
    const b = fitStamp(0.36, pageAspect, 1, 0.4);
    expect(b.h).toBeCloseTo(0.4);
    // shown on the page: width in px / height in px = the picture's own shape
    expect((b.w * pageAspect) / b.h).toBeCloseTo(1);
  });
});
