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
import { createAppStore, type AppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docWithFlags, fakeDeps, source } from './fixtures';

function setup(n = 3, flagged: Parameters<typeof docWithFlags>[1] = {}): AppStore {
  const store = createAppStore(fakeDeps({ shareFirst: false }));
  store.load(docWithFlags(n, flagged), [source]);
  render(<App store={store} />);
  return store;
}
const thumb = (n: number) => screen.getByRole('button', { name: new RegExp(`^Strona ${n}\\b`) });
const quick = () => screen.getByRole('group', { name: strings.quickActions });
const rot = (store: AppStore, i: number) => store.getState().doc.pages[i].rotation;

beforeEach(() => localStorage.clear());

describe('editor: a tap shows the page, a hold moves it', () => {
  it('a tap opens the preview and does not turn the page', () => {
    const store = setup(3);
    fireEvent.click(thumb(2));
    expect(store.getState().previewId).toBe('p2');
    expect(rot(store, 1)).toBe(0);
  });
});

describe('editor: quick actions', () => {
  it('Zaznacz, Filtr and Obróć float above the save bar', () => {
    setup(3);
    const g = quick();
    for (const name of [strings.select, strings.pageLook, strings.rotate]) expect(within(g).getByRole('button', { name })).toBeTruthy();
  });

  it('Zaznacz starts picking pages', () => {
    const store = setup(3);
    fireEvent.click(within(quick()).getByRole('button', { name: strings.select }));
    expect(store.getState().selecting).toBe(true);
  });

  it('Filtr opens the look sheet for every page', () => {
    const store = setup(3);
    fireEvent.click(within(quick()).getByRole('button', { name: strings.pageLook }));
    expect(store.getState().filterSheetIds).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('editor: Obróć mode', () => {
  const enter = () => fireEvent.click(within(quick()).getByRole('button', { name: strings.rotate }));

  it('a tap turns the page there; Cofnij undoes it; Gotowe goes back', () => {
    const store = setup(3);
    enter();
    expect(screen.getByText(strings.rotateMode)).toBeTruthy();
    fireEvent.click(thumb(2));
    expect(rot(store, 1)).toBe(90);
    expect(store.getState().previewId).toBeNull();
    act(() => store.undo());
    expect(rot(store, 1)).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: strings.selectDone }));
    expect(store.getState().rotating).toBe(false);
    fireEvent.click(thumb(2));
    expect(store.getState().previewId).toBe('p2');
  });

  it('Obróć wszystkie turns every page', () => {
    const store = setup(3);
    enter();
    fireEvent.click(screen.getByRole('button', { name: strings.rotateAll }));
    expect([0, 1, 2].map((i) => rot(store, i))).toEqual([90, 90, 90]);
  });

  it('Zaznacz kilka: pick pages, then W lewo / W prawo turn only those', () => {
    const store = setup(3);
    enter();
    fireEvent.click(screen.getByRole('button', { name: strings.rotatePick }));
    expect((screen.getByRole('button', { name: strings.rotateLeft }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(thumb(1));
    fireEvent.click(thumb(3));
    fireEvent.click(screen.getByRole('button', { name: strings.rotateRight }));
    expect([0, 1, 2].map((i) => rot(store, i))).toEqual([90, 0, 90]);
    fireEvent.click(screen.getByRole('button', { name: strings.rotateLeft }));
    expect([0, 1, 2].map((i) => rot(store, i))).toEqual([0, 0, 0]);
    expect(store.getState().rotating).toBe(true);
  });

  it('✕ leaves the mode', () => {
    const store = setup(3);
    enter();
    fireEvent.click(screen.getByRole('button', { name: strings.rotateExit }));
    expect(store.getState().rotating).toBe(false);
  });

  it('"N do sprawdzenia" opens it with only the flagged pages', () => {
    const store = setup(5, { 0: ['check-orientation'], 2: ['low-text'] });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(strings.toCheck(2)) }));
    expect(screen.getAllByRole('button', { name: /^Strona \d/ })).toHaveLength(2);
    expect(store.getState().rotating).toBe(true);
    expect(store.getState().filterFlagged).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: strings.rotateExit }));
    expect(store.getState().filterFlagged).toBe(false);
  });
});

