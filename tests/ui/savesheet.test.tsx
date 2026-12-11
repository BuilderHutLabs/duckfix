import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { formatSize } from '../../src/i18n';
import { docWithFlags, fakeDeps, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('duckfix-save-more', '1'); // "Więcej opcji" open for the tests of what is inside
});

/** A scan of 6 MB: bigger than "Do urzędu" allows, so a size limit really has to shrink it. */
const bigSource = { ...source, blob: new Blob([new Uint8Array(6_000_000)]) };

function setup(over = {}, src = bigSource) {
  const deps = fakeDeps({ shareFirst: false, storage: memoryStorage(), ...over });
  const store = createAppStore(deps);
  store.load(docWithFlags(2), [src]);
  render(<App store={store} />);
  return { deps, store };
}

const saveButton = () => screen.getByRole('button', { name: strings.save });

describe('save sheet', () => {
  it('Zapisz opens the options; the file size (Najlepsza / Do maila / Do urzędu) is passed to the export and remembered', async () => {
    const { deps } = setup();
    fireEvent.click(saveButton());
    const size = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
    expect(screen.getByRole('switch', { name: strings.searchableText })).toBeTruthy();
    expect(size(strings.sizeBest).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(size(strings.sizeOffice));
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    expect(vi.mocked(deps.exportPdf).mock.calls[0][3]).toMatchObject({ compress: 1 });

    fireEvent.click(saveButton());
    expect(size(strings.sizeOffice).getAttribute('aria-pressed')).toBe('true');
  });

  it('saved: the main button draws a tick and says "Zapisano" for a moment', async () => {
    const { store } = setup();
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }));
    const btn = saveButton();
    expect(btn.classList.contains('saved-flash')).toBe(true);
    expect(btn.textContent).toContain(strings.savedShort);
    expect(btn.querySelector('.check-draw')).toBeTruthy();
  });

  it('"Najlepsza jakość" saves once at full quality', async () => {
    const { deps, store } = setup();
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }));
    expect(vi.mocked(deps.exportPdf).mock.calls.map((c) => c[3].compress)).toEqual([0]);
  });

  it('"Do maila (do 18 MB)": first at full quality; too big, it is saved again smaller until it fits; the last one is saved', async () => {
    const bySize: Record<number, number> = { 0: 30_000_000, 1: 25_000_000, 2: 3_000_000 };
    const exportPdf = vi.fn(
      async (_d: unknown, _s: unknown, _p: unknown, o: { compress: number }) => new Uint8Array(bySize[o.compress] ?? 10),
    );
    const { deps, store } = setup({ exportPdf });
    await act(() => store.export({ size: 'mail', ocr: false, format: 'pdf' }));
    expect(exportPdf.mock.calls.map((c) => c[3].compress)).toEqual([0, 1, 2]);
    expect(vi.mocked(deps.download)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.download).mock.calls[0][0].size).toBe(3_000_000);
    expect(store.getState().notice).toContain(formatSize(3_000_000));
  });

  it('"Do urzędu (do 5 MB)" that cannot fit: the smallest possible file is saved and the app says how big it is', async () => {
    const exportPdf = vi.fn(async () => new Uint8Array(20_000_000));
    const { deps, store } = setup({ exportPdf });
    await act(() => store.export({ size: 'office', ocr: false, format: 'pdf' }));
    expect(exportPdf.mock.calls.map((c) => (c as unknown as [unknown, unknown, unknown, { compress: number }])[3].compress)).toEqual([
      1, 3, 5,
    ]);
    expect(vi.mocked(deps.download)).toHaveBeenCalledTimes(1);
    expect(store.getState().notice).toContain(strings.sizeTooBig(formatSize(4_990_000), formatSize(20_000_000)));
  });

  it('JPG "Średnia" / "Mała": one save at a fixed picture quality (150 / 100 DPI), no limit to chase', async () => {
    const exportImages = vi.fn(async () => [new Blob([new Uint8Array(9_000_000)])]);
    const { store } = setup({ exportImages });
    await act(() => store.export({ size: 'office', ocr: false, format: 'jpg' }));
    await act(() => store.export({ size: 'mail', ocr: false, format: 'jpg' }));
    expect(exportImages.mock.calls.map((c) => (c as unknown[])[3] as { compress: number }).map((o) => o.compress)).toEqual([4, 2]);
    expect(store.getState().notice).not.toContain(strings.tooBigTitle);
  });

  it('JPG with "Własny limit": the pictures together fit the limit', async () => {
    const exportImages = vi.fn(async (_d: unknown, _s: unknown, _p: unknown, o: { compress: number }) =>
      o.compress < 2 ? [new Blob([new Uint8Array(4_000_000)]), new Blob([new Uint8Array(4_000_000)])] : [new Blob([new Uint8Array(1_000)])],
    );
    const { deps, store } = setup({ exportImages });
    await act(() => store.export({ size: 'custom', customMb: 5, ocr: false, format: 'jpg' }));
    expect(exportImages.mock.calls.map((c) => c[3].compress)).toEqual([1, 2]);
    expect(vi.mocked(deps.download)).toHaveBeenCalledTimes(1);
  });

  it('JPG chosen: the tiles are picture qualities (Najlepsza / Średnia / Mała), the own limit is for all together', () => {
    setup();
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: 'JPG' }));
    const group = screen.getByRole('group', { name: strings.jpgQuality });
    const names = [...group.querySelectorAll('button strong')].map((e) => e.textContent);
    expect(names).toEqual([strings.sizeBest, strings.jpgMid, strings.jpgSmall, strings.sizeCustom]);
    fireEvent.click(within(group).getByRole('button', { name: new RegExp(`^${strings.sizeCustom}`) }));
    expect(group.textContent).toContain(strings.jpgCustomTogether(2));
    fireEvent.click(screen.getByRole('button', { name: 'PDF' }));
    expect(screen.getByRole('group', { name: strings.fileSize })).toBeTruthy();
  });

  it('after saving pictures (JPG), "Zapisz PDF" opens with PDF chosen again', async () => {
    const { store } = setup();
    await act(() => store.export({ size: 'best', ocr: false, format: 'jpg' }));
    fireEvent.click(saveButton());
    const format = screen.getByRole('group', { name: strings.format });
    expect(within(format).getByRole('button', { name: 'PDF' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('the sheet closes without saving', () => {
    const { deps } = setup();
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    expect(screen.queryByRole('group', { name: strings.fileSize })).toBeNull();
    expect(deps.exportPdf).not.toHaveBeenCalled();
  });

  it('after saving the notice shows the file size', async () => {
    setup({ exportPdf: vi.fn(async () => new Uint8Array(1_200_000)) });
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(screen.getByText(/1,2 MB/)).toBeTruthy());
  });

  it('a running export can be cancelled', async () => {
    let signal: AbortSignal | undefined;
    setup({
      exportPdf: vi.fn((_d, _s, _p, opts) => {
        signal = opts.signal;
        return new Promise<Uint8Array>((_, reject) =>
          opts.signal.addEventListener('abort', () => reject(new DOMException('x', 'AbortError'))),
        );
      }),
    });
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: strings.cancel })));
    expect(signal!.aborted).toBe(true);
    await waitFor(() => expect(saveButton()).toBeTruthy());
    expect(screen.queryByText(strings.exportError)).toBeNull();
  });
});

