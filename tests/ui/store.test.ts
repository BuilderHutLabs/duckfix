import { vi } from 'vitest';
import { createAppStore, mergeAnalysis } from '../../src/ui/store';
import type { PageAnalysis } from '../../src/pipeline/analyze';
import type { StoreDeps } from '../../src/ui/store';
import { docWithFlags, fakeDeps, page, source } from './fixtures';
import { strings } from '../../src/ui/strings';

const result = (pageId: string, over: Partial<PageAnalysis> = {}): PageAnalysis => ({
  pageId,
  rotation: 180,
  skewDeg: 1.2,
  flags: ['check-orientation'],
  confidence: 1,
  ms: 1,
  ...over,
});

/** analyzePages fake that hands its onResult/signal to the test. */
function controllableAnalysis() {
  const ctl: {
    onResult?: (a: PageAnalysis) => void;
    signal?: AbortSignal;
    finish?: () => void;
  } = {};
  const analyzePages: StoreDeps['analyzePages'] = vi.fn(
    (_pages, _deps, onResult, opts) =>
      new Promise<void>((resolve) => {
        ctl.onResult = onResult;
        ctl.signal = opts.signal;
        ctl.finish = resolve;
      }),
  );
  return { ctl, analyzePages };
}

const unanalyzed = (id: string) => page(id, { analyzed: false, autoRotation: null });
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('mergeAnalysis', () => {
  it('applies the result to an untouched page', () => {
    const d = mergeAnalysis({ pages: [unanalyzed('a')] }, result('a'));
    expect(d.pages[0]).toMatchObject({
      rotation: 180,
      autoRotation: 180,
      skewDeg: 1.2,
      flags: ['check-orientation'],
      analyzed: true,
    });
  });

  it('keeps a rotation the user set before the result arrived and drops check-orientation', () => {
    const d = mergeAnalysis({ pages: [{ ...unanalyzed('a'), rotation: 90 }] }, result('a', { flags: ['check-orientation', 'low-text'] }));
    expect(d.pages[0]).toMatchObject({ rotation: 90, autoRotation: 180, skewDeg: 1.2, analyzed: true });
    expect(d.pages[0].flags).toEqual(['low-text']);
  });

  it('returns the same doc when the page is missing or already analyzed', () => {
    const doc = { pages: [page('a')] };
    expect(mergeAnalysis(doc, result('a'))).toBe(doc);
    expect(mergeAnalysis(doc, result('zzz'))).toBe(doc);
  });
});

