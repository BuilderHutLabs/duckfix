import { syncAppHeight } from '../../src/ui/viewport';

/** A window whose visible height can change, with the listeners it was given. */
function fakeWindow(height: number) {
  const listeners: Record<string, Array<() => void>> = {};
  const root = document.createElement('div');
  const win = {
    innerHeight: height,
    visualViewport: null as null | { height: number; addEventListener(t: string, f: () => void): void },
    document: { documentElement: root },
    addEventListener: (t: string, f: () => void) => (listeners[t] ??= []).push(f),
  };
  return { win, root, fire: (t: string) => listeners[t]?.forEach((f) => f()) };
}

describe('the page is as tall as the screen really shows (not 100dvh)', () => {
  it('the visible height is set as --app-h', () => {
    const { win, root } = fakeWindow(728);
    syncAppHeight(win as never);
    expect(root.style.getPropertyValue('--app-h')).toBe('728px');
  });

  it('follows the window when it changes (a turned phone, the keyboard gone)', () => {
    const { win, root, fire } = fakeWindow(728);
    syncAppHeight(win as never);
    win.innerHeight = 400;
    fire('resize');
    expect(root.style.getPropertyValue('--app-h')).toBe('400px');
  });
});
