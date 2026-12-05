import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEAVE_MS, captureGrid, playGrid, removeWithMotion } from '../../src/ui/gridMotion';

function grid(ids: string[]) {
  document.body.innerHTML = ids.map((id) => `<div class="cell" data-page="${id}"></div>`).join('');
  const animate = vi.fn(() => ({}) as Animation);
  document.querySelectorAll('.cell').forEach((el) => ((el as unknown as { animate: unknown }).animate = animate));
  return animate;
}
const motion = (ok: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: !ok && q.includes('reduce'), addEventListener() {} }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('pages leaving the grid', () => {
  it('the leaving pages shrink and fade first; they are taken out afterwards', () => {
    motion(true);
    const animate = grid(['a', 'b', 'c']);
    const run = vi.fn();
    removeWithMotion(['b'], run);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(LEAVE_MS);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('with less motion asked for (or no animation in the browser) they go at once', () => {
    motion(false);
    const animate = grid(['a', 'b']);
    const run = vi.fn();
    removeWithMotion(['a'], run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(animate).not.toHaveBeenCalled();
  });

  it('the others glide from where they were', () => {
    motion(true);
    const animate = grid(['a', 'c']);
    const rects: Record<string, number> = { a: 0, c: 200 };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const x = rects[(this as HTMLElement).dataset.page!] ?? 0;
      return { left: x, top: 0, width: 100, height: 100, right: x + 100, bottom: 100, x, y: 0, toJSON() {} } as DOMRect;
    });
    captureGrid();
    rects.c = 100; // b is gone: c moved left by 100 px
    playGrid();
    expect(animate).toHaveBeenCalledTimes(1);
    expect((animate.mock.calls[0] as unknown[])[0]).toEqual([{ transform: 'translate(100px, 0px)' }, { transform: 'none' }]);
  });
});