describe('app store', () => {
  it('open: imports, shows the grid at once and analyzes with the agreed options', async () => {
    const { ctl, analyzePages } = controllableAnalysis();
    const deps = fakeDeps({ analyzePages });
    const store = createAppStore(deps);
    await store.open([new File(['x'], 'skan.pdf')]);
    await flush();
    expect(store.getState().phase).toBe('analyzing');
    expect(store.getState().doc.pages).toHaveLength(1);
    expect(store.getState().progress).toEqual({ done: 0, total: 1 });
    expect(vi.mocked(analyzePages).mock.calls[0][3]).toMatchObject({ concurrency: 2, maxSide: 2000, deskew: true });

    ctl.onResult!(result('n1', { rotation: 90, flags: [] }));
    expect(store.getState().doc.pages[0].rotation).toBe(90);
    expect(store.getState().progress).toEqual({ done: 1, total: 1 });
    expect(store.getState().canUndo).toBe(false); // analysis is not a user action

    ctl.finish!();
    await flush();
    expect(store.getState().phase).toBe('review');
  });

  it('creates the detector once and reuses it across documents', async () => {
    const deps = fakeDeps();
    const store = createAppStore(deps);
    await store.open([new File(['x'], 'a.pdf')]);
    await flush();
    store.goHome();
    await store.open([new File(['x'], 'b.pdf')]);
    await flush();
    expect(deps.createDetector).toHaveBeenCalledTimes(1);
    expect(deps.analyzePages).toHaveBeenCalledTimes(2);
  });

  it('analysis results survive undo of a user action made before they arrived', async () => {
    const { ctl, analyzePages } = controllableAnalysis();
    const store = createAppStore(fakeDeps({ analyzePages }));
    store.load({ pages: [unanalyzed('a'), unanalyzed('b')] }, [source]);
    await flush();
    store.rotate(['a'], 90);
    ctl.onResult!(result('a')); // user-rotated: rotation kept
    ctl.onResult!(result('b', { rotation: 270 }));
    expect(store.getState().doc.pages.map((p) => p.rotation)).toEqual([90, 270]);
    store.undo();
    // before the user's tap, page a takes the detected rotation; b keeps its result
    expect(store.getState().doc.pages.map((p) => [p.rotation, p.analyzed])).toEqual([
      [180, true],
      [270, true],
    ]);
    expect(store.getState().canUndo).toBe(false);
  });

  it('goHome aborts the analysis and ignores late results', async () => {
    const { ctl, analyzePages } = controllableAnalysis();
    const deps = fakeDeps({ analyzePages });
    const store = createAppStore(deps);
    store.load({ pages: [unanalyzed('a')] }, [source]);
    await flush();
    store.goHome();
    expect(ctl.signal!.aborted).toBe(true);
    expect(deps.forgetPdf).toHaveBeenCalledWith('f1');
    ctl.onResult!(result('a'));
    expect(store.getState().phase).toBe('home');
    expect(store.getState().doc.pages).toEqual([]);
  });

  it('detector failure: Polish message, grid stays usable', async () => {
    const store = createAppStore(fakeDeps({ createDetector: vi.fn(async () => Promise.reject(new Error('wasm'))) }));
    store.load({ pages: [unanalyzed('a')] }, [source]);
    await flush();
    await flush();
    expect(store.getState().phase).toBe('review');
    expect(store.getState().error).toBe('Automatyczne obracanie nie zadziałało. Możesz obracać strony ręcznie.');
  });

  it('toggling "show only flagged" clears the selection so hidden pages cannot be removed', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(3, { 0: ['check-orientation'] }), [source]);
    store.toggleSelecting();
    store.toggleSelected('p2');
    store.setFilterFlagged(true);
    expect(store.getState().selection.size).toBe(0);
    store.remove(store.getState().selection);
    expect(store.getState().doc.pages).toHaveLength(3);
  });

  it('move validates indices and moveById maps ids', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(3), [source]);
    store.move(0, 5);
    store.move(-1, 0);
    store.move(1, 1);
    expect(store.getState().canUndo).toBe(false);
    store.moveById('p1', 'p3');
    expect(store.getState().doc.pages.map((p) => p.id)).toEqual(['p2', 'p3', 'p1']);
    store.moveById('p1', 'nope');
    expect(store.getState().doc.pages.map((p) => p.id)).toEqual(['p2', 'p3', 'p1']);
  });

  it('insertAt imports, inserts at the index and analyzes the new pages', async () => {
    const deps = fakeDeps();
    const store = createAppStore(deps);
    store.load(docWithFlags(2), [source]);
    await store.insertAt(1, [new File(['x'], 'b.jpg')]);
    await flush();
    expect(store.getState().doc.pages.map((p) => p.id)).toEqual(['p1', 'n1', 'p2']);
    expect(vi.mocked(deps.analyzePages).mock.calls[0][0].map((p) => p.id)).toEqual(['n1']);
    store.undo();
    expect(store.getState().doc.pages.map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('export: builds the PDF with page progress, then waits for a fresh tap to share <first source>.pdf (same name as in the editor)', async () => {
    let report: ((done: number, total: number) => void) | undefined;
    let finish: (b: Uint8Array) => void = () => {};
    const exportPdf: StoreDeps['exportPdf'] = vi.fn((_doc, _sources, onProgress) => {
      report = onProgress;
      return new Promise<Uint8Array>((resolve) => (finish = resolve));
    });
    const deps = fakeDeps({ exportPdf, share: vi.fn(async () => 'shared' as const) });
    const store = createAppStore(deps);
    store.load(docWithFlags(2), [source]);
    const done = store.export();
    expect(store.getState().busy).toBe('exporting');
    expect(deps.exportPdf).toHaveBeenCalledWith(
      store.getState().doc,
      new Map([['f1', source]]),
      expect.any(Function),
      expect.objectContaining({ compress: 0, ocr: null }),
    );
    report!(1, 2);
    expect(store.getState().exportProgress).toEqual({ done: 1, total: 2, ocr: false });
    finish(new Uint8Array([1]));
    await done;

    // the share sheet needs a fresh user activation: nothing is shared until the user taps again
    expect(deps.share).not.toHaveBeenCalled();
    expect(store.getState()).toMatchObject({ busy: null, exportProgress: null });
    const file = store.getState().exportReady as File;
    expect(file.name).toBe('skan.pdf');
    expect(file.type).toBe('application/pdf');

    await store.shareExport();
    expect(deps.share).toHaveBeenCalledWith(file);
    expect(store.getState().exportReady).toBeNull();
  });

  it('export on Windows/Android (no share-sheet preference) downloads the file straight away and says so', async () => {
    const deps = fakeDeps({ shareFirst: false, download: vi.fn() });
    const store = createAppStore(deps);
    store.load(docWithFlags(1), [source]);
    await store.export();
    expect(deps.share).not.toHaveBeenCalled();
    expect(deps.download).toHaveBeenCalledTimes(1);
    const file = vi.mocked(deps.download).mock.calls[0][0];
    expect(file.name).toBe('skan.pdf');
    expect(store.getState().exportReady).toBeNull();
    expect(store.getState().notice).toContain('skan.pdf');
    store.dismissNotice();
    expect(store.getState().notice).toBeNull();
  });

  it('a failed download shows the export error', async () => {
    const deps = fakeDeps({
      shareFirst: false,
      download: vi.fn(() => {
        throw new Error('x');
      }),
    });
    const store = createAppStore(deps);
    store.load(docWithFlags(1), [source]);
    await store.export();
    expect(store.getState().error).toBe('Nie udało się zapisać PDF. Spróbuj ponownie.');
  });

  it('a cancelled share keeps the file ready for another tap', async () => {
    const deps = fakeDeps({ share: vi.fn(async () => 'cancelled' as const) });
    const store = createAppStore(deps);
    store.load(docWithFlags(1), [source]);
    await store.export();
    await store.shareExport();
    expect(store.getState().exportReady).not.toBeNull();
  });

  it('an edit after export drops the stale ready file', async () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(2), [source]);
    await store.export();
    expect(store.getState().exportReady).not.toBeNull();
    store.rotate(['p1'], 90);
    expect(store.getState().exportReady).toBeNull();
  });

  it('a failed share shows the export error and keeps the file', async () => {
    const store = createAppStore(fakeDeps({ share: vi.fn(async () => Promise.reject(new Error('x'))) }));
    store.load(docWithFlags(1), [source]);
    await store.export();
    await store.shareExport();
    expect(store.getState().error).toBe('Nie udało się zapisać PDF. Spróbuj ponownie.');
    expect(store.getState().exportReady).not.toBeNull();
  });

  it('export failure shows a Polish message', async () => {
    const store = createAppStore(fakeDeps({ exportPdf: vi.fn(async () => Promise.reject(new Error('x'))) }));
    store.load(docWithFlags(1), [source]);
    await store.export();
    expect(store.getState().error).toBe('Nie udało się zapisać PDF. Spróbuj ponownie.');
  });

  it('a file left out at opening (cannot be read) is named in a warning; the rest is open', async () => {
    const deps = fakeDeps();
    vi.mocked(deps.importFiles).mockResolvedValueOnce({ sources: [source], pages: [page('n1')], skipped: ['zepsute.png'] });
    const store = createAppStore(deps);
    await store.open([new File(['x'], 'umowa.pdf'), new File(['y'], 'zepsute.png')]);
    expect(store.getState().phase).not.toBe('home');
    expect(store.getState().notice).toBe(strings.skippedFiles(1, 'zepsute.png'));
    expect(store.getState().noticeCard).toMatchObject({ kind: 'warn' });
  });

  it('a file with an electronic signature: a warning says changes are not signed; it opens anyway', async () => {
    const deps = fakeDeps();
    vi.mocked(deps.importFiles).mockResolvedValueOnce({ sources: [{ ...source, signed: true }], pages: [page('n1')], skipped: [] });
    const store = createAppStore(deps);
    await store.open([new File(['x'], 'umowa.pdf')]);
    expect(store.getState().phase).not.toBe('home');
    expect(store.getState().notice).toBe(strings.signedNotice);
    expect(store.getState().noticeCard).toMatchObject({ kind: 'warn', detail: strings.signedDetail });
  });

  it('a locked source file: the message names it and says how to open it, no "try again"', async () => {
    const { LockedPdfError } = await import('../../src/export/exportPdf');
    const store = createAppStore(fakeDeps({ exportPdf: vi.fn(async () => Promise.reject(new LockedPdfError('umowa.pdf'))) }));
    store.load(docWithFlags(1), [source]);
    await store.export();
    expect(store.getState().error).toBe(strings.exportLocked('umowa.pdf'));
    expect(store.getState().error).not.toMatch(/ponownie/);
  });

  it('deskew setting is read from and saved to storage; broken storage falls back to on', () => {
    const map = new Map<string, string>([['wduck.deskew', '0']]);
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    const store = createAppStore(fakeDeps({ storage }));
    expect(store.getState().deskew).toBe(false);
    store.setDeskew(true);
    expect(map.get('wduck.deskew')).toBe('1');

    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const s2 = createAppStore(fakeDeps({ storage: throwing }));
    expect(s2.getState().deskew).toBe(true);
    s2.setDeskew(false);
    expect(s2.getState().deskew).toBe(false);
  });
});

