import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
import { createAppStore, type AppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { markTip } from '../../src/ui/Tips';
import type { PageAnalysis } from '../../src/pipeline/analyze';
import { docWithFlags, fakeDeps, source } from './fixtures';

beforeEach(() => localStorage.clear());

function open(flagged: Parameters<typeof docWithFlags>[1] = {}): AppStore {
  const store = createAppStore(fakeDeps());
  store.load(docWithFlags(3, flagged), [source]);
  render(<App store={store} />);
  return store;
}
const tips = () => document.querySelectorAll('.coach-tip');

describe('tips in place', () => {
  it('first time in the editor: one tip with a picture at the pages; Jasne hides it for good', () => {
    open();
    expect(tips()).toHaveLength(1);
    expect(screen.getByText(strings.tipEditor)).toBeTruthy();
    expect(document.querySelector('.coach-tip .tour-scene-pages')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: strings.tipOk }));
    expect(tips()).toHaveLength(0);
    cleanup();
    open();
    expect(screen.queryByText(strings.tipEditor)).toBeNull();
  });

  it('a tap on Jasne stays on the tip: it does not go through to the page under it', () => {
    const store = open();
    const ok = screen.getByRole('button', { name: strings.tipOk });
    fireEvent.pointerDown(ok);
    // still there when the finger lifts, so the click lands on Jasne, not on a page below
    expect(tips()).toHaveLength(1);
    fireEvent.click(ok);
    expect(tips()).toHaveLength(0);
    expect(store.getState().previewId).toBeNull();
  });

  it('a tap anywhere on the tip itself puts it away, without touching what is under it', () => {
    const store = open();
    const tip = document.querySelector('.coach-tip') as HTMLElement;
    fireEvent.pointerDown(tip);
    expect(tips()).toHaveLength(1);
    fireEvent.click(tip);
    expect(tips()).toHaveLength(0);
    expect(store.getState().previewId).toBeNull();
  });

  it('any tap elsewhere puts it away too', () => {
    open();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText(strings.tipEditor)).toBeNull();
  });

  it('pages to check: their tip comes once the first one is seen, never two at once', () => {
    open({ 0: ['check-orientation'], 1: ['low-text'] });
    expect(tips()).toHaveLength(1);
    expect(screen.getByText(strings.tipEditor)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.tipOk }));
    expect(screen.getByText(strings.tipCheck(2, [strings.tipReasons['check-orientation'], strings.tipReasons['low-text']]))).toBeTruthy();
    expect(document.querySelector('.coach-tip .tour-scene-camera')).not.toBeNull();
  });

  it('the tip about pages to check says why (one page: "ją"), not that they are crooked', () => {
    markTip('editor');
    open({ 1: ['low-text'] });
    const text = strings.tipCheck(1, [strings.tipReasons['low-text']]);
    expect(screen.getByText(text)).toBeTruthy();
    expect(text).toContain('tylko ją');
    expect(text).not.toMatch(/krzywo/);
  });

  it('no tip while the ⋯ menu is open', () => {
    open();
    expect(tips()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: strings.moreDoc }));
    expect(tips()).toHaveLength(0);
  });

  it('no tip for pages to check while turning them', () => {
    markTip('editor');
    const store = open({ 0: ['check-orientation'] });
    act(() => store.startRotating(true));
    expect(tips()).toHaveLength(0);
  });

  it('the first preview points at Edytuj', () => {
    markTip('editor');
    const store = open();
    act(() => store.openPreview('p1'));
    expect(screen.getByText(strings.tipPreview)).toBeTruthy();
    expect(document.querySelector('.coach-tip .tour-scene-edit')).not.toBeNull();
  });

  it('once Edytuj is known, the preview says how to zoom (two fingers or a double tap)', () => {
    markTip('editor');
    markTip('preview');
    const store = open();
    act(() => store.openPreview('p1'));
    expect(screen.getByText(strings.tipZoom)).toBeTruthy();
  });

  it('the first Prostuj explains the scale, 0° and Auto', () => {
    markTip('editor');
    markTip('preview');
    markTip('zoom');
    const store = open();
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000); // past the preview's ghost-tap guard
    fireEvent.click(screen.getByRole('button', { name: strings.straighten }));
    expect(screen.getByText(strings.tipStraighten)).toBeTruthy();
    vi.restoreAllMocks();
  });

  it('"Pokaż pomocnika" brings the new tips back too', async () => {
    markTip('zoom');
    markTip('straighten');
    markTip('fixtext');
    const { resetTips } = await import('../../src/ui/Tips');
    resetTips();
    expect(localStorage.getItem('duckfix-tip-zoom')).toBeNull();
  });
});

describe('the duck says what it did', () => {
  const fixing = () =>
    vi.fn(async (pages: { id: string }[], _d: unknown, onResult: (a: PageAnalysis) => void) => {
      onResult({ pageId: pages[0].id, rotation: 90, skewDeg: 0, flags: [], confidence: 9, ms: 1 });
      onResult({ pageId: pages[1].id, rotation: 0, skewDeg: 2, flags: [], confidence: 9, ms: 1 });
      onResult({ pageId: pages[2].id, rotation: 0, skewDeg: 0, flags: [], confidence: 9, ms: 1 });
    });
  const unanalyzed = () => ({ pages: docWithFlags(3).pages.map((p) => ({ ...p, analyzed: false })) });

  it('after opening: how many pages it turned and straightened; Cofnij puts them back', async () => {
    markTip('editor');
    const store = createAppStore(fakeDeps({ analyzePages: fixing() as never }));
    render(<App store={store} />);
    act(() => store.load(unanalyzed(), [source]));
    await waitFor(() => expect(screen.getByText(strings.autoFixed(1, 1))).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: strings.undo + ' ' + strings.autoFixedWhat }));
    const [a, b] = store.getState().doc.pages;
    expect(a.rotation).toBe(0);
    expect(b.skewDeg).toBe(0);
    expect(screen.queryByText(strings.autoFixed(1, 1))).toBeNull();
    act(() => store.undo());
    expect(store.getState().doc.pages[0].rotation).toBe(90);
  });

  it('the tip waits until the duck note is gone, so Cofnij is never covered; the note goes by itself after a while', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const store = createAppStore(fakeDeps({ analyzePages: fixing() as never }));
      render(<App store={store} />);
      act(() => store.load(unanalyzed(), [source]));
      await waitFor(() => expect(screen.getByText(strings.autoFixed(1, 1))).toBeTruthy());
      expect(tips()).toHaveLength(0);
      act(() => vi.advanceTimersByTime(12_000));
      expect(screen.queryByText(strings.autoFixed(1, 1))).toBeNull();
      expect(screen.getByText(strings.tipEditor)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says nothing when nothing was changed', async () => {
    const quiet = vi.fn(async (pages: { id: string }[], _d: unknown, onResult: (a: PageAnalysis) => void) => {
      for (const p of pages) onResult({ pageId: p.id, rotation: 0, skewDeg: 0, flags: [], confidence: 9, ms: 1 });
    });
    const store = createAppStore(fakeDeps({ analyzePages: quiet as never }));
    act(() => store.load(unanalyzed(), [source]));
    await waitFor(() => expect(store.getState().phase).toBe('review'));
    expect(store.getState().autoFixed).toBeNull();
  });

  it('messages come with the duck', () => {
    markTip('editor');
    const store = open();
    act(() => store.runTool('unlock'));
    expect(document.querySelector('.notice-banner .duck-svg')).not.toBeNull();
  });
});
