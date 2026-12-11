import { addMark } from '../../src/model/document';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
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
import { HOME_TOOLS } from '../../src/ui/Home';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docWithFlags, fakeDeps, page, source } from './fixtures';

async function openFor(tool: 'number' | 'text') {
  const importFiles = vi.fn(async () => ({ sources: [source], pages: [page('p1'), page('p2')] }));
  const store = createAppStore(fakeDeps({ importFiles: importFiles as never, pageText: vi.fn(async () => 'Tekst') }));
  render(<App store={store} />);
  await act(() => store.open([new File(['x'], 'skan.pdf')], tool));
  return store;
}

describe('Numeruj strony and PDF na tekst on the start screen', () => {
  it('both tiles come right after Podziel', () => {
    const at = HOME_TOOLS.indexOf('split');
    expect(HOME_TOOLS.slice(at, at + 3)).toEqual(['split', 'number', 'text']);
    render(<App store={createAppStore(fakeDeps())} />);
    const row = document.querySelector('.tool-row') as HTMLElement;
    expect(within(row).getByRole('button', { name: strings.toolNumber })).toBeTruthy();
    expect(within(row).getByRole('button', { name: strings.toolText })).toBeTruthy();
  });

  it('Numeruj strony: the file opens with "Numeracja i stopka" ready', async () => {
    const store = await openFor('number');
    const sheet = screen.getByRole('dialog', { name: strings.footerTitle });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerAdd(2) }));
    expect(store.getState().doc.footer).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: strings.footerTitle })).toBeNull();
  });

  it('PDF na tekst: the file opens and its text is read at once', async () => {
    await openFor('text');
    const sheet = screen.getByRole('dialog', { name: strings.docTextTitle });
    expect(((await within(sheet).findByRole('textbox')) as HTMLTextAreaElement).value).toContain('Tekst');
  });
});