describe('PDF tools: one tool at a time', () => {
  it('a document opened without a tool never starts one', async () => {
    const store = createAppStore(fakeDeps());
    await store.open([new File(['x'], 'skan.pdf')], 'compress');
    store.closeSaveSheet();
    store.goHome();
    await store.open([new File(['x'], 'inny.pdf')]);
    expect(store.getState().tool).toBeNull();
    expect(store.getState().saveSheetOpen).toBe(false);
  });

  const opened = async () => {
    const store = createAppStore(fakeDeps());
    await store.open([new File(['x'], 'skan.pdf')]);
    return store;
  };

  it('Kompresuj, Zaszyfruj, Konwertuj open the save sheet with the tool set', async () => {
    for (const tool of ['compress', 'encrypt', 'convert'] as const) {
      const store = await opened();
      store.runTool(tool);
      expect(store.getState().tool).toBe(tool);
      expect(store.getState().saveSheetOpen).toBe(true);
      expect(store.getState().saveSheetIds).toBeNull();
    }
  });

  it('closing the save sheet ends the tool', async () => {
    const store = await opened();
    store.runTool('compress');
    store.closeSaveSheet();
    expect(store.getState().tool).toBeNull();
  });

  it('Usuń strony turns on picking pages; leaving it ends the tool', async () => {
    const store = await opened();
    store.runTool('delete');
    expect(store.getState().tool).toBe('delete');
    expect(store.getState().selecting).toBe(true);
    store.toggleSelecting();
    expect(store.getState().tool).toBeNull();
  });

  it('Kolejność stron is a mode of its own, ended by endTool', async () => {
    const store = await opened();
    store.runTool('reorder');
    expect(store.getState().tool).toBe('reorder');
    expect(store.getState().selecting).toBe(false);
    store.endTool();
    expect(store.getState().tool).toBeNull();
  });

  it('back to the start ends any tool', async () => {
    const store = await opened();
    store.runTool('reorder');
    store.goHome();
    expect(store.getState().tool).toBeNull();
  });

  it('a tool chosen on the start screen comes with its file and starts when it is open', async () => {
    const store = createAppStore(fakeDeps());
    await store.open([new File(['x'], 'skan.pdf')], 'compress');
    expect(store.getState().saveSheetOpen).toBe(true);
    expect(store.getState().tool).toBe('compress');
  });

  it('a tool chosen on the start screen, but the file does not open: the tool ends', async () => {
    const deps = fakeDeps();
    deps.importFiles = vi.fn(async () => {
      throw new Error('bad');
    });
    const store = createAppStore(deps);
    await store.open([new File(['x'], 'zly.pdf')], 'compress');
    expect(store.getState().tool).toBeNull();
    expect(store.getState().saveSheetOpen).toBe(false);
  });
});

