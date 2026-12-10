import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import type { Mark } from '../../src/model/document';
import { markTip } from '../../src/ui/Tips';
import { docWithFlags, fakeDeps, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));
vi.mock('../../src/edit/imageInsert', () => ({
  loadInsertImage: vi.fn(async () => ({ src: 'data:image/png;base64,AA', aspect: 2 })),
}));

/** jsdom has no layout: every element is 500×700 at the origin, so the page box is the whole stage. */
function fakeLayout() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 500,
    height: 700,
    right: 500,
    bottom: 700,
    x: 0,
    y: 0,
    toJSON() {},
  } as DOMRect);
}

const lines = [
  {
    words: [
      { text: 'Jan', bbox: { x0: 0.25, y0: 0.24, x1: 0.29, y1: 0.255 } },
      { text: 'Kowalski', bbox: { x0: 0.3, y0: 0.24, x1: 0.4, y1: 0.255 } },
    ],
  },
];

function openPreview(found = lines) {
  fakeLayout();
  markTip('preview');
  markTip('sign');
  const pageLines = vi.fn(async () => found);
  const store = createAppStore(fakeDeps({ pageLines: pageLines as never }));
  store.load(docWithFlags(1), [source]);
  render(<App store={store} />);
  act(() => store.openPreview('p1'));
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
  return { store, pageLines };
}
const marks = (store: ReturnType<typeof createAppStore>) => store.getState().doc.pages[0].marks ?? [];
async function fixTool() {
  fireEvent.click(screen.getByRole('button', { name: strings.edit }));
  fireEvent.click(screen.getByRole('button', { name: strings.toolWrite }));
  fireEvent.click(screen.getByRole('button', { name: strings.fixText }));
}
const sheet = () => screen.getByRole('dialog', { name: strings.fixText });
const field = () => within(sheet()).getByRole('textbox', { name: strings.fixText }) as HTMLInputElement;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('Popraw tekst: tap a word found on the page', () => {
  it('the words are looked for, then each can be tapped; the old word is in the field', async () => {
    const { pageLines } = openPreview();
    await fixTool();
    expect(screen.getByText(strings.fixFinding)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Kowalski' }));
    expect(pageLines).toHaveBeenCalledTimes(1);
    expect(field().value).toBe('Kowalski');
  });

  it('Zamień: a cover in the colour of the paper and the new text in the colour of the ink, one undo step with Cofnij', async () => {
    const { store } = openPreview();
    await fixTool();
    fireEvent.click(await screen.findByRole('button', { name: 'Kowalski' }));
    fireEvent.change(field(), { target: { value: 'Nowak' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: strings.fixReplace }));
    const [cover, text] = marks(store) as [Extract<Mark, { kind: 'cover' }>, Extract<Mark, { kind: 'text' }>];
    expect(cover).toMatchObject({ kind: 'cover', fill: '#ffffff' });
    expect(cover.x).toBeLessThan(0.3);
    expect(cover.x + cover.w).toBeGreaterThan(0.4);
    expect(text).toMatchObject({ kind: 'text', text: 'Nowak', ink: '#111111', x: 0.3 });
    expect(screen.queryByRole('button', { name: 'Kowalski' })).toBeNull(); // replaced: not offered again
    expect(screen.getByRole('button', { name: 'Jan' })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('status', { name: strings.fixDone })).getByRole('button', { name: strings.undo }));
    expect(marks(store)).toHaveLength(0);
  });

  it('Cała linia: the whole line in the field, covered as one', async () => {
    const { store } = openPreview();
    await fixTool();
    fireEvent.click(await screen.findByRole('button', { name: 'Kowalski' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: strings.fixLine }));
    expect(field().value).toBe('Jan Kowalski');
    fireEvent.change(field(), { target: { value: 'Anna Nowak' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: strings.fixReplace }));
    const [cover, text] = marks(store) as [Extract<Mark, { kind: 'cover' }>, Extract<Mark, { kind: 'text' }>];
    expect(cover.x).toBeLessThan(0.25);
    expect(text).toMatchObject({ text: 'Anna Nowak', x: 0.25 });
  });

  it('a typeface can be chosen', async () => {
    const { store } = openPreview();
    await fixTool();
    fireEvent.click(await screen.findByRole('button', { name: 'Jan' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: strings.fontSerif }));
    fireEvent.click(within(sheet()).getByRole('button', { name: strings.fixReplace }));
    expect(marks(store)[1]).toMatchObject({ kind: 'text', text: 'Jan', font: 'serif' });
  });

  it('no text found on the page: it says so and offers the drag by hand', async () => {
    openPreview([]);
    await fixTool();
    expect(await screen.findByText(strings.fixNone)).toBeTruthy();
    expect(screen.getByRole('button', { name: strings.fixManual })).toBeTruthy();
  });
});