describe('searchable text', () => {
  it('passes an OCR engine to the export and shows the OCR progress', async () => {
    const engine = { textLayer: vi.fn(), dispose: vi.fn(async () => {}) };
    let report: ((d: number, t: number) => void) | undefined;
    let finish: (b: Uint8Array) => void = () => {};
    const { deps } = setup({
      createOcr: vi.fn(async () => engine),
      exportPdf: vi.fn((_d, _s, onProgress) => {
        report = onProgress;
        return new Promise<Uint8Array>((r) => (finish = r));
      }),
    });
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('switch', { name: strings.searchableText }));
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.exportPdf).toHaveBeenCalled());
    expect(vi.mocked(deps.exportPdf).mock.calls[0][3]).toMatchObject({ ocr: engine });
    act(() => report!(1, 2));
    expect(screen.getByRole('button', { name: strings.ocrProgress(1, 2) })).toBeTruthy();
    await act(async () => finish(new Uint8Array([1])));
  });

  it('when OCR cannot start (offline, first German use) the file is still saved and the user is told', async () => {
    const { store, deps } = setup({
      createOcr: vi.fn(async () => {
        throw new Error('offline');
      }),
    });
    await act(() => store.export({ size: 'best', ocr: true, format: 'pdf' }));
    expect(deps.download).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.exportPdf).mock.calls[0][3]).toMatchObject({ ocr: null });
    expect(store.getState().notice).toContain(strings.ocrUnavailable);
  });
});

