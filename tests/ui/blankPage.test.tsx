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
import type { SourceFile } from '../../src/import/importFiles';
import { docWithFlags, fakeDeps, page, source } from './fixtures';

const blankSource: SourceFile = { id: 'fb', name: 'Pusta strona.pdf', type: 'pdf', blob: new Blob(['b']) };

function setup() {
  const importFiles = vi.fn(async () => ({
    sources: [blankSource],
    pages: [
      page('b1', {
        source: { kind: 'pdf', fileId: 'fb', pageIndex: 0, baseRotation: 0, hasTextLayer: false },
        analyzed: false,
        flags: ['blank'],
      }),
    ],
  }));
  const store = createAppStore(fakeDeps({ importFiles: importFiles as never }));
  store.load(docWithFlags(2), [source]);
  render(<App store={store} />);
  return { store, importFiles };
}
const ids = (store: ReturnType<typeof createAppStore>) => store.getState().doc.pages.map((p) => p.id);

describe('Pusta strona', () => {
  it('"+" before a page offers files or a blank A4 page; the blank page goes right there', async () => {
    const { store, importFiles } = setup();
    fireEvent.click(screen.getAllByRole('button', { name: strings.insertHere })[1]);
    const sheet = screen.getByRole('dialog', { name: strings.insertBefore(2) });
    fireEvent.click(within(sheet).getByRole('button', { name: new RegExp(strings.blankPage) }));
    await waitFor(() => expect(ids(store)).toEqual(['p1', 'b1', 'p2']));
    const file = (importFiles.mock.calls[0] as unknown as [File[]])[0][0];
    expect(file.name).toBe(`${strings.blankPage}.pdf`);
    // meant to be empty: not offered to "Usuń puste", not analysed
    expect(store.getState().doc.pages[1]).toMatchObject({ analyzed: true, flags: [] });
    expect(screen.queryByRole('dialog', { name: strings.insertBefore(2) })).toBeNull();
  });

  it('one undo step takes it away again', async () => {
    const { store } = setup();
    await act(() => store.insertBlank(0));
    expect(ids(store)).toEqual(['b1', 'p1', 'p2']);
    act(() => store.undo());
    expect(ids(store)).toEqual(['p1', 'p2']);
  });

  it('the tile at the end has "Pusta strona" next to the files and the camera', async () => {
    const { store } = setup();
    fireEvent.click(screen.getByRole('button', { name: strings.blankPage }));
    await waitFor(() => expect(ids(store)).toEqual(['p1', 'p2', 'b1']));
  });

  it('"Pliki" in the sheet opens the file picker for that place', () => {
    setup();
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getAllByRole('button', { name: strings.insertHere })[0]);
    fireEvent.click(
      within(screen.getByRole('dialog', { name: strings.insertBefore(1) })).getByRole('button', { name: new RegExp(strings.insertFiles) }),
    );
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });
});
