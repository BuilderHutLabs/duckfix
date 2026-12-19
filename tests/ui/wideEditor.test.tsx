import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docWithFlags, fakeDeps, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

/** A window as wide as asked (jsdom has no matchMedia); `turn` changes it while the app is open. */
function windowIs(wide: boolean) {
  let now = wide;
  const heard = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query.includes('min-width: 900px') && now;
    },
    media: query,
    addEventListener: (_: string, f: () => void) => heard.add(f),
    removeEventListener: (_: string, f: () => void) => heard.delete(f),
  }));
  return (w: boolean) => {
    now = w;
    heard.forEach((f) => f());
  };
}

function openEditor() {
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
  const store = createAppStore(fakeDeps());
  store.load(docWithFlags(1), [source]);
  render(<App store={store} />);
  act(() => store.openPreview('p1'));
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
  fireEvent.click(screen.getByRole('button', { name: strings.edit }));
  return store;
}
const strip = () => document.querySelector('.edit-strip') as HTMLElement;
const names = () =>
  within(strip())
    .getAllByRole('button')
    .map((b) => b.getAttribute('aria-label'));
const tool = (name: string) => fireEvent.click(within(strip()).getByRole('button', { name }));
const marks = (store: ReturnType<typeof createAppStore>) => store.getState().doc.pages[0].marks ?? [];

describe('Edytuj in a wide window (a tablet on its side, a computer)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('all ten tools stand in one column, with no "Więcej"', () => {
    windowIs(true);
    openEditor();
    expect(document.querySelector('.preview')!.classList.contains('wide-edit')).toBe(true);
    expect(names()).toEqual([
      strings.toolWrite,
      strings.toolMarks,
      strings.groupDraw,
      strings.sign,
      strings.toolHighlight,
      strings.toolShapes,
      strings.groupHide,
      strings.stampTool,
      strings.qrTool,
      strings.toolImage,
    ]);
  });

  it('with no tool chosen the side panel holds "Szybko wstaw", open; a tap puts a thing on the page and it stays open', () => {
    windowIs(true);
    const store = openEditor();
    const side = () => document.querySelector('.edit-side') as HTMLElement;
    const tick = () => within(side()).getByRole('button', { name: `${strings.quickMark}: ✓` });
    fireEvent.click(tick());
    expect(marks(store)).toHaveLength(1);
    expect(tick()).toBeTruthy();
    expect(within(side()).queryByRole('button', { name: strings.quickFold })).toBeNull();
  });

  it('Rysuj: all twenty inks and the thickness are there at once; what is picked is drawn with', () => {
    windowIs(true);
    const store = openEditor();
    tool(strings.groupDraw);
    const side = document.querySelector('.edit-options') as HTMLElement;
    expect(side.querySelectorAll('.ink-palette .ink-swatch')).toHaveLength(20);
    expect(within(side).queryByRole('button', { name: strings.moreColors })).toBeNull();
    const teal = within(side).getByRole('button', { name: strings.inkTeal });
    fireEvent.click(teal);
    expect(teal.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(within(side).getByRole('slider', { name: strings.lineWidth }), { target: { value: '8' } });
    const layer = document.querySelector('.mark-layer') as HTMLElement;
    fireEvent.pointerDown(layer, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 200, clientY: 160, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 200, clientY: 160, pointerId: 1 });
    expect(marks(store)[0]).toMatchObject({ kind: 'pen', color: 'teal', lw: 8 });
  });

  it('Zakreślacz shows its own fifteen light colours', () => {
    windowIs(true);
    openEditor();
    tool(strings.toolHighlight);
    expect(document.querySelectorAll('.edit-options .ink-palette .ink-swatch')).toHaveLength(15);
  });

  it('turned upright (a narrow window) it is the phone layout again, the tool still on', () => {
    const turn = windowIs(true);
    openEditor();
    tool(strings.groupDraw);
    act(() => turn(false));
    expect(document.querySelector('.preview')!.classList.contains('wide-edit')).toBe(false);
    expect(names()).toEqual([strings.toolWrite, strings.toolMarks, strings.groupDraw, strings.sign, strings.toolsMore]);
    expect(within(strip()).getByRole('button', { name: strings.groupDraw }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: strings.moreColors })).toBeTruthy();
  });
});