describe('OCR that never answers', () => {
  it('OCR that never starts: Anuluj stops the saving at once (nothing saved, no error, the app usable)', async () => {
    const { store, deps } = setup({ createOcr: vi.fn(() => new Promise<never>(() => {})) });
    let done = false;
    const run = store.export({ size: 'best', ocr: true, format: 'pdf' }).then(() => (done = true));
    await waitFor(() => expect(store.getState().busy).not.toBeNull());
    act(() => store.cancelExport());
    await act(() => run);
    expect(done).toBe(true);
    expect(store.getState().busy).toBeNull();
    expect(store.getState().error).toBeNull();
    expect(deps.download).not.toHaveBeenCalled();
  });

  it('OCR that never starts: after a while the file is saved without the text, and the user is told', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { store, deps } = setup({ createOcr: vi.fn(() => new Promise<never>(() => {})) });
      const run = store.export({ size: 'best', ocr: true, format: 'pdf' });
      await act(async () => void (await vi.advanceTimersByTimeAsync(61_000)));
      await act(() => run);
      expect(deps.download).toHaveBeenCalledTimes(1);
      expect(vi.mocked(deps.exportPdf).mock.calls[0][3]).toMatchObject({ ocr: null });
      expect(store.getState().notice).toContain(strings.ocrUnavailable);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('formatSize', () => {
  it('MB with one decimal, kB below 1 MB, in the language format', () => {
    expect(formatSize(1_200_000, 'pl')).toBe('1,2 MB');
    expect(formatSize(1_200_000, 'en')).toBe('1.2 MB');
    expect(formatSize(420_000, 'pl')).toBe('420 kB');
  });
});

describe('save sheet: name, chosen pages, JPG', () => {
  it('the file name can be changed before saving', async () => {
    const { deps } = setup();
    fireEvent.click(saveButton());
    const name = screen.getByRole('textbox', { name: strings.fileName }) as HTMLInputElement;
    expect(name.value).toBe('skan');
    fireEvent.change(name, { target: { value: 'Umowa najmu' } });
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    expect(vi.mocked(deps.download).mock.calls[0][0].name).toBe('Umowa najmu.pdf');
  });

  it('select mode: "Osobny PDF" saves only the chosen pages as their own file', async () => {
    const { deps, store } = setup();
    act(() => {
      store.toggleSelecting();
      store.toggleSelected('p2');
    });
    fireEvent.click(screen.getByRole('button', { name: strings.selectToPdf }));
    expect(screen.getByText(strings.pageLookCount(1))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.exportPdf).toHaveBeenCalled());
    const doc = vi.mocked(deps.exportPdf).mock.calls[0][0];
    expect(doc.pages.map((p) => p.id)).toEqual(['p2']);
  });

  it('JPG: every page becomes a picture, named after the file', async () => {
    const exportImages = vi.fn(async () => [new Blob(['a']), new Blob(['b'])]);
    const { deps } = setup({ exportImages });
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: 'JPG' }));
    fireEvent.change(screen.getByRole('textbox', { name: strings.fileName }), { target: { value: 'Faktura' } });
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.download).toHaveBeenCalledTimes(2));
    expect(deps.exportPdf).not.toHaveBeenCalled();
    expect(vi.mocked(deps.download).mock.calls.map(([f]) => f.name)).toEqual(['Faktura 1.jpg', 'Faktura 2.jpg']);
    expect(vi.mocked(deps.download).mock.calls[0][0].type).toBe('image/jpeg');
  });
});

