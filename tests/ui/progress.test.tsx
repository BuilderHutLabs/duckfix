import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const result = (pageId: string): PageAnalysis => ({ pageId, rotation: 0, skewDeg: 0, flags: [], confidence: 5, ms: 1 });

/** Analysis that reports one page each time `next()` is called, and ends after the last. */
function stepping() {
  let report: ((a: PageAnalysis) => void) | undefined;
  let ids: string[] = [];
  let finish: () => void = () => {};
  const analyzePages = vi.fn((pages: { id: string }[], _d: unknown, cb: (a: PageAnalysis) => void) => {
    report = cb;
    ids = pages.map((p) => p.id);
    return new Promise<void>((r) => (finish = r));
  });
  return {
    analyzePages,
    ready: () => report !== undefined,
    next: (i: number) => report!(result(ids[i])),
    end: () => finish(),
  };
}

const thumbOf = (n: number) => screen.getByRole('button', { name: new RegExp(`^${strings.page(n)}`) });

describe('progress while the pages are checked', () => {
  afterEach(() => vi.useRealTimers());

  it('a pill counts the pages, each checked page gets a ✓, and at the end "Gotowe · N stron" goes by itself', async () => {
    const a = stepping();
    const store = createAppStore(fakeDeps({ analyzePages: a.analyzePages as never }));
    render(<App store={store} />);
    act(() => store.load({ pages: docWithFlags(3).pages.map((p) => ({ ...p, analyzed: false, autoRotation: null })) }, [source]));
    await waitFor(() => expect(a.ready()).toBe(true));

    expect(screen.getByText(strings.analyzing(0, 3))).toBeTruthy();
    act(() => a.next(0));
    expect(screen.getByText(strings.analyzing(1, 3))).toBeTruthy();
    expect(thumbOf(1).querySelector('.thumb-done')).not.toBeNull();
    expect(thumbOf(2).querySelector('.thumb-done')).toBeNull();
    // the pill lies over the pages: the progress takes no room of its own
    expect(screen.getByRole('progressbar').classList.contains('progress')).toBe(true);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    act(() => {
      a.next(1);
      a.next(2);
    });
    await act(async () => a.end());
    expect(store.getState().phase).toBe('review');
    expect(screen.getByText(strings.analyzedAll(3))).toBeTruthy();
    expect(screen.getByRole('progressbar').classList.contains('done')).toBe(true);
    // the ✓ marks were for while it worked
    expect(thumbOf(1).querySelector('.thumb-done')).toBeNull();

    await act(async () => vi.advanceTimersByTime(2500));
    expect(screen.queryByText(strings.analyzedAll(3))).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});

describe('removing pages', () => {
  it('says how many went, and "Cofnij" on the note brings them back', async () => {
    const store = createAppStore(fakeDeps());
    render(<App store={store} />);
    act(() => store.load(docWithFlags(3), [source]));
    act(() => store.remove(['p1', 'p2']));
    expect(screen.getByText(strings.removedNotice(2))).toBeTruthy();
    act(() => screen.getByRole('button', { name: `${strings.undo}: ${strings.removedNotice(2)}` }).click());
    expect(store.getState().doc.pages).toHaveLength(3);
    expect(screen.queryByText(strings.removedNotice(2))).toBeNull();
  });
});

describe('Filtr: before / after', () => {
  it('the sheet has a before / after line that the arrow keys move', () => {
    const store = createAppStore(fakeDeps());
    render(<App store={store} />);
    act(() => store.load(docWithFlags(2), [source]));
    act(() => store.openFilterSheet(['p1']));
    const line = screen.getByRole('slider', { name: strings.lookCompare });
    expect(line.getAttribute('aria-valuenow')).toBe('50');
    fireEvent.keyDown(line, { key: 'ArrowLeft' });
    expect(line.getAttribute('aria-valuenow')).toBe('45');
  });
});

describe('a button that cannot work right now', () => {
  it('Cofnij with nothing to undo stays tappable, says it is off, and does nothing', () => {
    const store = createAppStore(fakeDeps());
    render(<App store={store} />);
    act(() => store.load(docWithFlags(2), [source]));
    const undo = screen.getByRole('button', { name: strings.undo });
    expect(undo.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(undo);
    expect(store.getState().doc.pages).toHaveLength(2);
    act(() => store.remove(['p1']));
    expect(screen.getByRole('button', { name: strings.undo }).getAttribute('aria-disabled')).toBe('false');
  });
});

describe('Ticker', () => {
  it('shows the new number at once (without motion no second copy stays behind)', async () => {
    const { Ticker } = await import('../../src/ui/Ticker');
    const { rerender } = render(<Ticker text="4 dokumenty" />);
    rerender(<Ticker text="3 dokumenty" />);
    expect(screen.getByText('3 dokumenty')).toBeTruthy();
    expect(screen.queryByText('4 dokumenty')).toBeNull();
  });
});

describe('opening a file from the start screen', () => {
  it('shows the editor-shaped skeleton while the file is read, and the pages after', async () => {
    let finish: () => void = () => {};
    const importFiles = vi.fn(
      () =>
        new Promise<{ sources: (typeof source)[]; pages: ReturnType<typeof docWithFlags>['pages'] }>(
          (r) => (finish = () => r({ sources: [source], pages: docWithFlags(2).pages })),
        ),
    );
    const store = createAppStore(fakeDeps({ importFiles: importFiles as never }));
    render(<App store={store} />);
    act(() => void store.open([new File(['x'], 'a.pdf', { type: 'application/pdf' })]));
    expect(document.querySelector('.opening-skeleton')).not.toBeNull();
    expect(document.querySelectorAll('.sk-cell').length).toBeGreaterThan(0);
    await act(async () => finish());
    await waitFor(() => expect(document.querySelector('.opening-skeleton')).toBeNull());
    expect(store.getState().phase).not.toBe('home');
  });
});
