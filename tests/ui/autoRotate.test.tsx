import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import type { PageAnalysis } from '../../src/pipeline/analyze';
import { docWithFlags, fakeDeps, source } from './fixtures';

beforeEach(() => localStorage.clear());

/** analyzePages that reports page 1 as upside down and unsure. */
const turning = () =>
  vi.fn(async (pages: { id: string }[], _d: unknown, onResult: (a: PageAnalysis) => void) => {
    onResult({ pageId: pages[0].id, rotation: 180, skewDeg: 0, flags: ['check-orientation'], confidence: 1, ms: 1 });
  });

describe('"Obracaj strony automatycznie"', () => {
  it('on by default: a page found upside down is turned', async () => {
    const deps = fakeDeps({ analyzePages: turning() as never });
    const store = createAppStore(deps);
    act(() => store.load({ pages: docWithFlags(1).pages.map((p) => ({ ...p, analyzed: false })) }, [source]));
    await waitFor(() => expect(store.getState().doc.pages[0].analyzed).toBe(true));
    expect(store.getState().doc.pages[0].autoRotation).toBe(180);
  });

  it('off (switched on the start screen, remembered): pages keep the way they are and are not flagged for it', async () => {
    const deps = fakeDeps({ analyzePages: turning() as never, storage: localStorage });
    const first = createAppStore(deps);
    render(<App store={first} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    const toggle = screen.getByRole('checkbox', { name: strings.autoRotate }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(first.getState().autoRotate).toBe(false);

    const store = createAppStore(deps); // read again from storage
    expect(store.getState().autoRotate).toBe(false);
    act(() => store.load({ pages: docWithFlags(1).pages.map((p) => ({ ...p, analyzed: false })) }, [source]));
    await waitFor(() => expect(store.getState().doc.pages[0].analyzed).toBe(true));
    const page = store.getState().doc.pages[0];
    expect(page.autoRotation ?? 0).toBe(0);
    expect(page.flags).not.toContain('check-orientation');
  });

  it('is in the ⋯ settings of the editor too', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(2), [source]);
    render(<App store={store} />);
    fireEvent.click(screen.getByRole('button', { name: strings.moreDoc }));
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    expect(screen.getByRole('checkbox', { name: strings.autoRotate })).toBeTruthy();
  });
});

/** analyzePages that reports page 1 as blank. */
const blankFound = () =>
  vi.fn(async (pages: { id: string }[], _d: unknown, onResult: (a: PageAnalysis) => void) => {
    onResult({ pageId: pages[0].id, rotation: 0, skewDeg: 0, flags: ['blank'], confidence: 1, ms: 1 });
  });
const fresh = () => ({ pages: docWithFlags(1).pages.map((p) => ({ ...p, analyzed: false })) });

describe('"Po otwarciu pliku": three switches, each saying what it does', () => {
  it('the settings group them under one heading, each with a line of what it does', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    expect(screen.getByText(strings.afterOpening)).toBeTruthy();
    for (const [name, hint] of [
      [strings.autoRotate, strings.autoRotateHint],
      [strings.deskew, strings.deskewOnHint],
      [strings.detectBlank, strings.detectBlankHint],
    ]) {
      expect(screen.getByRole('checkbox', { name })).toBeTruthy();
      expect(screen.getByText(hint)).toBeTruthy();
    }
  });

  it('"Wykrywaj puste strony" off (remembered): a blank page is not marked', async () => {
    const deps = fakeDeps({ analyzePages: blankFound() as never, storage: localStorage });
    const first = createAppStore(deps);
    first.setDetectBlank(false);
    const store = createAppStore(deps);
    expect(store.getState().detectBlank).toBe(false);
    act(() => store.load(fresh(), [source]));
    await waitFor(() => expect(store.getState().doc.pages[0].analyzed).toBe(true));
    expect(store.getState().doc.pages[0].flags).not.toContain('blank');
  });

  it('all three off: the pages are not looked at at all (the file opens at once)', async () => {
    const analyzePages = blankFound();
    const store = createAppStore(fakeDeps({ analyzePages: analyzePages as never }));
    store.setAutoRotate(false);
    store.setDeskew(false);
    store.setDetectBlank(false);
    act(() => store.load(fresh(), [source]));
    expect(store.getState().doc.pages[0].analyzed).toBe(true);
    expect(store.getState().doc.pages[0].flags).toEqual([]);
    expect(store.getState().phase).toBe('review');
    expect(analyzePages).not.toHaveBeenCalled();
  });
});

describe('Polityka prywatności', () => {
  it('Ustawienia, Pomoc: a link to the privacy page in the language of the app, in a new tab', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    const link = within(screen.getByRole('dialog', { name: strings.settings })).getByRole('link', {
      name: strings.privacyPolicy,
    }) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toMatch(/prywatnosc\/$/);
    expect(link.target).toBe('_blank');
  });

  it('the welcome card links to it too', () => {
    localStorage.removeItem('duckfix-tour3');
    render(<App store={createAppStore(fakeDeps())} />);
    expect(screen.getAllByRole('link', { name: strings.privacyPolicy }).length).toBeGreaterThan(0);
  });
});

describe('editor tip and rename sheet', () => {
  it('the first tip says it plainly (no "Nowość")', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(2), [source]);
    render(<App store={store} />);
    expect(screen.getByText(strings.tipEditor)).toBeTruthy();
    expect(screen.queryByText(/Nowość/)).toBeNull();
  });

  it('the rename sheet sits above the on-screen keyboard', () => {
    const vv = Object.assign(new EventTarget(), { height: 500, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    try {
      const store = createAppStore(fakeDeps());
      store.load(docWithFlags(2), [source]);
      render(<App store={store} />);
      fireEvent.click(screen.getByRole('button', { name: strings.renameDoc('skan') }));
      const sheet = screen.getByRole('dialog', { name: strings.renameTitle }) as HTMLElement;
      expect(sheet.style.marginBottom).toBe('300px');
      act(() => {
        vv.height = 800;
        vv.dispatchEvent(new Event('resize'));
      });
      expect(sheet.style.marginBottom).toBe('0px');
    } finally {
      Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
    }
  });
});
