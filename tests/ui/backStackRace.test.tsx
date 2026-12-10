import { act, render } from '@testing-library/react';
import { resetBackStack, useBackLayer } from '../../src/ui/backStack';

function Layer({ on }: { on: boolean }) {
  useBackLayer(on, () => {});
  return null;
}

describe('Wstecz: a window closed and opened again at once (a wrong password)', () => {
  beforeEach(() => resetBackStack());
  afterEach(() => vi.restoreAllMocks());

  it('the new step is added only after the browser has gone back, so the count is never lost', async () => {
    const log: string[] = [];
    vi.spyOn(window.history, 'pushState').mockImplementation(() => void log.push('push'));
    // the browser goes back a moment later, as a real one does
    vi.spyOn(window.history, 'back').mockImplementation(() => {
      log.push('back');
      setTimeout(() => window.dispatchEvent(new PopStateEvent('popstate')), 60);
    });
    const { rerender } = render(<Layer key="a" on />);
    expect(log).toEqual(['push']);
    // the window closes (its step is taken back) and, while the browser is still going back, a new one opens
    rerender(<Layer key="a" on={false} />);
    await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(log).toEqual(['push', 'back']);
    rerender(<Layer key="b" on />);
    expect(log).toEqual(['push', 'back']); // the new step waits
    await act(() => new Promise((r) => setTimeout(r, 150)));
    expect(log).toEqual(['push', 'back', 'push']); // added after the browser went back
  });

  it('a window that closes before its step was added takes nothing back', async () => {
    const log: string[] = [];
    vi.spyOn(window.history, 'pushState').mockImplementation(() => void log.push('push'));
    vi.spyOn(window.history, 'back').mockImplementation(() => {
      log.push('back');
      setTimeout(() => window.dispatchEvent(new PopStateEvent('popstate')), 60);
    });
    const { rerender } = render(<Layer key="a" on />);
    rerender(<Layer key="a" on={false} />);
    await act(() => new Promise((r) => setTimeout(r, 10)));
    rerender(<Layer key="b" on />); // waits for the browser
    rerender(<Layer key="b" on={false} />); // and closes before its step was added
    await act(() => new Promise((r) => setTimeout(r, 10)));
    await act(() => new Promise((r) => setTimeout(r, 150)));
    expect(log).toEqual(['push', 'back']);
  });
});
