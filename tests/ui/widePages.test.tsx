import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docWithFlags, fakeDeps, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

function windowIs(wide: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width: 900px') && wide,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
function open(pages = 4) {
  const store = createAppStore(fakeDeps());
  store.load(docWithFlags(pages), [source]);
  render(<App store={store} />);
  return store;
}
const panel = () => document.querySelector('.side-panel') as HTMLElement;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the pages in a wide window', () => {
  it('one panel beside them holds the name, saving, the actions and adding pages', () => {
    windowIs(true);
    open();
    const p = within(panel());
    for (const name of [
      strings.save,
      strings.select,
      strings.pageLook,
      strings.rotate,
      strings.addAtEnd,
      strings.takePhoto,
      strings.blankPage,
    ])
      expect(p.getByRole('button', { name })).toBeTruthy();
    expect(panel().querySelector('.doc-line')).not.toBeNull();
    // each of them once: nothing is left among the pages
    expect(document.querySelectorAll('.doc-line')).toHaveLength(1);
    expect(document.querySelector('.add-pair')).toBeNull();
  });

  it('"Pusta strona" there adds a page at the end', async () => {
    windowIs(true);
    const store = open(2);
    fireEvent.click(within(panel()).getByRole('button', { name: strings.blankPage }));
    await waitFor(() => expect(store.getState().doc.pages).toHaveLength(3));
    expect(
      store
        .getState()
        .doc.pages.slice(0, 2)
        .map((p) => p.id),
    ).toEqual(['p1', 'p2']);
  });

  it('choosing pages: the panel turns to what can be done with them', () => {
    windowIs(true);
    open();
    fireEvent.click(within(panel()).getByRole('button', { name: strings.select }));
    expect(within(panel()).getByRole('button', { name: strings.remove })).toBeTruthy();
    expect(within(panel()).queryByRole('button', { name: strings.blankPage })).toBeNull();
  });

  it('in a narrow window everything is where it was', () => {
    windowIs(false);
    open();
    expect(panel()).toBeNull();
    expect(document.querySelector('.grid-wrap .doc-line')).not.toBeNull();
    expect(document.querySelector('.grid .add-pair')).not.toBeNull();
    expect(document.querySelector('.review > .action-bar')).not.toBeNull();
  });
});

describe('the preview in a wide window', () => {
  const openPreview = () => {
    const store = open();
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    return store;
  };
  const rail = () => document.querySelector('.page-rail') as HTMLElement;

  it('all the pages stand at its side: the shown one is marked, a click goes straight to another', () => {
    windowIs(true);
    const store = openPreview();
    const items = within(rail()).getAllByRole('button');
    expect(items.map((b) => b.getAttribute('aria-label'))).toEqual([1, 2, 3, 4].map((n) => strings.page(n)));
    expect(items[0].getAttribute('aria-current')).toBe('page');
    fireEvent.click(items[3]);
    expect(store.getState().previewId).toBe('p4');
    expect(within(rail()).getAllByRole('button')[3].getAttribute('aria-current')).toBe('page');
  });

  it('Edytuj and Prostuj take the room for their own tools', () => {
    windowIs(true);
    openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.straighten }));
    expect(rail()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    expect(rail()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    expect(rail()).toBeNull();
  });

  it('a phone has no such column', () => {
    windowIs(false);
    openPreview();
    expect(rail()).toBeNull();
  });
});