describe('save sheet: pages, one file per page, password, send', () => {
  it('"Strony" → Wpisz: only the typed pages are saved; a wrong range blocks saving', async () => {
    const { deps } = setup();
    fireEvent.click(saveButton());
    expect(screen.getByRole('button', { name: strings.pagesAll }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: strings.pagesType }));
    const pages = screen.getByRole('textbox', { name: strings.pagesField });
    fireEvent.change(pages, { target: { value: '9' } });
    // the example fits this 2-page document, so following it works
    expect(screen.getByText(strings.pagesInvalid(2, '2, 1'))).toBeTruthy();
    expect(pages.getAttribute('placeholder')).toBe(strings.pagesTypePlaceholder('2, 1'));
    expect((screen.getByRole('button', { name: strings.saveConfirm }) as HTMLButtonElement).disabled).toBe(true);
    // folding "Więcej opcji" does not hide why saving is blocked
    fireEvent.click(screen.getByRole('button', { name: strings.moreSaveOptions }));
    expect(screen.getByText(strings.pagesInvalid(2, '2, 1'))).toBeTruthy();
    expect(screen.getByRole('textbox', { name: strings.pagesField })).toBe(pages);
    fireEvent.change(pages, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: strings.saveCount(1) }));
    await waitFor(() => expect(deps.exportPdf).toHaveBeenCalled());
    expect(vi.mocked(deps.exportPdf).mock.calls[0][0].pages.map((p) => p.id)).toEqual(['p2']);
  });

  it('"Strony" → Zakres: od 3 do 5 of 10 saves pages 3–5, the button says how many; a wrong range blocks saving', async () => {
    const deps = fakeDeps({ shareFirst: false, storage: memoryStorage() });
    const store = createAppStore(deps);
    store.load(docWithFlags(10), [source]);
    render(<App store={store} />);
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: strings.pagesRange }));
    const from = screen.getByRole('spinbutton', { name: strings.pagesFrom });
    const to = screen.getByRole('spinbutton', { name: strings.pagesTo });
    expect((from as HTMLInputElement).value).toBe('1');
    expect((to as HTMLInputElement).value).toBe('10');
    fireEvent.change(from, { target: { value: '6' } });
    fireEvent.change(to, { target: { value: '3' } });
    expect(screen.getByText(strings.pagesRangeInvalid(10))).toBeTruthy();
    expect((screen.getByRole('button', { name: strings.saveConfirm }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(from, { target: { value: '3' } });
    fireEvent.change(to, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: strings.saveCount(3) }));
    await waitFor(() => expect(deps.exportPdf).toHaveBeenCalled());
    expect(vi.mocked(deps.exportPdf).mock.calls[0][0].pages.map((p) => p.id)).toEqual(['p3', 'p4', 'p5']);
  });

  it('"Każda strona osobno": one PDF per page, numbered', async () => {
    const { deps } = setup();
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('switch', { name: strings.splitPages }));
    fireEvent.change(screen.getByRole('textbox', { name: strings.fileName }), { target: { value: 'Umowa' } });
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.download).toHaveBeenCalledTimes(2));
    expect(vi.mocked(deps.exportPdf).mock.calls.map(([d]) => d.pages.map((p) => p.id))).toEqual([['p1'], ['p2']]);
    expect(vi.mocked(deps.download).mock.calls.map(([f]) => f.name)).toEqual(['Umowa 1.pdf', 'Umowa 2.pdf']);
  });

  it('password: the PDF is locked with the typed password; an empty password blocks saving; it is not remembered', async () => {
    const encryptPdf = vi.fn(async () => new Uint8Array([7, 7]));
    const { deps } = setup({ encryptPdf });
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('switch', { name: strings.passwordSwitch }));
    expect((screen.getByRole('button', { name: strings.saveConfirm }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(strings.passwordField), { target: { value: 'tajne1' } });
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    expect(encryptPdf).toHaveBeenCalledWith(new Uint8Array([1]), 'tajne1');
    expect(vi.mocked(deps.download).mock.calls[0][0].size).toBe(2);

    fireEvent.click(saveButton());
    expect(screen.getByRole('switch', { name: strings.passwordSwitch }).getAttribute('aria-checked')).toBe('false');
    expect(JSON.stringify(deps.storage)).not.toContain('tajne1');
  });

  it('"Wyślij": after building, one tap opens the phone\'s share menu', async () => {
    const { deps } = setup({ canShareFiles: true });
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: strings.sendConfirm }));
    const send = await screen.findByRole('button', { name: strings.sendNow });
    expect(deps.download).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(send));
    expect(deps.share).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.share).mock.calls[0][0]).toMatchObject({ name: 'skan.pdf' });
  });

  it('no "Wyślij" where the browser cannot share files', () => {
    setup({ canShareFiles: false });
    fireEvent.click(saveButton());
    expect(screen.queryByRole('button', { name: strings.sendConfirm })).toBeNull();
  });
});

describe('save sheet: watermark', () => {
  it('"Znak wodny": the typed text and today’s date go on every page; an empty text blocks saving', async () => {
    const { deps } = setup();
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('switch', { name: strings.watermarkSwitch }));
    expect((screen.getByRole('button', { name: strings.saveConfirm }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox', { name: strings.watermarkField }), { target: { value: 'Kopia dla banku' } });
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    const opts = vi.mocked(deps.exportPdf).mock.calls[0][3];
    expect(opts.watermark).toEqual({
      line: `Kopia dla banku – ${new Date().toLocaleDateString('pl')}`,
      style: 'diagonal',
      color: 'gray',
      strength: 2,
    });
  });

  it('"Znak wodny" looks: tiles, red, strong, without the date; a ready text in one tap; the look is kept for next time', async () => {
    const { deps } = setup();
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('switch', { name: strings.watermarkSwitch }));
    fireEvent.click(screen.getByRole('button', { name: 'KOPIA' }));
    fireEvent.click(screen.getByRole('button', { name: strings.wmTiled }));
    fireEvent.click(screen.getByRole('button', { name: strings.wmRed }));
    fireEvent.click(screen.getByRole('button', { name: strings.wmStrengths[3] }));
    fireEvent.click(screen.getByRole('checkbox', { name: strings.wmDate }));
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    expect(vi.mocked(deps.exportPdf).mock.calls[0][3].watermark).toEqual({ line: 'KOPIA', style: 'tiled', color: 'red', strength: 3 });
    expect(JSON.parse(localStorage.getItem('duckfix-watermark')!)).toEqual({ style: 'tiled', color: 'red', strength: 3, date: false });
  });

  it('works for JPG too', async () => {
    const { deps } = setup();
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: 'JPG' }));
    fireEvent.click(screen.getByRole('switch', { name: strings.watermarkSwitch }));
    fireEvent.change(screen.getByRole('textbox', { name: strings.watermarkField }), { target: { value: 'Tylko dla ZUS' } });
    fireEvent.click(screen.getByRole('button', { name: strings.saveConfirm }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    expect(vi.mocked(deps.exportImages).mock.calls[0][3].watermark?.line).toMatch(/^Tylko dla ZUS – /);
  });
});

