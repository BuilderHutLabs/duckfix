import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import type { Mark } from '../../src/model/document';
import { markTip } from '../../src/ui/Tips';
import { docWithFlags, fakeDeps, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));
/** A page 500 × 700 with a dotted line at row 350, from x 100 to 450 (the stage of fakeLayout). */
vi.mock('../../src/ui/edit/pageGray', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/ui/edit/pageGray')>()),
  pageImage: vi.fn(() => {
    const W = 500;
    const H = 700;
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    const ink = (x: number, y: number) => data.set([20, 20, 20, 255], (y * W + x) * 4);
    for (let x = 100; x < 450; x += 5) for (const y of [350, 351]) (ink(x, y), ink(x + 1, y));
    return { width: W, height: H, data };
  }),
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

const sig = { id: 's1', src: 'data:image/png;base64,AA', x: 0.5, y: 0.7, w: 0.3, h: 0.1 };
function withStamp(extra = {}) {
  const store = openPreview();
  act(() => store.addStamp('p1', { ...sig, ...extra }));
  fireEvent.click(screen.getByRole('button', { name: strings.edit }));
  tap(document.querySelector('.stamp')!, 300, 520);
  return store;
}
const drag = (el: Element, from: [number, number], to: [number, number]) => {
  fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1], pointerId: 1 });
  fireEvent.pointerMove(el, { clientX: to[0], clientY: to[1], pointerId: 1 });
  fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1], pointerId: 1 });
};

describe('Przezroczystość of a signature or stamp', () => {
  it('the slider shows the level at once and keeps it when the finger lifts, as one undo step', () => {
    const store = withStamp();
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.opacity }));
    const slider = within(bubble()).getByRole('slider', { name: strings.opacity });
    fireEvent.change(slider, { target: { value: '60' } });
    expect((document.querySelector('.stamp img') as HTMLElement).style.opacity).toBe('0.6');
    expect(page(store).stamps![0].opacity).toBeUndefined(); // shown only while it moves
    fireEvent.pointerUp(slider);
    expect(page(store).stamps![0].opacity).toBe(0.6);
    act(() => store.undo());
    expect(page(store).stamps![0].opacity).toBeUndefined();
  });

  it('it never goes below 20 %', () => {
    withStamp();
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.opacity }));
    expect(within(bubble()).getByRole('slider', { name: strings.opacity }).getAttribute('min')).toBe('20');
  });
});

describe('Na wierzch / Pod spód', () => {
  it('a signature goes under the drawings and back over them (under ⋯, also with one page)', () => {
    const store = withStamp();
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.moreOptions }));
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.toBack }));
    expect(page(store).stamps![0].under).toBe(true);
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.toFront }));
    expect(page(store).stamps![0].under).toBeUndefined();
  });

  it('a drawing to the front goes over the signature it lies on', () => {
    const store = openPreview();
    act(() => {
      store.addStamp('p1', sig);
      store.addMark('p1', text({ x: 0.55, y: 0.72 }));
    });
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    tap(document.querySelector('[data-mark="t1"]')!, 300, 510);
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.moreOptions }));
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.toFront }));
    expect(page(store).stamps![0].under).toBe(true);
    expect(document.querySelector('.stamp')!.classList.contains('under')).toBe(true);
  });

  it('a signature under the drawings is chosen with a touch where it lies', () => {
    withStamp({ under: true });
    tap(layer(), 0, 0); // away: nothing chosen
    expect(screen.queryByRole('group', { name: strings.selectedItem })).toBeNull();
    tap(layer(), 325, 525); // 0.65 × 500, 0.75 × 700: on the signature
    expect(screen.getByRole('group', { name: strings.selectedItem })).toBeTruthy();
  });
});