describe('Popraw skan', () => {
  const deskewOff = () => {
    const map = new Map<string, string>([['wduck.deskew', '0']]);
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  };

  it('straightens the pages even when straightening is off in the settings', async () => {
    const { analyzePages } = controllableAnalysis();
    const store = createAppStore(fakeDeps({ analyzePages, storage: deskewOff() }));
    expect(store.getState().deskew).toBe(false);
    await store.open([new File(['x'], 'krzywy.pdf')], 'fix');
    await flush();
    expect(vi.mocked(analyzePages).mock.calls[0][3]).toMatchObject({ deskew: true });
    expect(store.getState().deskew).toBe(false); // the setting itself stays as it was
  });

  it('when the pages are done: says how many were fixed and offers saving', async () => {
    const { ctl, analyzePages } = controllableAnalysis();
    const deps = fakeDeps({
      analyzePages,
      importFiles: vi.fn(async () => ({ sources: [source], pages: [unanalyzed('a'), unanalyzed('b'), unanalyzed('c')] })),
    });
    const store = createAppStore(deps);
    await store.open([new File(['x'], 'krzywy.pdf')], 'fix');
    await flush();
    expect(store.getState().saveSheetOpen).toBe(false); // not before the pages are fixed
    ctl.onResult!(result('a', { rotation: 180, skewDeg: 0, flags: [] }));
    ctl.onResult!(result('b', { rotation: 0, skewDeg: 2.5, flags: [] }));
    ctl.onResult!(result('c', { rotation: 0, skewDeg: 0, flags: [] }));
    ctl.finish!();
    await flush();
    expect(store.getState().notice).toBe(strings.fixedNotice(2));
    expect(store.getState().saveSheetOpen).toBe(true);
    expect(store.getState().tool).toBeNull();
  });

  it('nothing to fix: says so', async () => {
    const { ctl, analyzePages } = controllableAnalysis();
    const deps = fakeDeps({ analyzePages, importFiles: vi.fn(async () => ({ sources: [source], pages: [unanalyzed('a')] })) });
    const store = createAppStore(deps);
    await store.open([new File(['x'], 'prosty.pdf')], 'fix');
    await flush();
    ctl.onResult!(result('a', { rotation: 0, skewDeg: 0.1, flags: [] }));
    ctl.finish!();
    await flush();
    expect(store.getState().notice).toBe(strings.fixedNone);
  });
});