describe('Więcej opcji', () => {
  beforeEach(() => localStorage.clear());
  const openSave = () => fireEvent.click(screen.getByRole('button', { name: strings.save }));

  it('by default: name, PDF/JPG and size on top; the rest under "Więcej opcji", folded; opening it is remembered', () => {
    setup();
    openSave();
    expect(screen.getByRole('group', { name: strings.format })).toBeTruthy();
    expect(screen.getByRole('group', { name: strings.fileSize })).toBeTruthy();
    const more = screen.getByRole('button', { name: strings.moreSaveOptions });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('switch', { name: strings.passwordSwitch })).toBeNull();
    fireEvent.click(more);
    expect(screen.getByRole('group', { name: strings.pagesField })).toBeTruthy();
    expect(screen.getByRole('switch', { name: strings.searchableText })).toBeTruthy();
    expect(screen.getByRole('switch', { name: strings.splitPages })).toBeTruthy();
    expect(screen.getByRole('switch', { name: strings.watermarkSwitch })).toBeTruthy();
    expect(screen.getByRole('switch', { name: strings.passwordSwitch })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.cancel }));
    openSave();
    expect(screen.getByRole('button', { name: strings.moreSaveOptions }).getAttribute('aria-expanded')).toBe('true');
  });

  it('folded with something on inside: it says what ("Znak wodny"), unfolded it does not', () => {
    setup();
    openSave();
    const more = () => document.querySelector('.save-more') as HTMLElement;
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('switch', { name: strings.watermarkSwitch }));
    expect(more().textContent).not.toContain(strings.watermarkSwitch);
    fireEvent.click(more());
    expect(more().textContent).toContain(strings.watermarkSwitch);
    expect(more().classList.contains('has-on')).toBe(true);
  });

  it('the top shows the first page and how many pages are saved; "Własny limit" shows its MB only when chosen', () => {
    setup();
    openSave();
    const sheet = screen.getByRole('dialog', { name: strings.saveOptions });
    expect(sheet.querySelector('.save-head .save-thumb')).toBeTruthy();
    expect(sheet.querySelector('.save-head')!.textContent).toContain(strings.pagesN(2));
    const custom = screen.getByRole('button', { name: new RegExp(`^${strings.sizeCustom}`) });
    expect(custom.textContent).toContain(strings.sizeCustomPick);
    fireEvent.click(custom);
    expect(custom.textContent).toMatch(/MB/);
    expect(sheet.querySelector('.save-actions')).toBeTruthy();
  });

  it('each size says how sharp it stays (bars: 4, 3, 2, none for Własny limit); the chosen one sits on the sliding card', () => {
    setup();
    openSave();
    const tiles = [...screen.getByRole('group', { name: strings.fileSize }).querySelectorAll('button')];
    expect(tiles.map((b) => b.querySelectorAll('.size-sharp b.on').length)).toEqual([4, 3, 2, 0]);
    expect(document.querySelector('.size-options .size-pill')).toBeTruthy();
    fireEvent.click(tiles[2]);
    expect(tiles[2].getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelectorAll('.size-options .size-pill')).toHaveLength(1);
  });

  it('something on inside (the remembered searchable text): "Więcej opcji" opens by itself', () => {
    setup({ storage: { getItem: () => JSON.stringify({ size: 'best', ocr: true, format: 'pdf' }), setItem: () => {} } });
    openSave();
    expect(screen.getByRole('switch', { name: strings.searchableText }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('saving the same file twice', () => {
  beforeEach(() => localStorage.clear());

  it('the second download gets " (2)" in its name, so the phone does not ask "Download again?" and silently drop it', async () => {
    const storage = memoryStorage();
    const deps = fakeDeps({ shareFirst: false, storage });
    const store = createAppStore(deps);
    store.load(docWithFlags(2), [source]);
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }, { name: 'Faktura' }));
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }, { name: 'Faktura' }));
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }, { name: 'Faktura' }));
    expect(vi.mocked(deps.download).mock.calls.map(([f]) => f.name)).toEqual(['Faktura.pdf', 'Faktura (2).pdf', 'Faktura (3).pdf']);
    expect(store.getState().notice).toContain('Faktura (3).pdf');
    // remembered after the app is opened again
    const again = createAppStore(fakeDeps({ shareFirst: false, storage, download: deps.download }));
    again.load(docWithFlags(1), [source]);
    await act(() => again.export({ size: 'best', ocr: false, format: 'jpg' }, { name: 'Faktura' }));
    await act(() => again.export({ size: 'best', ocr: false, format: 'jpg' }, { name: 'Faktura' }));
    expect(vi.mocked(deps.download).mock.calls.at(-1)![0].name).toBe('Faktura (2).jpg');
  });
});