describe('Popraw tekst: where the words come from', () => {
  it('a PDF with its own text: the words are taken from the file, the picture is not read', async () => {
    const pageLines = vi.fn(async () => []);
    const pdfWords = vi.fn(async () => lines);
    const store = createAppStore(fakeDeps({ pageLines: pageLines as never, pdfWords: pdfWords as never }));
    store.load(docWithFlags(1), [source]);
    const found = await store.pageWords('p1');
    expect(found[0].text).toBe('Jan Kowalski');
    expect(pageLines).not.toHaveBeenCalled();
  });

  it('no text in the file: the picture is read', async () => {
    const pageLines = vi.fn(async () => lines);
    const store = createAppStore(fakeDeps({ pageLines: pageLines as never, pdfWords: vi.fn(async () => null) as never }));
    store.load(docWithFlags(1), [source]);
    expect((await store.pageWords('p1'))[0].words).toHaveLength(2);
    expect(pageLines).toHaveBeenCalledTimes(1);
  });
});

describe('Popraw tekst on a document of many pages', () => {
  it('first the page is chosen: a tap on it opens it straight in Edytuj with Popraw tekst', async () => {
    fakeLayout();
    markTip('preview');
    markTip('sign');
    const importFiles = vi.fn(async () => ({ sources: [source], pages: docWithFlags(3).pages }));
    const store = createAppStore(fakeDeps({ importFiles: importFiles as never, pageLines: vi.fn(async () => lines) as never }));
    render(<App store={store} />);
    await act(() => store.open([new File(['x'], 'wniosek.pdf')], 'fixtext'));
    expect(store.getState().previewId).toBeNull();
    expect(screen.getByText(strings.fixPickHint)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${strings.page(3)}`) }));
    expect(store.getState().previewId).toBe('p3');
    expect(await screen.findByRole('button', { name: 'Kowalski' })).toBeTruthy();
    expect(screen.queryByText(strings.fixPickHint)).toBeNull();
  });

  it('Anuluj leaves the choosing; a tap then only shows the page', async () => {
    const importFiles = vi.fn(async () => ({ sources: [source], pages: docWithFlags(2).pages }));
    const store = createAppStore(fakeDeps({ importFiles: importFiles as never }));
    render(<App store={store} />);
    await act(() => store.open([new File(['x'], 'a.pdf')], 'fixtext'));
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    expect(screen.queryByText(strings.fixPickHint)).toBeNull();
    expect(store.getState().previewTool).toBeNull();
  });
});

describe('Popraw tekst on the start screen', () => {
  it('the file opens straight in Edytuj with Popraw tekst on', async () => {
    fakeLayout();
    markTip('preview');
    markTip('sign');
    const importFiles = vi.fn(async () => ({ sources: [source], pages: docWithFlags(1).pages }));
    const store = createAppStore(fakeDeps({ importFiles: importFiles as never, pageLines: vi.fn(async () => lines) as never }));
    render(<App store={store} />);
    await act(() => store.open([new File(['x'], 'wniosek.pdf')], 'fixtext'));
    expect(store.getState().previewId).toBe('p1');
    expect(await screen.findByRole('button', { name: 'Kowalski' })).toBeTruthy();
    expect(screen.getByRole('button', { name: strings.editDone })).toBeTruthy();
  });
});

describe('Zakreślacz "Na tekście"', () => {
  const openHighlighter = async () => {
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolsMore }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolHighlight }));
    await act(async () => {}); // the words of the page are looked for
  };
  const layer = () => document.querySelector('.mark-layer') as HTMLElement;
  const drag = (x0: number, y0: number, x1: number, y1: number) => {
    fireEvent.pointerDown(layer(), { clientX: x0, clientY: y0, pointerId: 1 });
    fireEvent.pointerMove(layer(), { clientX: x1, clientY: y1, pointerId: 1 });
    fireEvent.pointerUp(layer(), { clientX: x1, clientY: y1, pointerId: 1 });
  };

  it('a finger over two words makes one band over both, as tall as the letters (one undo step)', async () => {
    const { store } = openPreview();
    await openHighlighter();
    // "Jan" at x 0.25–0.29, "Kowalski" at 0.3–0.4, y 0.24–0.255 of a 500×700 page
    drag(0.26 * 500, 0.247 * 700, 0.38 * 500, 0.247 * 700);
    const m = marks(store);
    expect(m).toHaveLength(1);
    const band = m[0] as Extract<Mark, { kind: 'highlight' }>;
    expect(band.kind).toBe('highlight');
    expect(band.points[0]).toBeLessThanOrEqual(0.25);
    expect(band.points[2]).toBeGreaterThanOrEqual(0.4);
    expect(band.thick).toBeGreaterThan(0);
  });

  it('"Podkreśl" draws a line under the words', async () => {
    const { store } = openPreview();
    await openHighlighter();
    fireEvent.click(screen.getByRole('button', { name: strings.toolUnderline }));
    drag(0.26 * 500, 0.247 * 700, 0.38 * 500, 0.247 * 700);
    const line = marks(store)[0] as Extract<Mark, { kind: 'pen' }>;
    expect(line.kind).toBe('pen');
    expect(line.points[1]).toBeGreaterThanOrEqual(0.255);
  });

  it('no text on the page: it says so and points to "Ręcznie"', async () => {
    openPreview([]);
    await openHighlighter();
    expect(screen.getByText(strings.textMarkNone)).toBeTruthy();
  });
});

describe('Szybko wstaw', () => {
  const editPage = () => {
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
  };

  it('pulling the open card down with a finger never moves the tool row under it', () => {
    openPreview();
    editPage();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(strings.quickTitle) }));
    const tile = within(screen.getByRole('group', { name: strings.quickTitle })).getByRole('button', { name: `${strings.quickMark}: ✓` });
    const tools = document.querySelector('.edit-tools') as HTMLElement;
    fireEvent.touchStart(tile, { touches: [{ clientX: 100, clientY: 500 }] });
    fireEvent.touchMove(tile, { touches: [{ clientX: 100, clientY: 650 }] });
    expect(tools.style.transform).toBe('');
    fireEvent.touchEnd(tile, { touches: [] });
    expect(tools.className).not.toMatch(/folded/);
  });

  it('the card folds when pulled down anywhere on it (it follows the finger), and stays when let go early', () => {
    vi.useFakeTimers();
    try {
      openPreview();
      editPage();
      fireEvent.click(screen.getByRole('button', { name: new RegExp(strings.quickTitle) }));
      const card = screen.getByRole('group', { name: strings.quickTitle });
      const tile = within(card).getByRole('button', { name: `${strings.quickMark}: ✓` });
      // a short pull: it comes back
      fireEvent.pointerDown(tile, { clientY: 500, pointerId: 1 });
      fireEvent.pointerMove(window, { clientY: 520, pointerId: 1 });
      expect(card.style.transform).toBe('translateY(20px)');
      act(() => void fireEvent.pointerUp(window, { clientY: 520, pointerId: 1 }));
      act(() => void vi.advanceTimersByTime(400));
      expect(screen.getByRole('group', { name: strings.quickTitle })).toBe(card);
      expect(card.style.transform).toBe('');
      // pulled far (from a tile, not only the grabber): it goes, and nothing is put on the page
      vi.advanceTimersByTime(1000); // a slow pull, not a flick
      fireEvent.pointerDown(tile, { clientY: 500, pointerId: 2 });
      fireEvent.pointerMove(window, { clientY: 600, pointerId: 2 });
      act(() => void fireEvent.pointerUp(window, { clientY: 600, pointerId: 2 }));
      fireEvent.click(tile);
      act(() => void vi.advanceTimersByTime(400));
      expect(screen.queryByRole('group', { name: strings.quickTitle })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('folded to a pill over the tool row; a tap opens the card; a tile puts it on the page and folds the card', () => {
    const { store } = openPreview();
    editPage();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(strings.quickTitle) }));
    const card = screen.getByRole('group', { name: strings.quickTitle });
    fireEvent.click(within(card).getByRole('button', { name: `${strings.quickMark}: ✓` }));
    expect(marks(store).map((m) => m.kind)).toEqual(['check']);
    expect(screen.queryByRole('group', { name: strings.quickTitle })).toBeNull();
    // today's date as text
    fireEvent.click(screen.getByRole('button', { name: new RegExp(strings.quickTitle) }));
    fireEvent.click(
      within(screen.getByRole('group', { name: strings.quickTitle })).getByRole('button', { name: new RegExp(`^${strings.quickToday}:`) }),
    );
    expect(marks(store).some((m) => m.kind === 'text')).toBe(true);
  });

  it('the pill tucks away to the left edge (‹ or a push left) as a small tab, remembered; the tab brings it back', () => {
    openPreview();
    editPage();
    fireEvent.click(screen.getByRole('button', { name: strings.quickTuck }));
    expect(document.querySelector('.quick-pill')).toBeNull();
    const tab = screen.getByRole('button', { name: strings.quickShow });
    expect(JSON.parse(localStorage.getItem('duckfix-quick')!).tucked).toBe(true);
    fireEvent.click(tab);
    expect(screen.queryByRole('button', { name: strings.quickShow })).toBeNull();
    // a push to the left tucks it too, and the click ending the push does not open the card
    const pill = screen.getByRole('button', { name: new RegExp(strings.quickTitle) });
    fireEvent.pointerDown(pill, { clientX: 200, clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 602, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 140, clientY: 602, pointerId: 1 });
    fireEvent.click(pill);
    expect(screen.getByRole('button', { name: strings.quickShow })).toBeTruthy();
    expect(screen.queryByRole('group', { name: strings.quickTitle })).toBeNull();
  });

  it('"Dostosuj": at most 8 on the card; the rest cannot be turned on until one is off', () => {
    openPreview();
    editPage();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(strings.quickTitle) }));
    fireEvent.click(screen.getByRole('button', { name: strings.quickCustomize }));
    const sheet = screen.getByRole('dialog', { name: strings.quickTitle });
    const sw = () => within(sheet).getAllByRole('checkbox') as HTMLInputElement[];
    // turn on until full
    while (sw().filter((c) => c.checked).length < 8) fireEvent.click(sw().find((c) => !c.checked && !c.disabled)!);
    expect(sw().filter((c) => c.checked)).toHaveLength(8);
    expect(
      sw()
        .filter((c) => !c.checked)
        .every((c) => c.disabled),
    ).toBe(true);
    expect(within(sheet).getByText(strings.quickFull)).toBeTruthy();
  });
});