describe('editor: rename from the name line', () => {
  it('a tap on the name opens "Zmień nazwę"; Zapisz nazwę renames the document and its file', () => {
    const store = setup(3);
    fireEvent.click(screen.getByRole('button', { name: strings.renameDoc('skan') }));
    const box = screen.getByRole('textbox', { name: strings.renameTitle }) as HTMLInputElement;
    expect(box.value).toBe('skan');
    fireEvent.change(box, { target: { value: 'Wniosek o zwrot' } });
    fireEvent.click(screen.getByRole('button', { name: strings.renameSave }));
    expect(document.querySelector('.doc-line-name')?.textContent).toBe('Wniosek o zwrot');
    expect(store.defaultFileName()).toBe('Wniosek o zwrot');
  });

  it('an empty name cannot be saved; Anuluj keeps the old one', () => {
    setup(3);
    fireEvent.click(screen.getByRole('button', { name: strings.renameDoc('skan') }));
    fireEvent.click(screen.getByRole('button', { name: strings.renameClear }));
    expect((screen.getByRole('button', { name: strings.renameSave }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    expect(document.querySelector('.doc-line-name')?.textContent).toBe('skan');
  });
});

describe('editor: ⋯ menu', () => {
  it('keeps the tools; Zaznacz and the look moved out; Moje pieczątki is in', () => {
    setup(3);
    fireEvent.click(screen.getByRole('button', { name: strings.moreDoc }));
    const menu = document.querySelector('.menu-floating') as HTMLElement;
    expect(within(menu).getByRole('button', { name: strings.toolDelete })).toBeTruthy();
    expect(within(menu).queryByRole('button', { name: strings.select })).toBeNull();
    expect(within(menu).queryByRole('button', { name: strings.pageLook })).toBeNull();
    fireEvent.click(within(menu).getByRole('button', { name: strings.myStamps }));
    expect(screen.getByRole('dialog', { name: strings.myStamps })).toBeTruthy();
    expect(screen.getByText(strings.myStampsEmpty)).toBeTruthy();
  });
});

describe('editor: leaving Zaznacz or Obróć', () => {
  // the save button is a fresh one, not the pressed Gotowe turned into it (it would spring back like a tap)
  it('Gotowe in Zaznacz: the save bar comes with new buttons', () => {
    setup(3);
    fireEvent.click(within(quick()).getByRole('button', { name: strings.select }));
    const bar = document.querySelector('.action-bar')!;
    fireEvent.click(screen.getByRole('button', { name: strings.selectDone }));
    expect(document.querySelector('.action-bar')).not.toBe(bar);
    expect(screen.getByRole('button', { name: strings.save })).toBeTruthy();
  });

  it('Gotowe in Obróć: the same', () => {
    setup(3);
    fireEvent.click(within(quick()).getByRole('button', { name: strings.rotate }));
    const bar = document.querySelector('.action-bar')!;
    fireEvent.click(screen.getByRole('button', { name: strings.selectDone }));
    expect(document.querySelector('.action-bar')).not.toBe(bar);
  });
});

describe('editor: the menu of a page', () => {
  it('the right mouse button opens it; Obróć turns that page and closes it', () => {
    const store = setup(3);
    fireEvent.pointerDown(thumb(2), { pointerType: 'mouse' });
    fireEvent.contextMenu(thumb(2));
    const menu = screen.getByRole('dialog', { name: strings.pageMenu });
    fireEvent.click(within(menu).getByRole('menuitem', { name: strings.rotate }));
    expect(rot(store, 1)).toBe(90);
    expect(screen.queryByRole('dialog', { name: strings.pageMenu })).toBeNull();
  });

  it('Duplikuj makes a copy; with one page Usuń cannot be chosen', () => {
    const store = setup(1);
    fireEvent.pointerDown(thumb(1), { pointerType: 'mouse' });
    fireEvent.contextMenu(thumb(1));
    const menu = screen.getByRole('dialog', { name: strings.pageMenu });
    expect((within(menu).getByRole('menuitem', { name: strings.remove }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(menu).getByRole('menuitem', { name: strings.duplicate }));
    expect(store.getState().doc.pages).toHaveLength(2);
  });

  it('a long press on a phone (no mouse) does not open the browser menu nor this one by itself', () => {
    setup(2);
    fireEvent.pointerDown(thumb(1), { pointerType: 'touch' });
    fireEvent.contextMenu(thumb(1));
    expect(screen.queryByRole('dialog', { name: strings.pageMenu })).toBeNull();
  });
});