describe('PDF tools in the save sheet: only their part of it', () => {
  const sheet = () => screen.getByRole('dialog', { name: /./ });
  // the tools open on the 1-byte fixture (a file already small)
  const open = (tool: 'compress' | 'encrypt' | 'split' | 'convert', over = {}) => {
    const r = setup(over, source);
    act(() => r.store.runTool(tool));
    return r;
  };

  it('Kompresuj: its title, the size now, the sizes with "Własny limit", one button; nothing else', async () => {
    const { deps } = open('compress');
    expect(sheet().getAttribute('aria-label')).toBe(strings.compressTitle);
    expect(screen.getByText(strings.compressNow(formatSize(1)))).toBeTruthy(); // the source fixture is 1 byte
    expect(screen.queryByRole('switch', { name: strings.passwordSwitch })).toBeNull();
    expect(screen.queryByRole('button', { name: strings.moreSaveOptions })).toBeNull();
    expect(screen.queryByRole('group', { name: strings.format })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${strings.sizeCustom}`) }));
    fireEvent.change(screen.getByRole('spinbutton', { name: strings.sizeCustomField }), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: strings.compressGo }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    // the file (1 byte) already fits 3 MB: full quality first, its text kept (a bigger one would start a step smaller)
    expect(vi.mocked(deps.exportPdf).mock.calls[0][3]).toMatchObject({ compress: 0 });
  });

  it('Kompresuj on a file already small that comes out bigger: says it was already small, not "smaller"', async () => {
    const { deps, store } = open('compress', { exportPdf: vi.fn(async () => new Uint8Array(35_000)) });
    fireEvent.click(screen.getByRole('button', { name: strings.compressGo }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    expect(store.getState().noticeCard?.title).toBe(strings.compressedSameTitle);
    expect(store.getState().notice).toContain(strings.compressedSameNote);
  });

  it('Kompresuj: "Najlepsza jakość" (no compressing) is never what it starts with', () => {
    open('compress');
    const size = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
    expect(size(strings.sizeMail).getAttribute('aria-pressed')).toBe('true');
    expect(size(strings.sizeBest).getAttribute('aria-pressed')).toBe('false');
  });

  it('Kompresuj: afterwards it says how big the file was and is', async () => {
    const { deps, store } = open('compress', { exportPdf: vi.fn(async () => new Uint8Array(400)) });
    fireEvent.click(screen.getByRole('button', { name: strings.compressGo }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    expect(store.getState().notice).toContain(strings.compressedNotice('x', formatSize(1), formatSize(400)).split('„')[0]);
    expect(store.getState().notice).toContain(formatSize(400));
    expect(store.getState().tool).toBeNull();
    // under the note: the size from before to after, and a bar
    await waitFor(() => expect(document.querySelector('.size-meter')).toBeTruthy());
    expect(document.querySelector('.size-meter')!.getAttribute('aria-label')).toContain(formatSize(400));
    expect(document.querySelector('.size-meter-bar span')).toBeTruthy();
  });

  it('Zaszyfruj: the password field at once; no saving without a password; the password reaches the file', async () => {
    const { deps } = open('encrypt');
    expect(sheet().getAttribute('aria-label')).toBe(strings.encryptTitle);
    const go = screen.getByRole('button', { name: strings.encryptGo });
    expect((go as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(strings.passwordField), { target: { value: 'tajne' } });
    fireEvent.click(go);
    await waitFor(() => expect(deps.encryptPdf).toHaveBeenCalled());
    expect(vi.mocked(deps.encryptPdf).mock.calls[0][1]).toBe('tajne');
  });

  it('Podziel: the parts chosen on the Podziel screen, the name without "(poprawiony)", one file per part', async () => {
    const { deps, store } = open('split');
    expect(screen.queryByRole('dialog', { name: strings.splitTitle })).toBeNull(); // the Podziel screen comes first
    act(() => store.splitInto([['p1'], ['p2']]));
    expect(sheet().getAttribute('aria-label')).toBe(strings.splitTitle);
    expect((screen.getByLabelText(strings.fileName) as HTMLInputElement).value).toBe('skan');
    expect(screen.getByText(strings.splitSummary(2, '1, 2'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.splitGo }));
    await waitFor(() => expect(deps.download).toHaveBeenCalledTimes(2));
    expect(vi.mocked(deps.download).mock.calls.map((c) => c[0].name)).toEqual(['skan 1.pdf', 'skan 2.pdf']);
  });

  it('Konwertuj of a PDF is "Zapisz jako JPG": pictures only, no PDF / JPG choice', async () => {
    const { deps } = open('convert');
    expect(sheet().getAttribute('aria-label')).toBe(strings.toolToJpg);
    expect(screen.queryByRole('button', { name: strings.convertToPdf })).toBeNull();
    expect(screen.getByText(strings.convertJpgHint)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.toJpgGo }));
    await waitFor(() => expect(deps.exportImages).toHaveBeenCalled());
  });

  it('Konwertuj of photos still offers both: pictures become a PDF, or stay pictures', () => {
    const { store } = setup({}, { ...source, type: 'image' as const, name: 'zdjecie.jpg' });
    act(() => store.runTool('convert'));
    expect(sheet().getAttribute('aria-label')).toBe(strings.convertTitle);
    expect(screen.getByRole('button', { name: strings.convertToPdf }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: strings.convertGo })).toBeTruthy();
  });

  it('no tool: the sheet is as before (all its parts), with "Własny limit" among the sizes', () => {
    setup();
    fireEvent.click(saveButton());
    expect(sheet().getAttribute('aria-label')).toBe(strings.saveOptions);
    expect(screen.getByRole('group', { name: strings.format })).toBeTruthy();
    expect(screen.getByRole('switch', { name: strings.passwordSwitch })).toBeTruthy();
    expect(screen.getByRole('button', { name: new RegExp(`^${strings.sizeCustom}`) })).toBeTruthy();
  });
});

describe('PDF tools leave the usual save choices alone', () => {
  it('Konwertuj → JPG does not make the next usual save a JPG', async () => {
    const { deps, store } = setup();
    act(() => store.runTool('convert'));
    fireEvent.click(screen.getByRole('button', { name: strings.toJpgGo }));
    await waitFor(() => expect(deps.exportImages).toHaveBeenCalled());
    expect(store.getState().exportOptions.format).toBe('pdf');
    fireEvent.click(saveButton());
    expect(screen.getByRole('button', { name: 'PDF' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('after saving: the "Zapisano" sheet', () => {
  it('shows the name, size, pages and where; Otwórz opens the file; Gotowe closes it', async () => {
    const { store } = setup();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    if (!URL.createObjectURL) (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:x';
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }, { name: 'Faktura' }));
    const sheet = screen.getByRole('dialog', { name: strings.savedTitle });
    expect(sheet.textContent).toContain('Faktura.pdf');
    expect(sheet.textContent).toContain(strings.pagesN(2));
    expect(sheet.textContent).toContain(strings.savedWhere);
    expect(sheet.textContent).toMatch(/\d+(,\d+)? (B|kB|MB)/);
    fireEvent.click(within(sheet).getByRole('button', { name: strings.noteOpen }));
    expect(open).toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: strings.savedDone }));
    expect(screen.queryByRole('dialog', { name: strings.savedTitle })).toBeNull();
    expect(store.getState().notice).toBeNull();
  });

  it('a PDF: a link to sign it with podpis zaufany on gov.pl, in a new tab; not for JPG', async () => {
    const { store } = setup();
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }));
    const link = within(screen.getByRole('dialog', { name: strings.savedTitle })).getByRole('link', {
      name: new RegExp(strings.trustedSign),
    });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/www\.gov\.pl\//);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    fireEvent.click(screen.getByRole('button', { name: strings.savedDone }));
    await act(() => store.export({ size: 'best', ocr: false, format: 'jpg' }));
    expect(
      within(screen.getByRole('dialog', { name: strings.savedTitle })).queryByRole('link', { name: new RegExp(strings.trustedSign) }),
    ).toBeNull();
  });

  it('"Zapisz inaczej" closes it and opens the save options again', async () => {
    const { store } = setup();
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }));
    fireEvent.click(screen.getByRole('button', { name: strings.saveAgain }));
    expect(screen.queryByRole('dialog', { name: strings.savedTitle })).toBeNull();
    expect(screen.getByRole('dialog', { name: strings.saveOptions })).toBeTruthy();
  });

  it('it does not go away by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { store } = setup();
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }));
    act(() => vi.advanceTimersByTime(15000));
    vi.useRealTimers();
    expect(screen.getByRole('dialog', { name: strings.savedTitle })).toBeTruthy();
  });

  it('a smaller size that made the file smaller: it shows before → after; at full quality only the size', async () => {
    const { store } = setup();
    await act(() => store.export({ size: 'office', ocr: false, format: 'pdf' }));
    let sheet = screen.getByRole('dialog', { name: strings.savedTitle });
    expect(sheet.querySelector('.size-meter')!.getAttribute('aria-label')).toMatch(/^6(,0)? MB → /);
    fireEvent.click(within(sheet).getByRole('button', { name: strings.savedDone }));
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }));
    sheet = screen.getByRole('dialog', { name: strings.savedTitle });
    expect(sheet.querySelector('.size-meter')).toBeNull();
  });

  it('a file that stayed too big is still a warning note, not "Zapisano"', async () => {
    const { store } = setup();
    await act(() => store.export({ size: 'custom', customMb: 0.000001, ocr: false, format: 'pdf' }));
    expect(screen.queryByRole('dialog', { name: strings.savedTitle })).toBeNull();
    expect(screen.getByRole('status', { name: strings.tooBigTitle })).toBeTruthy();
  });

  it('iPhone: after the share menu a short "Gotowe"', async () => {
    const deps = fakeDeps({ shareFirst: true, storage: memoryStorage(), share: vi.fn(async () => 'shared' as const) });
    const store = createAppStore(deps);
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }));
    await act(() => store.shareExport());
    expect(screen.getByRole('status', { name: strings.sharedTitle }).textContent).toContain(strings.sharedDetail);
  });

  it('iPhone: the "Gotowe" after sharing a PDF links to podpis zaufany on gov.pl and stays longer; a JPG does not', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const deps = fakeDeps({ shareFirst: true, storage: memoryStorage(), share: vi.fn(async () => 'shared' as const) });
    const store = createAppStore(deps);
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    await act(() => store.export({ size: 'best', ocr: false, format: 'pdf' }));
    await act(() => store.shareExport());
    const link = within(screen.getByRole('status', { name: strings.sharedTitle })).getByRole('link', {
      name: new RegExp(strings.trustedSign),
    });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/www\.gov\.pl\//);
    expect(link.getAttribute('target')).toBe('_blank');
    act(() => vi.advanceTimersByTime(9000));
    expect(screen.getByRole('status', { name: strings.sharedTitle })).toBeTruthy();
    act(() => vi.advanceTimersByTime(20000));
    vi.useRealTimers();
    expect(screen.queryByRole('status', { name: strings.sharedTitle })).toBeNull();
    await act(() => store.export({ size: 'best', ocr: false, format: 'jpg' }));
    await act(() => store.shareExport());
    expect(within(screen.getByRole('status', { name: strings.sharedTitle })).queryByRole('link')).toBeNull();
  });
});

describe('saving: the main button fills as the pages are done', () => {
  it('half of the pages done: the button is half filled; before the first, a light runs over it', async () => {
    let finish: (b: Uint8Array) => void = () => {};
    let report: (done: number) => void = () => {};
    const exportPdf = vi.fn(
      (_d: unknown, _s: unknown, progress: (done: number) => void) =>
        new Promise<Uint8Array>((r) => {
          report = progress;
          finish = r;
        }),
    );
    const { store } = setup({ exportPdf });
    let saving!: Promise<void>;
    act(() => {
      saving = store.export({ size: 'best', ocr: false, format: 'pdf' });
    });
    const btn = () => document.querySelector('.action-bar .btn-primary') as HTMLElement;
    await waitFor(() => expect(btn().classList.contains('progressing')).toBe(true));
    expect(btn().classList.contains('waiting')).toBe(true);
    act(() => report(1));
    await waitFor(() => expect(btn().style.getPropertyValue('--progress')).toBe('50%'));
    await act(async () => {
      finish(new Uint8Array(10));
      await saving;
    });
  });
});

describe('a document from a signed PDF', () => {
  it('the save options say the new file will not carry the signature', () => {
    setup({}, { ...bigSource, signed: true });
    fireEvent.click(saveButton());
    expect(screen.getByRole('dialog', { name: strings.saveOptions }).textContent).toContain(strings.signedSaveNote);
  });

  it('an unsigned one says nothing about it', () => {
    setup();
    fireEvent.click(saveButton());
    expect(screen.getByRole('dialog', { name: strings.saveOptions }).textContent).not.toContain(strings.signedSaveNote);
  });
});
