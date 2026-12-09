import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

function editor() {
  const store = createAppStore(fakeDeps({ shareFirst: false }));
  store.load(docWithFlags(3), [source]);
  render(<App store={store} />);
  fireEvent.click(screen.getByRole('button', { name: strings.moreDoc }));
  return store;
}
const tile = (name: string) => screen.getByRole('button', { name });

describe('PDF tools under ⋯ in the editor', () => {
  it('the tools for this document, named for it; the usual items stay', () => {
    editor();
    expect(screen.getByText(strings.toolsForDoc)).toBeTruthy();
    for (const name of [
      strings.toolCompress,
      strings.toolEncrypt,
      strings.toolAttach,
      strings.toolSplit,
      strings.toolDelete,
      strings.toolReorder,
      strings.toolToJpg,
    ])
      expect(tile(name)).toBeTruthy();
    expect(screen.queryByRole('button', { name: strings.toolMerge })).toBeNull();
    expect(screen.queryByRole('button', { name: strings.toolFix })).toBeNull(); // it fixes a file as it opens: start screen only
    expect(screen.getByRole('button', { name: strings.select })).toBeTruthy();
    expect(screen.getByRole('button', { name: strings.pageLook })).toBeTruthy();
  });

  it('Popraw tekst: the page is chosen first, then it opens straight in Edytuj with the tool on', async () => {
    const store = editor();
    fireEvent.click(tile(strings.toolFixText));
    expect(screen.getByText(strings.fixPickHint)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${strings.page(2)}`) }));
    expect(store.getState().previewId).toBe('p2');
    await waitFor(() => expect(screen.getByRole('button', { name: strings.editDone })).toBeTruthy());
    expect(screen.getByRole('button', { name: strings.fixManual })).toBeTruthy();
  });

  it('Kompresuj closes the menu and opens its sheet', () => {
    editor();
    fireEvent.click(tile(strings.toolCompress));
    expect(screen.getByRole('dialog', { name: strings.compressTitle })).toBeTruthy();
    expect(screen.queryByText(strings.toolsForDoc)).toBeNull();
  });

  it('Usuń strony: picking pages', () => {
    const store = editor();
    fireEvent.click(tile(strings.toolDelete));
    expect(store.getState().selecting).toBe(true);
    expect(store.getState().tool).toBe('delete');
  });

  it('Dołącz plik: the chosen files are added at the end', async () => {
    const store = editor();
    const input = document.querySelector('input.more-attach') as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    fireEvent.click(tile(strings.toolAttach));
    expect(click).toHaveBeenCalled();
    await act(async () => fireEvent.change(input, { target: { files: [new File(['x'], 'b.pdf'), new File(['y'], 'c.pdf')] } }));
    await waitFor(() => expect(store.getState().doc.pages.length).toBeGreaterThan(3));
  });
});

describe('Usuń strony', () => {
  const start = (n = 3, flagged = {}) => {
    const store = createAppStore(fakeDeps({ shareFirst: false }));
    store.load(docWithFlags(n, flagged), [source]);
    render(<App store={store} />);
    act(() => store.runTool('delete'));
    return store;
  };
  const pageBtn = (n: number) => screen.getByRole('button', { name: new RegExp(`^${strings.page(n)}`) });

  it('picked pages are marked for deleting; the bar says how many go', () => {
    start();
    expect(document.querySelector('.grid.deleting')).not.toBeNull();
    const go = () => screen.getByRole('button', { name: strings.toolDelete }) as HTMLButtonElement; // nothing picked yet
    expect(go().disabled).toBe(true);
    fireEvent.click(pageBtn(2));
    fireEvent.click(pageBtn(3));
    expect(screen.getByRole('button', { name: strings.deleteCount(2) })).toBeTruthy();
    expect(screen.getByRole('button', { name: strings.cancel })).toBeTruthy();
    expect(screen.queryByRole('button', { name: strings.rotate })).toBeNull(); // only deleting here
  });

  it('deleting removes the pages, ends the tool, and can be undone', () => {
    const store = start();
    fireEvent.click(pageBtn(2));
    fireEvent.click(screen.getByRole('button', { name: strings.deleteCount(1) }));
    expect(store.getState().doc.pages.map((p) => p.id)).toEqual(['p1', 'p3']);
    expect(store.getState().tool).toBeNull();
    expect(store.getState().selecting).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: strings.undo }));
    expect(store.getState().doc.pages).toHaveLength(3);
  });

  it('every page picked: not allowed, at least one page stays', () => {
    start(2);
    fireEvent.click(pageBtn(1));
    fireEvent.click(pageBtn(2));
    expect((screen.getByRole('button', { name: strings.deleteCount(2) }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(strings.deleteKeepOne)).toBeTruthy();
  });

  it('Anuluj leaves without deleting', () => {
    const store = start();
    fireEvent.click(pageBtn(1));
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    expect(store.getState().doc.pages).toHaveLength(3);
    expect(store.getState().tool).toBeNull();
    expect(store.getState().selecting).toBe(false);
  });

  it('choosing pages: each page is an active button that says whether it is chosen (not a disabled sortable)', () => {
    start(3);
    const first = screen.getByRole('button', { name: new RegExp(`^${strings.page(1)}`) });
    expect(first.getAttribute('aria-disabled')).toBeNull();
    expect(first.getAttribute('aria-roledescription')).toBeNull();
    expect(first.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(first);
    expect(screen.getByRole('button', { name: new RegExp(`^${strings.page(1)}`) }).getAttribute('aria-pressed')).toBe('true');
  });

  it('blank pages: "Usuń puste" is offered here too', () => {
    start(3, { 1: ['blank'] });
    expect(screen.getByRole('button', { name: strings.removeBlank(1) })).toBeTruthy();
  });
});

describe('Kolejność stron', () => {
  const start = () => {
    const store = createAppStore(fakeDeps({ shareFirst: false }));
    store.load(docWithFlags(3), [source]);
    render(<App store={store} />);
    act(() => store.runTool('reorder'));
    return store;
  };
  const pageBtn = (n: number) => screen.getByRole('button', { name: new RegExp(`^${strings.page(n)}`) });

  it('says how to move a page; a tap does not turn the page here', () => {
    const store = start();
    expect(screen.getByText(strings.reorderHint)).toBeTruthy();
    expect(document.querySelector('.grid.reordering')).not.toBeNull();
    fireEvent.click(pageBtn(1));
    expect(store.getState().doc.pages[0].rotation).toBe(0);
  });

  it('"Gotowe" ends it; afterwards a tap shows the page again', () => {
    const store = start();
    fireEvent.click(screen.getByRole('button', { name: strings.selectDone }));
    expect(store.getState().tool).toBeNull();
    expect(document.querySelector('.grid.reordering')).toBeNull();
    fireEvent.click(pageBtn(1));
    expect(store.getState().previewId).toBe('p1');
  });
});
