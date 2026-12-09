import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { ImportError } from '../../src/import/errors';
import { docWithFlags, fakeDeps, page, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

/** importFiles that wants the password "tajne" for the file. */
function lockedDeps() {
  const importFiles = vi.fn(async (files: File[], opts?: { passwords?: Map<File, string> }) => {
    const pw = opts?.passwords?.get(files[0]);
    if (pw === undefined) throw new ImportError('encrypted', files[0].name, files[0]);
    if (pw !== 'tajne') throw new ImportError('wrongPassword', files[0].name, files[0]);
    return { sources: [source], pages: [page('n1', { analyzed: false, autoRotation: null })] };
  });
  return fakeDeps({ importFiles: importFiles as never });
}
const file = () => new File(['x'], 'zamkniety.pdf', { type: 'application/pdf' });

describe('a PDF with a password', () => {
  it('asks for the password instead of an error; the right one opens it', async () => {
    const store = createAppStore(lockedDeps());
    render(<App store={store} />);
    await act(() => store.open([file()]));
    const ask = screen.getByRole('dialog', { name: strings.passwordTitle });
    expect(ask.textContent).toContain('zamkniety.pdf');
    expect(store.getState().error).toBeNull();
    fireEvent.change(screen.getByLabelText(strings.passwordField), { target: { value: 'tajne' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: strings.passwordOpen })));
    await waitFor(() => expect(store.getState().doc.pages).toHaveLength(1));
    expect(screen.queryByRole('dialog', { name: strings.passwordTitle })).toBeNull();
  });

  it('a wrong password: says so and asks again', async () => {
    const store = createAppStore(lockedDeps());
    render(<App store={store} />);
    await act(() => store.open([file()]));
    fireEvent.change(screen.getByLabelText(strings.passwordField), { target: { value: 'zle' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: strings.passwordOpen })));
    expect(await screen.findByText(strings.passwordWrong)).toBeTruthy();
    expect(screen.getByRole('dialog', { name: strings.passwordTitle })).toBeTruthy();
  });

  it('Anuluj: back where it was, nothing opening', async () => {
    const store = createAppStore(lockedDeps());
    render(<App store={store} />);
    await act(() => store.open([file()]));
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    expect(screen.queryByRole('dialog', { name: strings.passwordTitle })).toBeNull();
    expect(store.getState().busy).toBeNull();
    expect(store.getState().phase).toBe('home');
  });

  it('Odblokuj: once open, it says the new file will have no password and offers saving', async () => {
    const store = createAppStore(lockedDeps());
    render(<App store={store} />);
    await act(() => store.open([file()], 'unlock'));
    fireEvent.change(screen.getByLabelText(strings.passwordField), { target: { value: 'tajne' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: strings.passwordOpen })));
    await waitFor(() => expect(store.getState().saveSheetOpen).toBe(true));
    expect(store.getState().notice).toBe(strings.unlockedNotice);
  });

  it('Dodaj pliki in the editor: a locked PDF asks for its password, then its pages are added', async () => {
    const store = createAppStore(lockedDeps());
    render(<App store={store} />);
    act(() => store.load(docWithFlags(2), [source]));
    await act(() => store.insertAt(1, [file()]));
    expect(screen.getByRole('dialog', { name: strings.passwordTitle }).textContent).toContain('zamkniety.pdf');
    expect(store.getState().error).toBeNull();
    fireEvent.change(screen.getByLabelText(strings.passwordField), { target: { value: 'tajne' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: strings.passwordOpen })));
    await waitFor(() => expect(store.getState().doc.pages.map((p) => p.id)).toEqual(['p1', 'n1', 'p2']));
    expect(screen.queryByRole('dialog', { name: strings.passwordTitle })).toBeNull();
    expect(store.getState().phase).not.toBe('home');
  });

  it('Dodaj pliki in the editor: Anuluj keeps the document as it was and its tool running', async () => {
    const store = createAppStore(lockedDeps());
    render(<App store={store} />);
    act(() => store.load(docWithFlags(2), [source]));
    act(() => store.runTool('reorder'));
    await act(() => store.insertAt(0, [file()]));
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    expect(screen.queryByRole('dialog', { name: strings.passwordTitle })).toBeNull();
    expect(store.getState().doc.pages.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(store.getState().tool).toBe('reorder');
    expect(store.getState().busy).toBeNull();
  });

  it('the Odblokuj tile is on the start screen', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    expect(screen.getByRole('button', { name: strings.toolUnlock })).toBeTruthy();
  });
});
