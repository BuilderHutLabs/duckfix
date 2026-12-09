import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { addMark, type Mark } from '../../src/model/document';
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

function openPreview(doc = docWithFlags(1), opts: { tips?: boolean } = {}) {
  fakeLayout();
  if (!opts.tips) {
    markTip('preview');
    markTip('sign');
  }
  const store = createAppStore(fakeDeps());
  store.load(doc, [source]);
  render(<App store={store} />);
  act(() => store.openPreview('p1'));
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000); // past the preview's ghost-tap guard
  return store;
}
const page = (store: ReturnType<typeof createAppStore>, i = 0) => store.getState().doc.pages[i];
const marks = (store: ReturnType<typeof createAppStore>, i = 0) => page(store, i).marks ?? [];
const tap = (el: Element, x: number, y: number) => {
  fireEvent.pointerDown(el, { clientX: x, clientY: y, pointerId: 1 });
  fireEvent.pointerUp(el, { clientX: x, clientY: y, pointerId: 1 });
};
const layer = () => document.querySelector('.mark-layer') as HTMLElement;
const bubble = () => screen.getByRole('group', { name: strings.selectedItem });
const text = (over: Partial<Extract<Mark, { kind: 'text' }>> = {}): Mark => ({
  id: 't1',
  kind: 'text',
  text: 'Jan',
  color: 'blue',
  size: 2,
  x: 0.1,
  y: 0.1,
  w: 0.2,
  h: 0.03,
  ...over,
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('Prostuj: straightening by hand', () => {
  it('the slider turns the page a little; Gotowe keeps it as one undo step', () => {
    const store = openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.straighten }));
    const slider = screen.getByRole('slider', { name: strings.straightenAngle });
    fireEvent.change(slider, { target: { value: '2.5' } });
    expect(page(store).skewDeg).toBe(0); // only shown until Gotowe
    expect(document.querySelector('.straighten-grid')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: strings.editDone }));
    expect(page(store).skewDeg).toBe(2.5);
    expect(document.querySelector('.straighten-grid')).toBeNull();
    act(() => store.undo());
    expect(page(store).skewDeg).toBe(0);
  });

  it('Anuluj leaves the page as it was', () => {
    const store = openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.straighten }));
    fireEvent.change(screen.getByRole('slider', { name: strings.straightenAngle }), { target: { value: '-4' } });
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    expect(page(store).skewDeg).toBe(0);
    expect(screen.queryByRole('slider', { name: strings.straightenAngle })).toBeNull();
  });
});

describe('Popraw tekst by hand', () => {
  it('Zaznacz ręcznie, drag over the old words, type the new ones: a cover and the new text in its place, one undo step', () => {
    const store = openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolWrite }));
    fireEvent.click(screen.getByRole('button', { name: strings.fixText }));
    fireEvent.click(screen.getByRole('button', { name: strings.fixManual }));
    fireEvent.pointerDown(layer(), { clientX: 50, clientY: 70, pointerId: 1 });
    fireEvent.pointerMove(layer(), { clientX: 300, clientY: 91, pointerId: 1 });
    fireEvent.pointerUp(layer(), { clientX: 300, clientY: 91, pointerId: 1 });
    const sheet = screen.getByRole('dialog', { name: strings.fixText });
    fireEvent.change(within(sheet).getByRole('textbox', { name: strings.fixText }), { target: { value: 'Anna Nowak' } });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.fixReplace }));
    const [cover, words] = marks(store) as [Extract<Mark, { kind: 'cover' }>, Extract<Mark, { kind: 'text' }>];
    expect(cover).toMatchObject({ kind: 'cover', fill: '#ffffff' });
    expect(cover.x).toBeCloseTo(0.1);
    expect(cover.h).toBeCloseTo(0.03);
    expect(words).toMatchObject({ kind: 'text', text: 'Anna Nowak' });
    expect(words.x).toBeCloseTo(cover.x);
    expect(words.y).toBeCloseTo(cover.y);
    expect(words.h).toBeCloseTo(cover.h);
    act(() => store.undo());
    expect(marks(store)).toHaveLength(0);
  });

  it('closing the text sheet adds nothing', () => {
    const store = openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolWrite }));
    fireEvent.click(screen.getByRole('button', { name: strings.fixText }));
    fireEvent.pointerDown(layer(), { clientX: 50, clientY: 70, pointerId: 1 });
    fireEvent.pointerMove(layer(), { clientX: 300, clientY: 91, pointerId: 1 });
    fireEvent.pointerUp(layer(), { clientX: 300, clientY: 91, pointerId: 1 });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(marks(store)).toHaveLength(0);
  });
});

describe('text options', () => {
  it('a selected text can be bold, on a white background and in handwriting; each is one undo step', () => {
    const store = openPreview(addMark(docWithFlags(1), 'p1', text()));
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    tap(document.querySelector('[data-mark="t1"]')!, 60, 80);
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.textStyle }));
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.textBold }));
    expect(marks(store)[0]).toMatchObject({ bold: true });
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.textBg }));
    expect(marks(store)[0]).toMatchObject({ bg: true });
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.textHand }));
    expect(marks(store)[0]).toMatchObject({ font: 'hand' });
    const shown = document.querySelector('.mark-text') as HTMLElement;
    expect(shown.style.fontWeight).toBe('700');
    expect(shown.classList.contains('hand')).toBe(true);
    expect(shown.classList.contains('bg')).toBe(true);
    act(() => store.undo());
    expect((marks(store)[0] as { font?: string }).font).toBeUndefined();
  });
});

