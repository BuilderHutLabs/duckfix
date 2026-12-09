import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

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
import type { StoredSession } from '../../src/storage/session';
import type { Folder } from '../../src/storage/library';
import { docMeta, fakeDeps, memoryLibrary, page, source } from './fixtures';

const s1: StoredSession = { doc: { pages: [page('a')] }, sources: [source] };
const t0 = new Date().setHours(12, 0, 0, 0);

function setup(folders: Folder[] = [], inFolder: Record<string, string> = {}) {
  const { library, docs, folderList } = memoryLibrary(
    [
      { meta: docMeta('u', 'Umowa najmu', t0, { folder: inFolder.u }), s: s1 },
      { meta: docMeta('f', 'Faktura VAT', t0 - 1000, { folder: inFolder.f }), s: s1 },
      { meta: docMeta('p', 'Paragon Żabka', t0 - 2000, { folder: inFolder.p }), s: s1 },
    ],
    folders,
  );
  const store = createAppStore(fakeDeps({ library }));
  render(<App store={store} />);
  return { store, docs, library, folderList };
}
const openList = async () => {
  fireEvent.click(await screen.findByRole('button', { name: strings.docsShort(3) }));
  return screen.getByRole('dialog', { name: strings.docsTitle });
};
const docNames = (list: HTMLElement) => [...list.querySelectorAll('.doc-row:not(.folder-row) .doc-text strong')].map((e) => e.textContent);
const folderNames = (list: HTMLElement) => [...list.querySelectorAll('.folder-row .doc-text strong')].map((e) => e.textContent);

describe('Foldery w Moich dokumentach', () => {
  it('no folders yet: only "Nowy folder", which makes one with the name typed', async () => {
    const { folderList } = setup();
    const list = await openList();
    expect(folderNames(list)).toEqual([]);
    vi.spyOn(window, 'prompt').mockReturnValue('  Mieszkanie ');
    fireEvent.click(within(list).getByRole('button', { name: strings.folderNew }));
    await waitFor(() => expect(folderNames(list)).toEqual(['Mieszkanie']));
    expect(list.textContent).toContain(strings.folderCount(0));
    expect(folderList().map((f) => f.name)).toEqual(['Mieszkanie']);
  });

  it('"Nowy folder" is there from the first document (not only from three)', async () => {
    const { library, folderList } = memoryLibrary([{ meta: docMeta('u', 'Umowa najmu', t0), s: s1 }]);
    render(<App store={createAppStore(fakeDeps({ library }))} />);
    fireEvent.click(await screen.findByRole('button', { name: strings.docsShort(1) }));
    const list = screen.getByRole('dialog', { name: strings.docsTitle });
    vi.spyOn(window, 'prompt').mockReturnValue('Mieszkanie');
    fireEvent.click(within(list).getByRole('button', { name: strings.folderNew }));
    await waitFor(() => expect(folderList().map((f) => f.name)).toEqual(['Mieszkanie']));
  });

  it('"Przenieś do folderu" from ⋯ puts the document in the folder: it leaves the main list', async () => {
    const { docs } = setup([{ id: 'm', name: 'Mieszkanie' }]);
    const list = await openList();
    fireEvent.click(screen.getByRole('button', { name: strings.docMore('Faktura VAT') }));
    fireEvent.click(within(screen.getByRole('menu', { name: 'Faktura VAT' })).getByRole('menuitem', { name: strings.docMove }));
    fireEvent.click(within(screen.getByRole('menu', { name: strings.docMove })).getByRole('menuitemradio', { name: /Mieszkanie/ }));
    await waitFor(() => expect(docNames(list)).toEqual(['Umowa najmu', 'Paragon Żabka']));
    expect(list.textContent).toContain(strings.folderCount(1));
    expect(docs.get('f')?.meta.folder).toBe('m');
  });

  it('a tap on a folder shows only its documents under its name; "Moje dokumenty" goes back', async () => {
    setup([{ id: 'm', name: 'Mieszkanie' }], { u: 'm', f: 'm' });
    const list = await openList();
    expect(docNames(list)).toEqual(['Paragon Żabka']);
    fireEvent.click(within(list).getByRole('button', { name: /Mieszkanie/ }));
    expect(within(list).getByRole('heading', { name: 'Mieszkanie' })).toBeTruthy();
    expect(docNames(list)).toEqual(['Umowa najmu', 'Faktura VAT']);
    expect(folderNames(list)).toEqual([]);
    fireEvent.click(within(list).getByRole('button', { name: strings.docsTitle }));
    expect(within(list).getByRole('heading', { name: strings.docsTitle })).toBeTruthy();
    expect(docNames(list)).toEqual(['Paragon Żabka']);
  });

  it('the search on the main list finds documents inside folders too', async () => {
    setup([{ id: 'm', name: 'Mieszkanie' }], { u: 'm' });
    const list = await openList();
    fireEvent.change(within(list).getByRole('searchbox', { name: strings.docsSearch }), { target: { value: 'umowa' } });
    expect(docNames(list)).toEqual(['Umowa najmu']);
    expect(folderNames(list)).toEqual([]);
  });

  it('a removed folder gives its documents back to the main list; renaming changes its name', async () => {
    const { docs, folderList } = setup([{ id: 'm', name: 'Mieszkanie' }], { u: 'm' });
    const list = await openList();
    fireEvent.click(within(list).getByRole('button', { name: /Mieszkanie/ }));
    fireEvent.click(within(list).getByRole('button', { name: strings.folderMore('Mieszkanie') }));
    vi.spyOn(window, 'prompt').mockReturnValue('Dom');
    fireEvent.click(within(screen.getByRole('menu', { name: 'Mieszkanie' })).getByRole('menuitem', { name: strings.folderRename }));
    await waitFor(() => expect(within(list).getByRole('heading', { name: 'Dom' })).toBeTruthy());
    expect(folderList()).toEqual([{ id: 'm', name: 'Dom' }]);
    fireEvent.click(within(list).getByRole('button', { name: strings.folderMore('Dom') }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(within(screen.getByRole('menu', { name: 'Dom' })).getByRole('menuitem', { name: strings.folderRemove }));
    await waitFor(() => expect(within(list).getByRole('heading', { name: strings.docsTitle })).toBeTruthy());
    expect(docNames(list)).toEqual(['Umowa najmu', 'Faktura VAT', 'Paragon Żabka']);
    expect(folderList()).toEqual([]);
    expect(docs.get('u')?.meta.folder).toBeUndefined();
  });

  it('more than 3 folders: the first 3 and "Pokaż wszystkie foldery (n)"', async () => {
    setup(['A', 'B', 'C', 'D', 'E'].map((n) => ({ id: n, name: n })));
    const list = await openList();
    expect(folderNames(list)).toEqual(['A', 'B', 'C']);
    fireEvent.click(within(list).getByRole('button', { name: strings.foldersShowAll(5) }));
    expect(folderNames(list)).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('the tip about folders: once there are a few documents and no folder yet', async () => {
    setup();
    await openList();
    expect(await screen.findByText(strings.tipFolders)).toBeTruthy();
  });
});
