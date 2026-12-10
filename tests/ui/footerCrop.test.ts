import { cropped } from '../../src/ui/FooterSheet';

describe('Numeracja i stopka shows the page as it will be saved', () => {
  it('a portrait page cut to its upper 40 % is shown in the cut shape (landscape), as the saved PDF', () => {
    const page = Object.assign(document.createElement('canvas'), { width: 325, height: 420 });
    const shown = cropped(page, { x: 0, y: 0, w: 1, h: 0.4 });
    expect(shown.width).toBe(325);
    expect(shown.height).toBe(168);
    expect(shown.width / shown.height).toBeGreaterThan(1); // landscape, as 612 × 316.8 pt
  });
});
