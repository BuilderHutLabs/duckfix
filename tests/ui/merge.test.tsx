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
import { fileGroups } from '../../src/ui/MergeScreen';
import type { SourceFile } from '../../src/import/importFiles';
import { fakeDeps, page } from './fixtures';

const umowa: SourceFile = { id: 'fu', name: 'Umowa.pdf', type: 'pdf', blob: new Blob(['x'.repeat(2000)]) };
const aneks: SourceFile = { id: 'fa', name: 'Aneks.pdf', type: 'pdf', blob: new Blob(['x'.repeat(1000)]) };
const on = (fileId: string, id: string) =>
  page(id, { source: { kind: 'pdf', fileId, pageIndex: 0, baseRotation: 0, hasTextLayer: false } });

async function merging() {
  const importFiles = vi.fn(async () => ({
    sources: [umowa, aneks],
    pages: [on('fu', 'u1'), on('fu', 'u2'), on('fu', 'u3'), on('fa', 'a1'), on('fa', 'a2')],
  }));
  const store = createAppStore(fakeDeps({ importFiles: importFiles as never, shareFirst: false }));
  render(<App store={store} />);
  await act(() => store.open([new File(['x'], 'Umowa.pdf'), new File(['y'], 'Aneks.pdf')], 'merge'));
  return store;
}
const screenEl = () => screen.getByRole('region', { name: strings.mergeTitle });
const cards = () => [...screenEl().querySelectorAll('.merge-file strong')].map((e) => e.textContent);
const ids = (store: ReturnType<typeof createAppStore>) => store.getState().doc.pages.map((p) => p.id);
const menuFor = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: strings.mergeFileMore(name) }));
  return screen.getByRole('menu', { name });
};

describe('Połącz: list of files', () => {
  it('shows each file as a card in order, with its pages and size; no "to check" noise', async () => {
    await merging();
    expect(screen.getByRole('heading', { name: strings.mergeTitle })).toBeTruthy();
    expect(cards()).toEqual(['Umowa.pdf', 'Aneks.pdf']);
    expect(screenEl().textContent).toContain(strings.docPages(3));
    expect(screenEl().textContent).toContain(strings.mergeSummary(2, 5));
    expect(screen.queryByText('Ułóż strony w kolejności i zapisz PDF.')).toBeNull();
  });

  it('⋯ → Przesuń niżej moves the whole file; the document follows', async () => {
    const store = await merging();
    fireEvent.click(within(menuFor('Umowa.pdf')).getByRole('menuitem', { name: strings.mergeDown }));
    expect(cards()).toEqual(['Aneks.pdf', 'Umowa.pdf']);
    expect(ids(store)).toEqual(['a1', 'a2', 'u1', 'u2', 'u3']);
  });

  it('⋯ → Usuń z listy leaves one file: the button waits for a second one and says so', async () => {
    const store = await merging();
    fireEvent.click(within(menuFor('Aneks.pdf')).getByRole('menuitem', { name: strings.mergeRemove }));
    expect(cards()).toEqual(['Umowa.pdf']);
    expect(ids(store)).toEqual(['u1', 'u2', 'u3']);
    expect((screen.getByRole('button', { name: strings.mergeGo }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(strings.mergeNeedTwo)).toBeTruthy();
  });

  it('⋯ → Obróć turns every page of that file', async () => {
    const store = await merging();
    fireEvent.click(within(menuFor('Aneks.pdf')).getByRole('menuitem', { name: strings.mergeRotate }));
    expect(store.getState().doc.pages.map((p) => p.rotation)).toEqual([0, 0, 0, 90, 90]);
  });

  it('Połącz w jeden PDF opens the save sheet; its Anuluj comes back here', async () => {
    await merging();
    fireEvent.click(screen.getByRole('button', { name: strings.mergeGo }));
    const sheet = screen.getByRole('dialog', { name: strings.saveOptions });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.cancel }));
    expect(screenEl()).toBeTruthy();
  });

  it('✕ leaves Połącz and shows the document in the editor', async () => {
    const store = await merging();
    fireEvent.click(within(screenEl()).getByRole('button', { name: strings.close }));
    expect(store.getState().tool).toBeNull();
    expect(screen.queryByRole('region', { name: strings.mergeTitle })).toBeNull();
    expect(screen.getByRole('button', { name: strings.save })).toBeTruthy();
  });
});

describe('fileGroups', () => {
  it('groups pages next to each other from the same file; a file split apart is two groups', () => {
    const groups = fileGroups([on('fu', 'u1'), on('fa', 'a1'), on('fu', 'u2'), on('fu', 'u3')]);
    expect(groups.map((g) => [g.fileId, g.pages.map((p) => p.id)])).toEqual([
      ['fu', ['u1']],
      ['fa', ['a1']],
      ['fu', ['u2', 'u3']],
    ]);
  });
});