describe('Popraw skan when the fixing fails', () => {
  it('says the error, not that nothing needed fixing', async () => {
    const analyzePages = vi.fn(async () => {
      throw new Error('broken');
    });
    const store = createAppStore(fakeDeps({ analyzePages }));
    await store.open([new File(['x'], 'krzywy.pdf')], 'fix');
    await flush();
    await flush();
    expect(store.getState().error).toBe(strings.analysisError);
    expect(store.getState().notice).not.toBe(strings.fixedNone);
    expect(store.getState().tool).toBeNull();
  });
});

describe('a message of one document does not stay for the next', () => {
  it('closing the document hides the message', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(2), [source]);
    store.runTool('unlock'); // shows "the new file will have no password"
    expect(store.getState().notice).not.toBeNull();
    store.closeSaveSheet();
    store.goHome();
    expect(store.getState().notice).toBeNull();
  });

  it('opening another document hides the message', async () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(2), [source]);
    store.runTool('unlock');
    await store.open([new File(['x'], 'b.pdf')]);
    expect(store.getState().notice).toBeNull();
  });
});

describe('Połącz / Podziel in the store', () => {
  const ids = (s: ReturnType<typeof createAppStore>) => s.getState().doc.pages.map((p) => p.id);

  it('reorderPages puts the pages in that order; undo brings the old one back', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(3), [source]);
    store.reorderPages(['p3', 'p1', 'p2']);
    expect(ids(store)).toEqual(['p3', 'p1', 'p2']);
    store.undo();
    expect(ids(store)).toEqual(['p1', 'p2', 'p3']);
  });

  it('reorderPages ignores a list that is not exactly the pages', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(3), [source]);
    store.reorderPages(['p3', 'p1']);
    store.reorderPages(['p3', 'p1', 'p1']);
    store.reorderPages(['p3', 'p1', 'x']);
    expect(ids(store)).toEqual(['p1', 'p2', 'p3']);
  });

  it('Połącz and Podziel open their own screen: no sheet, no message', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(3), [source]);
    store.runTool('merge');
    expect(store.getState()).toMatchObject({ tool: 'merge', saveSheetOpen: false, notice: null });
    store.endTool();
    store.runTool('split');
    expect(store.getState()).toMatchObject({ tool: 'split', saveSheetOpen: false });
  });

  it('splitInto opens the save sheet; Anuluj goes back to the Podziel screen', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(3), [source]);
    store.runTool('split');
    store.splitInto([['p1', 'p2'], ['p3']]);
    expect(store.getState()).toMatchObject({ saveSheetOpen: true, tool: 'split', splitParts: [['p1', 'p2'], ['p3']] });
    store.closeSaveSheet();
    expect(store.getState()).toMatchObject({ saveSheetOpen: false, tool: 'split', splitParts: null });
  });

  it('Anuluj in the save sheet from Połącz goes back to the Połącz screen', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(3), [source]);
    store.runTool('merge');
    store.openSaveSheet();
    store.closeSaveSheet();
    expect(store.getState().tool).toBe('merge');
  });

  it('export with parts: one PDF per part, "name 1.pdf", "name 2.pdf"', async () => {
    const deps = fakeDeps({ shareFirst: false, download: vi.fn() });
    const store = createAppStore(deps);
    store.load(docWithFlags(3), [source]);
    await store.export(undefined, { name: 'Raport', parts: [['p1', 'p2'], ['p3']] });
    const parts = vi.mocked(deps.exportPdf).mock.calls.map((c) => c[0].pages.map((p) => p.id));
    expect(parts).toEqual([['p1', 'p2'], ['p3']]);
    expect(vi.mocked(deps.download).mock.calls.map((c) => c[0].name)).toEqual(['Raport 1.pdf', 'Raport 2.pdf']);
  });

  it('the plain file name has no "(poprawiony)"', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    expect(store.defaultFileName()).toBe('skan');
    expect(store.defaultFileName(true)).toBe('skan');
  });
});