describe('Zablokuj', () => {
  it('a locked signature does not move; its bubble only offers Odblokuj', () => {
    const store = withStamp();
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.moreOptions }));
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.lockItem }));
    expect(page(store).stamps![0].locked).toBe(true);
    expect(within(bubble()).queryByRole('button', { name: strings.removeSignature })).toBeNull();
    expect(screen.getByRole('img', { name: strings.lockedItem })).toBeTruthy();
    drag(document.querySelector('.stamp')!, [300, 520], [100, 100]);
    expect(page(store).stamps![0].x).toBe(0.5);
    fireEvent.click(within(bubble()).getByRole('button', { name: strings.unlockItem }));
    expect(page(store).stamps![0].locked).toBeUndefined();
  });

  it('a locked text does not move and has no corner dots', () => {
    const store = openPreview();
    act(() => store.addMark('p1', text({ locked: true })));
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    const item = document.querySelector('[data-mark="t1"]')!;
    drag(item, [60, 80], [300, 400]);
    expect(marks(store)[0]).toMatchObject({ x: 0.1, y: 0.1 });
    expect(item.querySelector('.mark-handle')).toBeNull();
    expect(within(bubble()).getByRole('button', { name: strings.unlockItem })).toBeTruthy();
  });

  it('the eraser leaves a locked drawing', () => {
    const store = openPreview();
    act(() => store.addMark('p1', { id: 'pen', kind: 'pen', color: 'blue', points: [0.1, 0.1, 0.3, 0.1], locked: true }));
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.groupDraw }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolEraser }));
    drag(layer(), [50, 70], [150, 70]);
    expect(marks(store)).toHaveLength(1);
  });
});

describe('Powiększanie: − 100% + in the corner of the page', () => {
  const zoomEl = () => document.querySelector('.preview-zoom') as HTMLElement;
  const steps = () => screen.getByRole('group', { name: strings.zoomLevel });

  it('+ zooms in by half around the middle of the page; Dopasuj shows the whole page again', () => {
    openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    expect(steps().textContent).toContain('100%');
    expect(screen.queryByRole('button', { name: strings.zoomFit })).toBeNull();
    fireEvent.click(within(steps()).getByRole('button', { name: strings.zoomIn }));
    // the stage is 500 × 700: its middle (250, 350) stays where it was
    expect(zoomEl().style.transform).toBe('translate(-125px, -175px) scale(1.5)');
    expect(steps().textContent).toContain('150%');
    fireEvent.click(screen.getByRole('button', { name: strings.zoomFit }));
    expect(zoomEl().style.transform).toBe('');
    expect(steps().textContent).toContain('100%');
  });

  it('− steps back and ends at the whole page; the steps stop at 100 % and 400 %', () => {
    openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    const out = within(steps()).getByRole('button', { name: strings.zoomOut }) as HTMLButtonElement;
    const into = within(steps()).getByRole('button', { name: strings.zoomIn }) as HTMLButtonElement;
    expect(out.disabled).toBe(true);
    for (let i = 0; i < 5; i++) fireEvent.click(into);
    expect(steps().textContent).toContain('400%');
    expect(into.disabled).toBe(true);
    for (let i = 0; i < 5; i++) fireEvent.click(out);
    expect(zoomEl().style.transform).toBe('');
  });

  it('also in the page preview (not only in Edytuj), but not while straightening', () => {
    openPreview();
    expect(steps().textContent).toContain('100%');
    fireEvent.click(within(steps()).getByRole('button', { name: strings.zoomIn }));
    expect(zoomEl().style.transform).toBe('translate(-125px, -175px) scale(1.5)');
    fireEvent.click(screen.getByRole('button', { name: strings.straighten }));
    expect(screen.queryByRole('group', { name: strings.zoomLevel })).toBeNull();
  });

  it('hides into a handle at the edge and comes back; hidden stays hidden next time', () => {
    openPreview();
    fireEvent.click(within(steps()).getByRole('button', { name: strings.zoomHide }));
    expect(screen.queryByRole('group', { name: strings.zoomLevel })).toBeNull();
    cleanup();
    openPreview();
    expect(screen.queryByRole('group', { name: strings.zoomLevel })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: strings.zoomShow }));
    expect(steps()).toBeTruthy();
  });

  it('in the preview one finger moves a zoomed page, and a swipe does not change the page then', () => {
    const store = openPreview(docWithFlags(2));
    fireEvent.click(within(steps()).getByRole('button', { name: strings.zoomIn }));
    const stage = document.querySelector('.preview-stage') as HTMLElement;
    const t = { pointerType: 'touch', pointerId: 1, isPrimary: true };
    fireEvent.pointerDown(stage, { clientX: 250, clientY: 350, ...t });
    fireEvent.pointerMove(stage, { clientX: 200, clientY: 330, ...t });
    fireEvent.pointerUp(stage, { clientX: 200, clientY: 330, ...t });
    expect(zoomEl().style.transform).toBe('translate(-175px, -195px) scale(1.5)');
    expect(store.getState().previewId).toBe('p1');
  });

  it('a double tap zooms in where it was, another one shows the whole page', () => {
    openPreview();
    const stage = document.querySelector('.preview-stage') as HTMLElement;
    const tapAt = (x: number, y: number) => {
      const t = { pointerType: 'touch', pointerId: 1, isPrimary: true, clientX: x, clientY: y };
      fireEvent.pointerDown(stage, t);
      fireEvent.pointerUp(stage, t);
    };
    tapAt(100, 100);
    tapAt(100, 100);
    // 200 % around (100, 100): that spot stays under the finger
    expect(zoomEl().style.transform).toBe('translate(-100px, -100px) scale(2)');
    tapAt(100, 100);
    tapAt(100, 100);
    expect(zoomEl().style.transform).toBe('');
  });
});

