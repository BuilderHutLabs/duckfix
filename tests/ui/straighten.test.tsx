import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { markTip } from '../../src/ui/Tips';
import { estimateSkew } from '../../src/imaging/deskew';
import { addMark } from '../../src/model/document';
import { docWithFlags, fakeDeps, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));
vi.mock('../../src/ui/edit/pageGray', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/ui/edit/pageGray')>()),
  pageImage: vi.fn(() => ({ width: 4, height: 4, data: new Uint8ClampedArray(64).fill(255) })),
}));
vi.mock('../../src/imaging/deskew', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/imaging/deskew')>()),
  estimateSkew: vi.fn(() => ({ angleDeg: -1.73, score: 3 })),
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

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const angle = () => document.querySelector('.ruler-value')!.textContent;
function straighten(skew = 0) {
  const doc = docWithFlags(1);
  doc.pages[0] = { ...doc.pages[0], skewDeg: skew };
  const store = openPreview(doc);
  fireEvent.click(screen.getByRole('button', { name: strings.straighten }));
  return store;
}

describe('Prostuj: the scale', () => {
  it('a finger moves the scale under the pointer: to the left the angle grows, in steps of 0.1°', () => {
    straighten();
    const ruler = document.querySelector('.ruler') as HTMLElement;
    fireEvent.pointerDown(ruler, { clientX: 250, pointerId: 1 });
    fireEvent.pointerMove(ruler, { clientX: 230, pointerId: 1 });
    fireEvent.pointerMove(ruler, { clientX: 222, pointerId: 1 }); // 28 px = 2°
    fireEvent.pointerUp(ruler, { clientX: 222, pointerId: 1 });
    expect(angle()).toBe('+2,0°');
  });

  it('near 0° it snaps to 0°', () => {
    straighten();
    const ruler = document.querySelector('.ruler') as HTMLElement;
    fireEvent.pointerDown(ruler, { clientX: 250, pointerId: 1 });
    fireEvent.pointerMove(ruler, { clientX: 247, pointerId: 1 });
    fireEvent.pointerMove(ruler, { clientX: 248, pointerId: 1 });
    fireEvent.pointerUp(ruler, { clientX: 248, pointerId: 1 });
    expect(angle()).toBe('0,0°');
  });

  it('‹ › change it by 0.1°; 0° glides back to the start; Gotowe keeps it', async () => {
    const store = straighten(1.5);
    expect(angle()).toBe('+1,5°');
    fireEvent.click(screen.getByRole('button', { name: strings.straightenMore }));
    expect(angle()).toBe('+1,6°');
    fireEvent.click(screen.getByRole('button', { name: strings.straightenLess }));
    fireEvent.click(screen.getByRole('button', { name: strings.straightenLess }));
    expect(angle()).toBe('+1,4°');
    const zero = screen.getByRole('button', { name: strings.straightenZero }) as HTMLButtonElement;
    fireEvent.click(zero);
    expect(angle()).not.toBe('0,0°'); // on its way, not at once
    await waitFor(() => expect(zero.disabled).toBe(true)); // there: exactly 0°
    expect(angle()).toBe('0,0°');
    fireEvent.click(screen.getByRole('button', { name: strings.editDone }));
    expect(page(store).skewDeg).toBe(0);
  });

  it('0° and Gotowe at once (the glide still on its way): 0° is kept, the panel closes and stays closed', async () => {
    const store = straighten(15);
    fireEvent.click(screen.getByRole('button', { name: strings.straightenZero }));
    fireEvent.click(screen.getByRole('button', { name: strings.editDone }));
    expect(page(store).skewDeg).toBe(0);
    await new Promise((r) => setTimeout(r, 600)); // past the glide
    expect(document.querySelector('.straighten-bar')).toBeNull();
    expect(page(store).skewDeg).toBe(0);
  });

  it('0° and Anuluj at once: the old angle stays, the panel closes and stays closed', async () => {
    const store = straighten(15);
    fireEvent.click(screen.getByRole('button', { name: strings.straightenZero }));
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    await new Promise((r) => setTimeout(r, 600));
    expect(document.querySelector('.straighten-bar')).toBeNull();
    expect(page(store).skewDeg).toBe(15);
  });

  it('Auto on a page made in the app (text on a blank sheet): back to 0°; already straight says so in the panel', async () => {
    vi.mocked(estimateSkew).mockReturnValue({ angleDeg: 0, score: 0 } as never);
    const doc = addMark(docWithFlags(1), 'p1', {
      id: 't',
      kind: 'text',
      text: 'UPOWAŻNIENIE',
      color: 'black',
      size: 2,
      x: 0.3,
      y: 0.1,
      w: 0.4,
      h: 0.03,
    });
    doc.pages[0] = { ...doc.pages[0], skewDeg: 6 };
    openPreview(doc);
    fireEvent.click(screen.getByRole('button', { name: strings.straighten }));
    fireEvent.click(screen.getByRole('button', { name: strings.straightenAuto }));
    const zero = screen.getByRole('button', { name: strings.straightenZero }) as HTMLButtonElement;
    await waitFor(() => expect(zero.disabled).toBe(true)); // there: exactly 0°
    fireEvent.click(screen.getByRole('button', { name: strings.straightenAuto }));
    expect(document.querySelector('.straighten-hint')!.textContent).toBe(strings.straightenAlready);
    vi.mocked(estimateSkew).mockReturnValue({ angleDeg: -1.73, score: 3 } as never);
  });

  it('Auto that cannot read a scan says so in the Prostuj panel (not under the preview)', () => {
    vi.mocked(estimateSkew).mockReturnValue({ angleDeg: 0, score: 0 } as never);
    straighten();
    fireEvent.click(screen.getByRole('button', { name: strings.straightenAuto }));
    expect(document.querySelector('.straighten-hint')!.textContent).toBe(strings.straightenNoAuto);
    vi.mocked(estimateSkew).mockReturnValue({ angleDeg: -1.73, score: 3 } as never);
  });

  it('from 0° the arrows step out of it (only a finger on the scale stops at 0°)', () => {
    straighten();
    fireEvent.click(screen.getByRole('button', { name: strings.straightenMore }));
    expect(angle()).toBe('+0,1°');
    fireEvent.click(screen.getByRole('button', { name: strings.straightenLess }));
    fireEvent.click(screen.getByRole('button', { name: strings.straightenLess }));
    expect(angle()).toBe('−0,1°');
  });

  it('Auto straightens the page by itself: the angle glides there, the button sparkles', async () => {
    straighten();
    const auto = screen.getByRole('button', { name: strings.straightenAuto });
    fireEvent.click(auto);
    expect(auto.classList.contains('play')).toBe(true);
    await waitFor(() => expect(angle()).toBe('−1,7°'));
  });
});

describe('Prostuj and the page around it', () => {
  it('zoomed in, Prostuj fits the whole page first (the angle is judged on all of it)', () => {
    openPreview();
    const stage = document.querySelector('.preview-stage') as HTMLElement;
    fireEvent.wheel(stage, { ctrlKey: true, deltaY: -250, clientX: 200, clientY: 300 });
    expect((document.querySelector('.preview-zoom') as HTMLElement).style.transform).toMatch(/scale\(/);
    fireEvent.click(screen.getByRole('button', { name: strings.straighten }));
    expect((document.querySelector('.preview-zoom') as HTMLElement).style.transform).toBe('');
  });

  it('the arrow keys turn it by 0.1° and never go to another page (the angle is not lost)', () => {
    const doc = docWithFlags(2);
    const store = openPreview(doc);
    fireEvent.click(screen.getByRole('button', { name: strings.straighten }));
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(angle()).toBe('+0,1°');
    expect(store.getState().previewId).toBe('p1');
  });
});