describe('Obrazek', () => {
  it('"Więcej" → Obrazek: a picture from the phone goes on the page as an item to move and resize', async () => {
    const store = openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolsMore }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolImage }));
    const input = document.querySelector('input.insert-image') as HTMLInputElement;
    expect(input.accept).toBe('image/*');
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(['x'], 'logo.png', { type: 'image/png' })] } });
    });
    expect(page(store).stamps).toHaveLength(1);
    expect(page(store).stamps![0].src).toBe('data:image/png;base64,AA');
  });
});

describe('Na wybrane strony', () => {
  it('copies the selected item onto the pages ticked in a sheet, in one undo step', () => {
    const store = openPreview(addMark(docWithFlags(4), 'p1', text()));
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    tap(document.querySelector('[data-mark="t1"]')!, 60, 80);
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.moreOptions }));
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.onSomePages }));
    const sheet = screen.getByRole('dialog', { name: strings.pagesPickTitle });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.page(2) }));
    fireEvent.click(within(sheet).getByRole('button', { name: strings.page(4) }));
    fireEvent.click(within(sheet).getByRole('button', { name: strings.pagesPickGo(2) }));
    expect(store.getState().doc.pages.map((p) => p.marks?.length ?? 0)).toEqual([1, 1, 0, 1]);
    act(() => store.undo());
    expect(store.getState().doc.pages.map((p) => p.marks?.length ?? 0)).toEqual([1, 0, 0, 0]);
  });

  it('works for a signature too', () => {
    const store = openPreview(docWithFlags(3));
    act(() => store.addStamp('p1', { id: 's1', src: 'data:image/png;base64,AA', x: 0.5, y: 0.7, w: 0.3, h: 0.1 }));
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    tap(document.querySelector('.stamp')!, 300, 520);
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.moreOptions }));
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.onSomePages }));
    const sheet = screen.getByRole('dialog', { name: strings.pagesPickTitle });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.page(3) }));
    fireEvent.click(within(sheet).getByRole('button', { name: strings.pagesPickGo(1) }));
    expect(store.getState().doc.pages.map((p) => p.stamps?.length ?? 0)).toEqual([1, 0, 1]);
  });
});

describe('magnifier while placing', () => {
  it('a finger held on the page with Ptaszek shows the magnifier; the tick goes where the finger is lifted', async () => {
    const store = openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolMarks }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolTick }));
    const t = { pointerId: 5, pointerType: 'touch' };
    fireEvent.pointerDown(layer(), { ...t, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(layer(), { ...t, clientX: 250, clientY: 350 });
    await act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
    expect(document.querySelector('.loupe')).not.toBeNull();
    fireEvent.pointerUp(layer(), { ...t, clientX: 250, clientY: 350 });
    expect(document.querySelector('.loupe')).toBeNull();
    const m = marks(store)[0] as { kind: string; x: number; w: number; y: number; h: number };
    expect(m.kind).toBe('check');
    expect(m.x + m.w / 2).toBeCloseTo(0.5);
    expect(m.y + m.h / 2).toBeCloseTo(0.5);
  });
});

describe('snapping', () => {
  it('a moved item snaps to the left edge of another and a guide line shows while dragging', async () => {
    let doc = addMark(docWithFlags(1), 'p1', { id: 'a', kind: 'rect', color: 'red', x: 0.2, y: 0.1, w: 0.2, h: 0.1 });
    doc = addMark(doc, 'p1', { id: 'b', kind: 'rect', color: 'red', x: 0.5, y: 0.5, w: 0.2, h: 0.1 });
    const store = openPreview(doc);
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    const item = document.querySelector('[data-mark="b"]') as HTMLElement;
    fireEvent.pointerDown(item, { clientX: 300, clientY: 385, pointerId: 2 });
    // 148 px to the left: x would be 0.204, near 0.2 (2 px away)
    fireEvent.pointerMove(item, { clientX: 152, clientY: 385, pointerId: 2 });
    await act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
    expect(document.querySelector('.snap-guide.v')).not.toBeNull();
    fireEvent.pointerUp(item, { clientX: 152, clientY: 385, pointerId: 2 });
    const b = marks(store).find((m) => m.id === 'b') as { x: number };
    expect(b.x).toBeCloseTo(0.2, 5);
    expect(document.querySelector('.snap-guide')).toBeNull();
  });
});

describe('the duck at Podpisz', () => {
  it('the first time in Edytuj a tip points at Podpisz, once', () => {
    markTip('preview');
    openPreview(docWithFlags(1), { tips: true });
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    expect(screen.getByText(strings.tipSign)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.tipOk }));
    expect(screen.queryByText(strings.tipSign)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: strings.editDone }));
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    expect(screen.queryByText(strings.tipSign)).toBeNull();
  });
});
