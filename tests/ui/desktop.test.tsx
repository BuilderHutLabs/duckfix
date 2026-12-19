import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

/** What was added to the open document (the files dropped). */
let added: ReturnType<typeof vi.spyOn>;
function open(pages = 4) {
  const store = createAppStore(fakeDeps());
  added = vi.spyOn(store, 'insertAt').mockResolvedValue(undefined);
  store.load(docWithFlags(pages), [source]);
  render(<App store={store} />);
  return store;
}
const count = (store: ReturnType<typeof open>) => store.getState().doc.pages.length;
const press = (key: string, init: KeyboardEventInit = {}, on: Element = document.body) => {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  act(() => void on.dispatchEvent(e));
  return e;
};
const ctrl = { ctrlKey: true };

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('duckfix-tour3', '1'); // the welcome card has been seen
});
afterEach(() => vi.restoreAllMocks());

describe('keyboard shortcuts over the pages', () => {
  it('Ctrl+Z takes the last change back, Ctrl+Y and Ctrl+Shift+Z bring it again', () => {
    const store = open();
    act(() => store.remove(['p1']));
    expect(press('z', ctrl).defaultPrevented).toBe(true);
    expect(count(store)).toBe(4);
    press('y', ctrl);
    expect(count(store)).toBe(3);
    press('z', ctrl);
    press('Z', { ctrlKey: true, shiftKey: true });
    expect(count(store)).toBe(3);
  });

  it('Ctrl+S opens "Zapisz PDF" instead of the browser saving the page', () => {
    const store = open();
    expect(press('s', ctrl).defaultPrevented).toBe(true);
    expect(store.getState().saveSheetOpen).toBe(true);
  });

  it('AltGr with a letter writes a Polish letter: never a shortcut', () => {
    const store = open();
    act(() => store.remove(['p1']));
    expect(press('ż', { ctrlKey: true, altKey: true }).defaultPrevented).toBe(false);
    expect(press('z', { ctrlKey: true, altKey: true }).defaultPrevented).toBe(false);
    expect(press('s', { ctrlKey: true, altKey: true }).defaultPrevented).toBe(false);
    expect(count(store)).toBe(3);
    expect(store.getState().saveSheetOpen).toBe(false);
  });

  it('Delete removes the chosen pages, and does nothing when none is chosen', () => {
    const store = open();
    press('Delete');
    expect(count(store)).toBe(4);
    act(() => store.toggleSelecting());
    press('Delete');
    expect(count(store)).toBe(4);
    act(() => store.toggleSelected('p2'));
    press('Delete');
    expect(store.getState().doc.pages.map((p) => p.id)).toEqual(['p1', 'p3', 'p4']);
  });

  it('Esc ends choosing pages', () => {
    const store = open();
    act(() => store.toggleSelecting());
    press('Escape');
    expect(store.getState().selecting).toBe(false);
  });

  it('with a window open the keys are its own: nothing changes behind it', () => {
    const store = open();
    act(() => store.remove(['p1']));
    act(() => store.openSaveSheet());
    press('z', ctrl);
    expect(count(store)).toBe(3);
    const name = document.querySelector('.save-sheet input') as HTMLInputElement;
    expect(press('z', ctrl, name).defaultPrevented).toBe(false); // the field's own undo
    expect(press('s', ctrl, name).defaultPrevented).toBe(true); // but never the browser's "save page"
  });
});

describe('keyboard shortcuts in Edytuj', () => {
  const edit = () => {
    const store = open();
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    act(() => store.addMark('p1', { id: 'm1', kind: 'cover', x: 0.1, y: 0.1, w: 0.2, h: 0.1, color: 'black' } as never));
    return store;
  };
  const marks = (store: ReturnType<typeof open>) => store.getState().doc.pages[0].marks?.length ?? 0;

  it('Ctrl+Z and Ctrl+Y reach what was done in this editing, and nothing before it', () => {
    const store = open();
    act(() => store.remove(['p4']));
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    act(() => store.addMark('p1', { id: 'm1', kind: 'cover', x: 0.1, y: 0.1, w: 0.2, h: 0.1, color: 'black' } as never));
    press('z', ctrl);
    expect(marks(store)).toBe(0);
    press('z', ctrl);
    expect(count(store)).toBe(3); // the page removed before stays removed
    press('y', ctrl);
    expect(marks(store)).toBe(1);
  });

  it('Ctrl+S keeps what was added, closes the page and opens "Zapisz PDF"', async () => {
    const store = edit();
    expect(press('s', ctrl).defaultPrevented).toBe(true);
    await waitFor(() => expect(store.getState().saveSheetOpen).toBe(true));
    expect(store.getState().previewId).toBeNull();
    expect(marks(store)).toBe(1);
  });
});

describe('files dropped on the window', () => {
  const pdf = () => new File(['%PDF-'], 'a.pdf', { type: 'application/pdf' });
  const drag = (type: string, files: File[], types = ['Files']) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'dataTransfer', { value: { types, files, dropEffect: '' } });
    act(() => void document.body.dispatchEvent(e));
    return e;
  };

  it('on the start screen they open', () => {
    const store = createAppStore(fakeDeps());
    const opened = vi.spyOn(store, 'open').mockResolvedValue(undefined);
    render(<App store={store} />);
    drag('dragover', []);
    expect(screen.getByText(strings.dropOpen)).toBeTruthy();
    const file = pdf();
    expect(drag('drop', [file]).defaultPrevented).toBe(true);
    expect(opened).toHaveBeenCalledWith([file]);
    expect(screen.queryByText(strings.dropOpen)).toBeNull();
  });

  it('over the pages they are added at the end', () => {
    open();
    drag('dragover', []);
    expect(screen.getByText(strings.dropAdd)).toBeTruthy();
    const file = pdf();
    drag('drop', [file]);
    expect(added).toHaveBeenCalledWith(4, [file]);
  });

  it('with a window open nothing is taken, and the browser does not leave for the file either', () => {
    const store = open();
    act(() => store.openSaveSheet());
    expect(drag('dragover', []).defaultPrevented).toBe(true);
    expect(screen.queryByText(strings.dropAdd)).toBeNull();
    expect(drag('drop', [pdf()]).defaultPrevented).toBe(true);
    expect(added).not.toHaveBeenCalled();
  });

  it('text or a picture dragged from the page itself is not a file', () => {
    open();
    expect(drag('dragover', [], ['text/plain']).defaultPrevented).toBe(false);
    act(() => void document.body.dispatchEvent(new Event('dragstart', { bubbles: true })));
    drag('dragover', []);
    expect(screen.queryByText(strings.dropAdd)).toBeNull();
    act(() => void document.body.dispatchEvent(new Event('dragend', { bubbles: true })));
  });
});

describe('names shown under a mouse', () => {
  const over = (el: Element, pointerType: string) =>
    act(() => void el.dispatchEvent(Object.assign(new Event('pointerover', { bubbles: true }), { pointerType })));

  it('a button with only a picture says what it does, with its shortcut', () => {
    const store = open();
    act(() => store.openPreview('p1'));
    const close = document.querySelector('.preview-bar button') as HTMLElement;
    over(close, 'touch');
    expect(close.title).toBe('');
    over(close, 'mouse');
    expect(close.title).toBe(strings.close);
  });

  it('Cofnij names Ctrl+Z', () => {
    open();
    const undo = screen.getByRole('button', { name: strings.undo });
    over(undo, 'mouse');
    expect(undo.title).toBe(`${strings.undo} (Ctrl+Z)`);
  });
});
