import { act, fireEvent, render, screen, within } from '@testing-library/react';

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
import { docWithFlags, fakeDeps, source } from './fixtures';

function splitting(pages = 5) {
  const store = createAppStore(fakeDeps({ shareFirst: false }));
  store.load(docWithFlags(pages), [source]);
  render(<App store={store} />);
  act(() => store.runTool('split'));
  return store;
}
const region = () => screen.getByRole('region', { name: strings.splitTitle });
const go = () =>
  within(region())
    .getAllByRole('button')
    .find((b) => b.classList.contains('btn-primary')) as HTMLButtonElement;
const chips = () => [...region().querySelectorAll('.split-chip')].map((c) => c.textContent);

describe('Podziel: scissors between pages', () => {
  it('starts with Nożyczkami and no cut: the button asks where to cut', () => {
    splitting();
    expect(within(region()).getByRole('button', { name: strings.splitModeCuts }).getAttribute('aria-pressed')).toBe('true');
    expect(go().disabled).toBe(true);
    expect(go().textContent).toBe(strings.splitPickCuts);
  });

  it('a cut before page 3 makes 2 parts: 1–2 and 3–5', () => {
    splitting();
    fireEvent.click(screen.getByRole('button', { name: strings.splitCut(3) }));
    expect(screen.getByRole('button', { name: strings.splitCut(3) }).getAttribute('aria-pressed')).toBe('true');
    expect(chips()).toEqual(['1–2', '3–5']);
    expect(go().textContent).toBe(strings.splitGoN(2));
    fireEvent.click(screen.getByRole('button', { name: strings.splitCut(3) }));
    expect(go().disabled).toBe(true);
  });

  it('Co stronę: every page its own file', () => {
    splitting();
    fireEvent.click(screen.getByRole('button', { name: strings.splitModeEach }));
    expect(go().textContent).toBe(strings.splitGoN(5));
  });

  it('Co N stron: starts at 2, + and − change it, never below 2', () => {
    splitting();
    fireEvent.click(screen.getByRole('button', { name: strings.splitModeEvery }));
    expect(screen.getByText(strings.splitEvery(2))).toBeTruthy();
    expect(chips()).toEqual(['1–2', '3–4', '5']);
    fireEvent.click(screen.getByRole('button', { name: strings.splitMore }));
    expect(chips()).toEqual(['1–3', '4–5']);
    fireEvent.click(screen.getByRole('button', { name: strings.splitFewer }));
    fireEvent.click(screen.getByRole('button', { name: strings.splitFewer }));
    expect(screen.getByText(strings.splitEvery(2))).toBeTruthy();
  });

  it('a scissors tap in another mode keeps its cuts and switches to Nożyczkami', () => {
    splitting();
    fireEvent.click(screen.getByRole('button', { name: strings.splitModeEach }));
    fireEvent.click(screen.getByRole('button', { name: strings.splitCut(2) }));
    expect(within(region()).getByRole('button', { name: strings.splitModeCuts }).getAttribute('aria-pressed')).toBe('true');
    expect(chips()).toEqual(['1–2', '3', '4', '5']);
  });

  it('the button opens the Podziel save sheet; its Anuluj comes back here', () => {
    const store = splitting();
    fireEvent.click(screen.getByRole('button', { name: strings.splitCut(4) }));
    fireEvent.click(go());
    expect(store.getState().splitParts).toEqual([
      ['p1', 'p2', 'p3'],
      ['p4', 'p5'],
    ]);
    const sheet = screen.getByRole('dialog', { name: strings.splitTitle });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.cancel }));
    expect(region()).toBeTruthy();
  });

  it('a 1-page document: no scissors, says there is nothing to split', () => {
    splitting(1);
    expect(screen.queryByRole('button', { name: strings.splitCut(2) })).toBeNull();
    expect(screen.getByText(strings.splitOnePage)).toBeTruthy();
    expect(go().disabled).toBe(true);
  });

  it('not cut yet: plain pages, no part colours or numbers; once cut, each part has its colour (the first the app accent)', () => {
    splitting();
    expect(region().querySelectorAll('.split-part-tag')).toHaveLength(0);
    expect(region().querySelectorAll('.split-thumb.whole')).toHaveLength(5);
    fireEvent.click(within(region()).getByRole('button', { name: strings.splitCut(3) }));
    expect(region().querySelectorAll('.split-part-tag')).toHaveLength(5);
    expect((region().querySelector('.split-thumb') as HTMLElement).style.getPropertyValue('--c')).toBe('var(--accent)');
  });

  it('Esc leaves Podziel too (as ✕)', () => {
    const store = splitting();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(store.getState().tool).toBeNull();
  });

  it('✕ leaves Podziel for the editor', () => {
    const store = splitting();
    fireEvent.click(within(region()).getByRole('button', { name: strings.close }));
    expect(store.getState().tool).toBeNull();
  });
});
