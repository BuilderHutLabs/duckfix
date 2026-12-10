import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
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
import { fakeDeps, page } from './fixtures';

function setup() {
  // the blank PDF made by the app, opened like any file: as many pages as it has
  const importFiles = vi.fn(async (files: File[]) => {
    // jsdom's Response cannot read a jsdom File: FileReader can
    const bytes = await new Promise<ArrayBuffer>((ok) => {
      const r = new FileReader();
      r.onload = () => ok(r.result as ArrayBuffer);
      r.readAsArrayBuffer(files[0]);
    });
    const pdf = await PDFDocument.load(bytes);
    const src: SourceFile = { id: 'fn', name: files[0].name, type: 'pdf', blob: files[0] };
    return {
      sources: [src],
      pages: pdf
        .getPages()
        .map((_, i) =>
          page(`n${i + 1}`, { source: { kind: 'pdf', fileId: 'fn', pageIndex: i, baseRotation: 0, hasTextLayer: false }, analyzed: false }),
        ),
    };
  });
  const store = createAppStore(fakeDeps({ importFiles: importFiles as never }));
  render(<App store={store} />);
  fireEvent.click(within(document.querySelector('.tool-row') as HTMLElement).getByRole('button', { name: strings.toolCreate }));
  return { store, sheet: screen.getByRole('dialog', { name: strings.newDocTitle }) };
}
const texts = (store: ReturnType<typeof createAppStore>) =>
  store.getState().doc.pages.map((p) => (p.marks ?? []).flatMap((m) => (m.kind === 'text' ? [m.text] : [])));

describe('Nowy dokument', () => {
  it('the tile asks what to start from, without asking for a file', () => {
    const { sheet } = setup();
    expect(within(sheet).getByRole('button', { name: new RegExp(strings.blankPage) })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: new RegExp(strings.newFromText) })).toBeTruthy();
  });

  it('Pusta strona: a new document with one white A4 page, opened to write on', async () => {
    const { store, sheet } = setup();
    fireEvent.click(within(sheet).getByRole('button', { name: new RegExp(strings.blankPage) }));
    await waitFor(() => expect(store.getState().phase).toBe('review'));
    const doc = store.getState().doc;
    expect(doc.pages).toHaveLength(1);
    expect(doc.pages[0]).toMatchObject({ analyzed: true, flags: [] });
    expect(store.getState().previewId).toBe(doc.pages[0].id);
    expect(store.defaultFileName(true)).toBe(strings.newDocName);
    // straight in Edytuj (no tool chosen yet): Gotowe is there, no signature sheet
    expect(await screen.findByRole('button', { name: strings.editDone })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: strings.signatureTitle })).toBeNull();
  });

  it('Z tekstu: title and text become the pages, named after the title', async () => {
    const { store, sheet } = setup();
    fireEvent.click(within(sheet).getByRole('button', { name: new RegExp(strings.newFromText) }));
    const form = screen.getByRole('dialog', { name: strings.textDocTitle });
    const create = within(form).getByRole('button', { name: strings.textDocCreate });
    expect((create as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(form).getByRole('textbox', { name: strings.textDocName }), { target: { value: 'Oświadczenie' } });
    fireEvent.change(within(form).getByRole('textbox', { name: strings.textDocBody }), {
      target: { value: 'Ja, niżej podpisana,\noświadczam…' },
    });
    expect(within(form).getByText(strings.textDocPages(1))).toBeTruthy();
    fireEvent.click(create);
    await waitFor(() => expect(store.getState().phase).toBe('review'));
    expect(texts(store)).toEqual([['Oświadczenie', 'Ja, niżej podpisana,\noświadczam…']]);
    expect(store.defaultFileName(true)).toBe('Oświadczenie');
    expect(store.getState().doc.pages[0].flags).toEqual([]);
  });

  it('a long text makes as many pages as it needs', async () => {
    const { store, sheet } = setup();
    fireEvent.click(within(sheet).getByRole('button', { name: new RegExp(strings.newFromText) }));
    const form = screen.getByRole('dialog', { name: strings.textDocTitle });
    fireEvent.change(within(form).getByRole('textbox', { name: strings.textDocBody }), {
      target: { value: Array(150).fill('Linia').join('\n') },
    });
    await act(async () => fireEvent.click(within(form).getByRole('button', { name: strings.textDocCreate })));
    await waitFor(() => expect(store.getState().doc.pages.length).toBeGreaterThan(1));
  });
});