describe('Zamaż dane and Podpisz', () => {
  it('Zamaż dane: what is found on the pages is listed by kind; "Zamaż" blacks it out in one undo step', async () => {
    const pageLines = vi.fn(async () => [
      {
        words: [
          { text: 'PESEL', bbox: { x0: 0.1, y0: 0.2, x1: 0.18, y1: 0.22 } },
          { text: '44051401458', bbox: { x0: 0.2, y0: 0.2, x1: 0.4, y1: 0.22 } },
        ],
      },
    ]);
    const store = createAppStore(fakeDeps({ pageLines: pageLines as never }));
    render(<App store={store} />);
    act(() => store.load(docWithFlags(2), [source]));
    act(() => store.runTool('redact'));
    const sheet = await screen.findByRole('dialog', { name: strings.redactTitle });
    expect(await within(sheet).findByText(strings.redactKinds.pesel)).toBeTruthy();
    expect(within(sheet).getByText(strings.redactPages('1, 2'))).toBeTruthy();
    // the result: the pages with something found, its places framed, one line saying how much
    expect(within(sheet).getByText(strings.redactFound(2, 2))).toBeTruthy();
    expect(sheet.querySelectorAll('.redact-thumbs .save-thumb')).toHaveLength(2);
    expect(sheet.querySelectorAll('.redact-thumbs .redact-box')).toHaveLength(2);
    fireEvent.click(within(sheet).getByRole('button', { name: strings.redactGo(2) }));
    const covers = () => store.getState().doc.pages.flatMap((p) => (p.marks ?? []).filter((m) => m.kind === 'cover'));
    expect(covers()).toHaveLength(2);
    expect(covers().every((m) => m.kind === 'cover' && m.color === 'black')).toBe(true);
    // the sheet stays and shows it done, the frames now black; Gotowe closes it
    expect(within(sheet).getByText(strings.redactDone(2))).toBeTruthy();
    expect(sheet.querySelectorAll('.redact-box.black')).toHaveLength(2);
    fireEvent.click(within(sheet).getByRole('button', { name: strings.savedDone }));
    expect(screen.queryByRole('dialog', { name: strings.redactTitle })).toBeNull();
    expect(covers()).toHaveLength(2);
  });

  it('Zamaż dane: "Cofnij" after blacking out takes the black fields back and shows the list again', async () => {
    const pageLines = vi.fn(async () => [{ words: [{ text: '44051401458', bbox: { x0: 0.2, y0: 0.2, x1: 0.4, y1: 0.22 } }] }]);
    const store = createAppStore(fakeDeps({ pageLines: pageLines as never }));
    render(<App store={store} />);
    act(() => store.load(docWithFlags(1), [source]));
    act(() => store.runTool('redact'));
    const sheet = await screen.findByRole('dialog', { name: strings.redactTitle });
    fireEvent.click(await within(sheet).findByRole('button', { name: strings.redactGo(1) }));
    expect(store.getState().doc.pages[0].marks).toHaveLength(1);
    fireEvent.click(within(sheet).getByRole('button', { name: strings.undo }));
    expect(store.getState().doc.pages[0].marks ?? []).toHaveLength(0);
    expect(within(sheet).getByRole('button', { name: strings.redactGo(1) })).toBeTruthy();
  });

  it('Zamaż dane: while it looks, the page being read is shown and what is found so far is listed at once', async () => {
    let second: (v: unknown) => void = () => {};
    const pageLines = vi
      .fn()
      .mockResolvedValueOnce([{ words: [{ text: '44051401458', bbox: { x0: 0.2, y0: 0.2, x1: 0.4, y1: 0.22 } }] }])
      .mockReturnValueOnce(new Promise((r) => (second = r)));
    const store = createAppStore(fakeDeps({ pageLines: pageLines as never }));
    render(<App store={store} />);
    act(() => store.load(docWithFlags(2), [source]));
    act(() => store.runTool('redact'));
    const sheet = await screen.findByRole('dialog', { name: strings.redactTitle });
    expect(await within(sheet).findByText(strings.redactLooking(2, 2))).toBeTruthy();
    expect(sheet.querySelector('.redact-scan .save-thumb')).toBeTruthy();
    expect(within(sheet).getByText(strings.redactKinds.pesel)).toBeTruthy(); // found on page 1, listed before page 2 is read
    expect(within(sheet).queryByRole('button', { name: /Zamaż zaznaczone/ })).toBeNull();
    await act(async () => second([]));
    expect(await within(sheet).findByRole('button', { name: strings.redactGo(1) })).toBeTruthy();
  });

  it('Podpisz: the last page opens in Edytuj with the signature to draw; closing it brings the save sheet', async () => {
    const store = createAppStore(fakeDeps());
    render(<App store={store} />);
    act(() => store.load(docWithFlags(3), [source]));
    act(() => store.runTool('sign'));
    expect(store.getState().previewId).toBe('p3');
    expect(await screen.findByRole('dialog', { name: strings.signatureTitle })).toBeTruthy();
    act(() => store.closePreview());
    expect(store.getState().saveSheetOpen).toBe(true);
  });

  it('Podpisz skips blank sheets at the end: the last page with something on it', () => {
    const store = createAppStore(fakeDeps());
    render(<App store={store} />);
    act(() => store.load(docWithFlags(4, { 2: ['blank'], 3: ['blank'] }), [source]));
    act(() => store.runTool('sign'));
    expect(store.getState().previewId).toBe('p2');
  });
});

