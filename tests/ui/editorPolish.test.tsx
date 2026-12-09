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
import { createAppStore, type AppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import type { StoreDeps } from '../../src/ui/store';
import { docWithFlags, fakeDeps, source } from './fixtures';

function setup(n = 3, over: Partial<StoreDeps> = {}, name = 'skan.pdf'): AppStore {
  const store = createAppStore(fakeDeps({ shareFirst: false, ...over }));
  store.load(docWithFlags(n), [{ ...source, name, blob: new Blob(['x'.repeat(2048)]) }]);
  render(<App store={store} />);
  return store;
}
const thumb = (n: number) => screen.getByRole('button', { name: new RegExp(`^Strona ${n}\\b`) });
const selectMode = (store: AppStore) => act(() => store.toggleSelecting());

describe('editor: document line', () => {
  it('shows the name, the pages and the size', () => {
    setup(3);
    const line = document.querySelector('.doc-line') as HTMLElement;
    expect(line).not.toBeNull();
    expect(within(line).getByText('skan')).toBeTruthy();
    expect(line.textContent).toContain(strings.docPages(3));
    expect(line.textContent).toContain('2 kB');
  });

  it('a very long name is cut on screen but kept whole in its title', () => {
    const long = 'Bardzo długa nazwa dokumentu z urzędu skarbowego w sprawie zwrotu podatku za rok 2025';
    setup(2, {}, `${long}.pdf`);
    const name = document.querySelector('.doc-line-name') as HTMLElement;
    expect(name.textContent).toBe(long);
    expect(name.closest('button')?.getAttribute('title')).toBe(long);
  });

  it('is hidden while selecting', () => {
    const store = setup(3);
    selectMode(store);
    expect(document.querySelector('.doc-line')).toBeNull();
  });
});

describe('editor: add tile', () => {
  it('"Dodaj pliki" and "Zrób zdjęcie" share one tile', () => {
    setup(3);
    const pair = document.querySelector('.add-pair') as HTMLElement;
    expect(pair).not.toBeNull();
    expect(within(pair).getByRole('button', { name: strings.addAtEnd })).toBeTruthy();
    expect(within(pair).getByRole('button', { name: strings.takePhoto })).toBeTruthy();
  });
});

describe('editor: share next to save', () => {
  it('builds the PDF with the last settings and waits for one tap to send it', async () => {
    const deps = { canShareFiles: true, share: vi.fn(async () => 'shared' as const) };
    const store = setup(3, deps);
    fireEvent.click(screen.getByRole('button', { name: strings.shareQuick }));
    await waitFor(() => expect(screen.getByRole('button', { name: strings.sendNow })).toBeTruthy());
    expect(store.getState().saveSheetOpen).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: strings.sendNow }));
    await waitFor(() => expect(deps.share).toHaveBeenCalledTimes(1));
  });

  it('is not shown where the phone cannot share files', () => {
    setup(3, { canShareFiles: false });
    expect(screen.queryByRole('button', { name: strings.shareQuick })).toBeNull();
  });
});

describe('editor: selecting', () => {
  it('the top says how many of how many; Wszystkie picks every page, then clears them', () => {
    const store = setup(3);
    selectMode(store);
    fireEvent.click(thumb(2));
    expect(screen.getByText(strings.selectedCount(1))).toBeTruthy();
    expect(screen.getByText(strings.selectOf(3))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.selectAll }));
    expect(store.getState().selection.size).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: strings.selectNone }));
    expect(store.getState().selection.size).toBe(0);
  });

  it('✕ ends selecting', () => {
    const store = setup(3);
    selectMode(store);
    fireEvent.click(screen.getByRole('button', { name: strings.selectExit }));
    expect(store.getState().selecting).toBe(false);
  });

  it('Duplikuj puts a copy right after each picked page; undo takes it back', () => {
    const store = setup(3);
    selectMode(store);
    fireEvent.click(thumb(2));
    fireEvent.click(screen.getByRole('button', { name: strings.duplicate }));
    const pages = store.getState().doc.pages;
    expect(pages).toHaveLength(4);
    expect(pages[1].id).toBe('p2');
    expect(pages[2].id).not.toBe('p2');
    expect(pages[2].source).toEqual(pages[1].source);
    expect(store.getState().selecting).toBe(false);
    act(() => store.undo());
    expect(store.getState().doc.pages).toHaveLength(3);
  });

  it('Osobny PDF opens the save sheet for the picked pages', () => {
    const store = setup(3);
    selectMode(store);
    fireEvent.click(thumb(1));
    fireEvent.click(screen.getByRole('button', { name: strings.selectToPdf }));
    expect(store.getState().saveSheetOpen).toBe(true);
    expect(store.getState().saveSheetIds).toEqual(['p1']);
  });

  it('the tools wait until a page is picked', () => {
    const store = setup(3);
    selectMode(store);
    for (const name of [strings.rotate, strings.pageLook, strings.duplicate, strings.selectToPdf, strings.remove]) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
  });
});