describe('Pisanie na kropkach', () => {
  const write = (store: ReturnType<typeof createAppStore>, x: number, y: number, words: string) => {
    tap(layer(), x, y);
    fireEvent.change(screen.getByRole('textbox', { name: strings.writeTitle }), { target: { value: words } });
    fireEvent.click(screen.getByRole('button', { name: strings.writeInsert }));
    return marks(store)[0] as Extract<Mark, { kind: 'text' }>;
  };

  it('a tap near the dots: the text starts at the line and stands just over it, with "Ustawiony na linii"', () => {
    const store = openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolWrite }));
    const m = write(store, 300, 335, 'Jan Kowalski');
    expect(m.x).toBeGreaterThanOrEqual(0.2);
    expect(m.x).toBeLessThan(0.21);
    expect(m.y + m.h).toBeGreaterThan(0.5);
    expect(m.y + m.h).toBeLessThan(0.51);
    expect(screen.getByRole('status', { name: strings.onLine }).textContent).toContain(strings.onLine);
  });

  it('Cofnij puts the text where the finger was', () => {
    const store = openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolWrite }));
    write(store, 300, 335, 'Jan');
    fireEvent.click(within(screen.getByRole('status', { name: strings.onLine })).getByRole('button', { name: strings.undo }));
    expect(marks(store)[0]).toMatchObject({ text: 'Jan' });
    expect(marks(store)[0]).toMatchObject({ x: expect.closeTo(0.6, 2), y: expect.closeTo(335 / 700, 2) });
    expect(screen.queryByRole('status', { name: strings.onLine })).toBeNull();
  });

  it('far from any line the text goes where the finger was, as before', () => {
    const store = openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.toolWrite }));
    const m = write(store, 100, 140, 'Jan');
    expect(m.x).toBeCloseTo(0.2);
    expect(m.y).toBeCloseTo(0.2);
    expect(screen.queryByRole('status', { name: strings.onLine })).toBeNull();
  });
});

