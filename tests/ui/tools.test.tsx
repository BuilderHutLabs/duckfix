import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docWithFlags, fakeDeps, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

function editor() {
  const store = createAppStore(fakeDeps({ shareFirst: false }));
  store.load(docWithFlags(3), [source]);
  render(<App store={store} />);
  fireEvent.click(screen.getByRole('button', { name: strings.more }));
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
      strings.toolToJpg,
    ])
      expect(tile(name)).toBeTruthy();
    expect(screen.queryByRole('button', { name: strings.toolMerge })).toBeNull();
    expect(screen.getByRole('button', { name: strings.select })).toBeTruthy();
    expect(screen.getByRole('button', { name: strings.pageLook })).toBeTruthy();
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
