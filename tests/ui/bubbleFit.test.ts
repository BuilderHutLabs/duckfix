import { fitBubble } from '../../src/ui/edit/bubbleFit';

/** The screen between the top bar and the tools at the bottom (a phone, 390 wide). */
const area = { left: 0, top: 90, right: 390, bottom: 700 };
const size = { w: 300, h: 56 };
const gap = 50;

describe('where the bar over a selected item goes on the screen', () => {
  it('room over the item: over it, centred on it, arrow in the middle', () => {
    const f = fitBubble({ left: 145, right: 245, top: 400, bottom: 450 }, size, gap, area);
    expect(f.side).toBe('above');
    expect(f.y + size.h).toBe(400 - gap);
    expect(f.x).toBe(195 - 150);
    expect(f.arrow).toBe(150);
    expect(f.hidden).toBe(false);
  });

  it('an item near the top (under the top bar): under it, not hidden by the bar', () => {
    const f = fitBubble({ left: 200, right: 330, top: 120, bottom: 170 }, size, gap, area);
    expect(f.side).toBe('below');
    expect(f.y).toBe(170 + gap);
    expect(f.y).toBeGreaterThanOrEqual(area.top);
  });

  it('an item at the right edge: the bar stays on the screen, its arrow still points at the item', () => {
    const f = fitBubble({ left: 300, right: 380, top: 400, bottom: 450 }, size, gap, area);
    expect(f.x + size.w).toBeLessThanOrEqual(area.right - 8);
    expect(f.x).toBeGreaterThanOrEqual(area.left + 8);
    expect(f.x + f.arrow).toBe(340); // under the item's middle
  });

  it('a bar wider than the screen starts at its left edge', () => {
    const f = fitBubble({ left: 100, right: 200, top: 400, bottom: 450 }, { w: 500, h: 56 }, gap, area);
    expect(f.x).toBe(area.left + 8);
  });

  it('zoomed in, the item over the whole screen: the bar sits inside the screen, over the item', () => {
    const f = fitBubble({ left: -400, right: 900, top: -300, bottom: 1500 }, size, gap, area);
    expect(f.side).toBe('inside');
    expect(f.y).toBeGreaterThanOrEqual(area.top + 8);
    expect(f.y + size.h).toBeLessThanOrEqual(area.bottom - 8);
    expect(f.x).toBeGreaterThanOrEqual(area.left + 8);
    expect(f.x + size.w).toBeLessThanOrEqual(area.right - 8);
  });

  it('zoomed in, the item partly off the right side: the arrow points at the part that is seen', () => {
    const f = fitBubble({ left: 250, right: 900, top: 400, bottom: 500 }, size, gap, area);
    expect(f.x + size.w).toBeLessThanOrEqual(area.right - 8);
    const tip = f.x + f.arrow;
    expect(tip).toBeGreaterThanOrEqual(250);
    expect(tip).toBeLessThanOrEqual(390);
  });

  it('the item moved off the screen: the bar is hidden (it comes back with the item)', () => {
    expect(fitBubble({ left: 500, right: 600, top: 400, bottom: 450 }, size, gap, area).hidden).toBe(true);
    expect(fitBubble({ left: 100, right: 200, top: 720, bottom: 800 }, size, gap, area).hidden).toBe(true);
    expect(fitBubble({ left: 100, right: 200, top: 10, bottom: 80 }, size, gap, area).hidden).toBe(true);
  });
});