describe('Powiększanie: the panel moves up and down with a finger', () => {
  const dock = () => document.querySelector('.zoom-dock') as HTMLElement;
  const drag = (el: Element, from: number, to: number) => {
    fireEvent.pointerDown(el, { clientX: 480, clientY: from, pointerId: 3, pointerType: 'touch' });
    fireEvent.pointerMove(el, { clientX: 480, clientY: (from + to) / 2, pointerId: 3, pointerType: 'touch' });
    fireEvent.pointerMove(el, { clientX: 480, clientY: to, pointerId: 3, pointerType: 'touch' });
    fireEvent.pointerUp(el, { clientX: 480, clientY: to, pointerId: 3, pointerType: 'touch' });
  };

  it('dragged along the edge it stays there, also next time; a tap still zooms', () => {
    openPreview();
    expect(dock().style.top).toBe('50%');
    drag(dock(), 350, 210); // 140 px up on a 700 px stage
    expect(dock().style.top).toBe('30%');
    cleanup();
    openPreview();
    expect(dock().style.top).toBe('30%');
    fireEvent.click(screen.getByRole('button', { name: strings.zoomIn }));
    expect((document.querySelector('.preview-zoom') as HTMLElement).style.transform).toContain('scale(1.5)');
  });

  it('the hidden handle moves too, and never leaves the page', () => {
    openPreview();
    fireEvent.click(screen.getByRole('button', { name: strings.zoomHide }));
    drag(screen.getByRole('button', { name: strings.zoomShow }), 350, -500);
    expect(parseFloat(dock().style.top)).toBeGreaterThan(0);
  });
});

describe('Powiększanie: the panel always fits', () => {
  it('a handle moved to the very bottom opens into a whole panel, moved up enough to be seen', () => {
    localStorage.setItem('duckfix-zoom-panel-at', '0.95');
    localStorage.setItem('duckfix-zoom-panel', '0');
    // the open panel is 300 px tall on the 700 px stage
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('zoom-dock') ? (this.querySelector('.zoom-panel') ? 300 : 66) : 0;
    });
    openPreview();
    const dock = () => document.querySelector('.zoom-dock') as HTMLElement;
    // the handle (66 px) fits at 95 %: (33 + 8) / 700 = 5.9 % from the edge
    expect(parseFloat(dock().style.top)).toBeCloseTo(94.1, 0);
    fireEvent.click(screen.getByRole('button', { name: strings.zoomShow }));
    // the panel: its middle at most 1 - (150 + 8) / 700 = 77.4 %
    expect(parseFloat(dock().style.top)).toBeCloseTo(77.4, 0);
  });
});

describe('Powiększanie: the capsule goes to either side', () => {
  const dock = () => document.querySelector('.zoom-dock') as HTMLElement;
  const fling = (el: Element, from: [number, number], to: [number, number]) => {
    fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1], pointerId: 4, pointerType: 'touch' });
    fireEvent.pointerMove(el, { clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2, pointerId: 4, pointerType: 'touch' });
    fireEvent.pointerMove(el, { clientX: to[0], clientY: to[1], pointerId: 4, pointerType: 'touch' });
    fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1], pointerId: 4, pointerType: 'touch' });
  };

  it('thrown to the left half it stays at the left edge, also next time; back to the right the same way', () => {
    openPreview();
    expect(dock().classList.contains('left')).toBe(false);
    fling(dock(), [470, 350], [60, 350]); // the stage is 500 px wide
    expect(dock().classList.contains('left')).toBe(true);
    cleanup();
    openPreview();
    expect(dock().classList.contains('left')).toBe(true);
    fling(dock(), [30, 350], [440, 350]);
    expect(dock().classList.contains('left')).toBe(false);
  });

  it('the hidden lens goes along, and Dopasuj shows only when zoomed in', () => {
    openPreview();
    expect(screen.queryByRole('button', { name: strings.zoomFit })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: strings.zoomIn }));
    expect(screen.getByRole('button', { name: strings.zoomFit })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.zoomHide }));
    fling(screen.getByRole('button', { name: strings.zoomShow }), [470, 350], [40, 350]);
    expect(dock().classList.contains('left')).toBe(true);
    expect(screen.getByRole('button', { name: strings.zoomShow }).textContent).toContain('150%');
  });
});