describe('Zamaż dane: a possible PESEL', () => {
  it('11 digits that fail the PESEL check are listed on their own row, chosen, and can be left out with one tap', async () => {
    const pageLines = vi.fn(async () => [
      {
        words: [
          { text: '44051401458', bbox: { x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.22 } },
          { text: '98031400000', bbox: { x0: 0.5, y0: 0.2, x1: 0.7, y1: 0.22 } },
        ],
      },
    ]);
    const store = createAppStore(fakeDeps({ pageLines: pageLines as never }));
    render(<App store={store} />);
    act(() => store.load(docWithFlags(1), [source]));
    act(() => store.runTool('redact'));
    const sheet = await screen.findByRole('dialog', { name: strings.redactTitle });
    const maybe = (await within(sheet).findByText(strings.redactKinds.maybePesel)).closest('label')!;
    expect((maybe.querySelector('input') as HTMLInputElement).checked).toBe(true);
    expect(within(sheet).getByRole('button', { name: strings.redactGo(2) })).toBeTruthy();
    fireEvent.click(maybe.querySelector('input')!);
    fireEvent.click(within(sheet).getByRole('button', { name: strings.redactGo(1) }));
    expect(store.getState().doc.pages[0].marks).toHaveLength(1);
  });
});

describe('Zamaż dane: how the scanner works', () => {
  it('"Co znajduje skaner?" tells what it finds, what it does not, and that the black is for good', async () => {
    const store = createAppStore(fakeDeps({ pageLines: vi.fn(async () => []) as never }));
    render(<App store={store} />);
    act(() => store.load(docWithFlags(1), [source]));
    act(() => store.runTool('redact'));
    const sheet = await screen.findByRole('dialog', { name: strings.redactTitle });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.redactHelpAsk }));
    const help = screen.getByRole('dialog', { name: strings.redactHelpTitle });
    for (const k of strings.redactHelpList) expect(help.textContent).toContain(k);
    expect(help.textContent).toContain(strings.redactHelpMisses);
    expect(help.textContent).toContain(strings.redactHelpMaybe);
    expect(help.textContent).toContain(strings.redactHelpForGood);
    fireEvent.click(within(help).getByRole('button', { name: strings.close }));
    expect(screen.queryByRole('dialog', { name: strings.redactHelpTitle })).toBeNull();
    expect(screen.getByRole('dialog', { name: strings.redactTitle })).toBeTruthy();
  });
});

describe('Zamaż dane: text written on the page', () => {
  it('a PESEL typed with Edytuj → Tekst is found and blacked out too', async () => {
    const pageLines = vi.fn(async () => []);
    const store = createAppStore(fakeDeps({ pageLines: pageLines as never }));
    render(<App store={store} />);
    const doc = addMark(docWithFlags(1), 'p1', {
      id: 't1',
      kind: 'text',
      text: 'PESEL 44051401458',
      color: 'black',
      size: 2,
      x: 0.1,
      y: 0.3,
      w: 0.5,
      h: 0.04,
    });
    act(() => store.load(doc, [source]));
    act(() => store.runTool('redact'));
    const sheet = await screen.findByRole('dialog', { name: strings.redactTitle });
    expect(await within(sheet).findByText(strings.redactKinds.pesel)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: strings.redactGo(1) }));
    const cover = store.getState().doc.pages[0].marks!.find((m) => m.kind === 'cover')!;
    expect(cover).toBeTruthy();
    expect(cover.kind === 'cover' && cover.y >= 0.26 && cover.y + cover.h <= 0.38).toBe(true);
  });
});

describe('Zamaż dane on a PDF with text', () => {
  it('reads the PDF’s own words (no text recognition needed)', async () => {
    const pageLines = vi.fn(async () => []);
    const pdfWords = vi.fn(async () => [
      {
        words: [
          { text: 'Telefon:', bbox: { x0: 0.1, y0: 0.3, x1: 0.2, y1: 0.32 } },
          { text: '601 234 567', bbox: { x0: 0.22, y0: 0.3, x1: 0.4, y1: 0.32 } },
        ],
      },
    ]);
    const store = createAppStore(fakeDeps({ pageLines: pageLines as never, pdfWords: pdfWords as never }));
    render(<App store={store} />);
    act(() => store.load(docWithFlags(1), [source]));
    act(() => store.runTool('redact'));
    const sheet = await screen.findByRole('dialog', { name: strings.redactTitle });
    expect(await within(sheet).findByText(strings.redactKinds.phone)).toBeTruthy();
    expect(pageLines).not.toHaveBeenCalled();
  });
});
