import type { ScanFilter } from '../scan/enhance';
import { storageKey } from '../config';
import { currentLanguage, formatSize, type Lang } from '../i18n';
import type { OcrEngine } from '../export/ocr';
import { exportImages } from '../export/images';
import { pageLines, pageText, pdfWords } from '../export/pageText';
import { WM_DEFAULTS, WM_OPACITY, watermarkLine, watermarkPng, type WatermarkOptions, type WatermarkSpec } from '../export/watermark';
import { findPersonal, type OcrLine, type PersonalKind } from '../edit/personal';
import { loadExportOptions, saveExportOptions, sizeLimit, sizeStart, type ExportOptions } from '../export/options';
import { createContext, createElement, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import {
  applyAnalysis,
  deletePages,
  insertPages,
  movePage,
  rotatePages,
  setPageFilter,
  addStamp as addStampTo,
  moveStamp as moveStampOn,
  removeStamp as removeStampFrom,
  addMark as addMarkTo,
  addMarks as addMarksTo,
  setSkew as setSkewOn,
  updateMark as updateMarkOn,
  removeMark as removeMarkFrom,
  removeMarks as removeMarksFrom,
  copyMarkToPages,
  copyStampToPages,
  setCrop as setCropOn,
  type Stamp,
  type Mark,
  type MarkPatch,
  type Box,
  type Doc,
  type Footer,
  type Page,
  mapPages,
} from '../model/document';
import { bringToFront, sendToBack, setLocked } from '../edit/layers';
import { fixLines, type FixLine } from '../edit/fixText';
import { createHistory, type History } from '../model/history';
import { importFiles, type ImportOptions, type SourceFile } from '../import/importFiles';
import { ImportError } from '../import/errors';
import { forgetPdf, releaseCanvas, renderPage } from '../imaging/render';
import { ANALYSIS_MAX_SIDE, analyzePages, canvasToGrayImage, type PageAnalysis } from '../pipeline/analyze';
import type { OrientationDetector } from '../orientation/detector';
import { DEFAULT_THRESHOLDS } from '../orientation/policy';
import { LockedPdfError, exportFileName } from '../export/fileName';
import { BackupError, backupFileName, collectBackup, readBackup, restoreBackup, writeBackup } from '../storage/backup';
import { STORAGE_NS } from '../config';
import { guard, isAbort } from '../export/guard';

/** Longest wait for OCR to start before saving without searchable text. */
const OCR_START_MS = 60_000;
import { MAX_LEVEL, browserOverlay, browserRasterizer, pageShape } from '../export/rasterize';
import { canShareFiles, downloadFile, pdfFile, prefersShareSheet, shareOrDownload } from '../export/share';
import { createMetrics } from '../diagnostics/metrics';
import { withFooter, type FooterWords } from '../edit/footer';
import { docNameFrom, indexedDbLibrary, sizeOf, type DocLibrary, type DocMeta, type Folder } from '../storage/library';
import { docThumbnail, THUMB_VERSION } from '../storage/docThumb';
import { strings } from './strings';

export type Phase = 'home' | 'analyzing' | 'review';

/** "Narzędzia PDF": what the user set out to do (a tile on the start screen, or ⋯ in the editor). */
/** A note of the review screen: what it is (colour), a title, a line under it, the saved file. */
/** "Zamaż dane": one piece of personal data found, where it is. */
export interface FoundPersonal {
  pageId: string;
  kind: PersonalKind;
  box: Box;
}

export interface NoticeCard {
  notice: string;
  kind: 'success' | 'info' | 'warn';
  title: string;
  detail?: string;
  file?: File;
  /** "Cofnij" on the note takes the change back (pages removed). */
  undo?: boolean;
}

export type Tool =
  | 'fix'
  | 'compress'
  | 'encrypt'
  | 'merge'
  | 'split'
  | 'number'
  | 'text'
  | 'create'
  | 'idcopy'
  | 'fixtext'
  | 'delete'
  | 'reorder'
  | 'convert'
  | 'unlock'
  | 'redact'
  | 'sign';
/** Tools shown as the save sheet with only their part of it. */
export const SHEET_TOOLS: readonly Tool[] = ['compress', 'encrypt', 'split', 'convert'];

export interface AppState {
  phase: Phase;
  doc: Doc;
  sources: Map<string, SourceFile>;
  progress: { done: number; total: number };
  selection: Set<string>;
  selecting: boolean;
  /** "Obróć": a tap turns the page (with `selecting`: picked pages are turned together). */
  rotating: boolean;
  filterFlagged: boolean;
  /** Page shown in the full-screen preview. */
  previewId: string | null;
  /** The preview opens straight in "Edytuj" with this tool ("Popraw tekst" from the start screen). */
  previewTool: 'fixText' | 'sign' | 'cover' | null;
  /** "Podpisz": after signing, the save sheet comes up as the preview closes. */
  signFlow: boolean;
  /** "Popraw tekst" on a document of many pages: the page is chosen first (a tap in the grid). */
  fixPick: boolean;
  /** When a file was last saved or shared (the main button ticks): a time, or 0. */
  savedAt: number;
  /** "Kompresuj": how big the file was and is, shown under its notice (counting down). */
  sizeChange: { from: number; to: number; notice: string } | null;
  /** How the current notice is shown: a title, a short line under it, its kind, and the file it is about. */
  noticeCard: NoticeCard | null;
  canUndo: boolean;
  canRedo: boolean;
  busy: 'opening' | 'exporting' | 'backup' | null;
  /** What the last "Kopia zapasowa" did, shown in the settings (the start screen has no notes); its file to share. */
  backupNote: { kind: 'success' | 'error'; title: string; detail?: string; file?: File } | null;
  /** Pages written so far while exporting. */
  /** `shrink`: the file came out too big and is being saved again smaller. */
  exportProgress: { done: number; total: number; ocr: boolean; shrink?: boolean } | null;
  /** Exported PDF waiting for the user's tap on "Udostępnij / Zapisz". */
  exportReady: File | File[] | null;
  /** The ready file came from "Wyślij" (the button says so); else from saving on iPhone/iPad. */
  exportSend: boolean;
  /** "Wyślij" is offered (the phone's share menu takes files). */
  canShareFiles: boolean;
  /** "Zapisz PDF" opened the save options sheet. */
  saveSheetOpen: boolean;
  /** The ⋯ menu is open (the duck's tips keep quiet meanwhile). */
  menuOpen: boolean;
  /** Pages the save sheet saves (select mode); null = the whole document. */
  saveSheetIds: string[] | null;
  /** "Podziel": the pages of each new file, chosen on the Podziel screen (the save sheet saves them). */
  splitParts: string[][] | null;
  /** Camera photo waiting on the crop screen. */
  scanPhoto: File | null;
  /** More camera photos waiting for the crop screen after this one (several pages in a row). */
  scanQueue: File[];
  /** How many photos this crop round has in all (for "Zdjęcie 2 z 3"). */
  scanTotal: number;
  /** Photos of the round that are the front and back of a card ("Dowód"): together they become one page. */
  scanCardFiles: File[];
  /** Pages the "Wygląd stron" sheet applies to (open while set). */
  filterSheetIds: string[] | null;
  /** Where the cropped photo goes: a page index, or null for the end / a new document. */
  scanIndex: number | null;
  /** Last choices in the save sheet (remembered). */
  exportOptions: ExportOptions;
  error: string | null;
  /** Short confirmation, e.g. where the saved file went. */
  notice: string | null;
  /** What opening did by itself ("Obróciłem 3 strony i wyprostowałem 2"), with "Cofnij". */
  autoFixed: { turned: number; straightened: number } | null;
  deskew: boolean;
  /** Turn pages found sideways or upside down (off: they keep the way they are in the file). */
  autoRotate: boolean;
  /** Mark blank pages ("Pusta?", one-tap removal); off: they are not looked for. */
  detectBlank: boolean;
  /** A document from an earlier visit is stored and can be restored (shown on Home). */
  restorable: boolean;
  /** "Moje dokumenty": every document kept on this phone, newest first. */
  library: DocMeta[];
  /** The folders the user made in "Moje dokumenty", in the order they were made. */
  folders: Folder[];
  /** "Numeracja i stopka" is open. */
  footerSheetOpen: boolean;
  /** "Tekst całego dokumentu" is open. */
  docTextOpen: boolean;
  /** The "Moje dokumenty" list is open. */
  docsOpen: boolean;
  diagnostics: boolean;
  /** The text recognition is still getting ready (the first analysis waits for it). */
  preparing: boolean;
  /** The PDF tool in use. */
  tool: Tool | null;
  /** A locked PDF waits for its password: its name, and whether the last one typed was wrong. */
  passwordAsk: { name: string; wrong: boolean } | null;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export interface StoreDeps {
  importFiles(files: File[], opts?: ImportOptions): Promise<{ sources: SourceFile[]; pages: Page[]; skipped?: string[] }>;
  analyzePages: typeof analyzePages;
  createDetector(): Promise<OrientationDetector>;
  exportPdf(
    doc: Doc,
    sources: Map<string, SourceFile>,
    onProgress: (done: number, total: number) => void,
    /** `compress`: quality level, 0 = full quality. */
    opts: { compress: number; ocr: OcrEngine | null; signal: AbortSignal; watermark?: WatermarkSpec; onOcrMissing?: () => void },
  ): Promise<Uint8Array>;
  /** "JPG": every page as a JPEG picture. */
  exportImages(
    doc: Doc,
    sources: Map<string, SourceFile>,
    onProgress: (done: number, total: number) => void,
    opts: { compress: number; signal: AbortSignal; watermark?: WatermarkSpec },
  ): Promise<Blob[]>;
  /** Text of one page (own text layer or OCR). */
  pageText(page: Page, source: SourceFile, ocr: () => Promise<OcrEngine>): Promise<string>;
  /** Lines of words of a page as saved, boxes as fractions of that picture ("Ukryj dane osobowe"). */
  pageLines(page: Page, source: SourceFile, ocr: () => Promise<OcrEngine>): Promise<OcrLine[]>;
  /** A PDF page's own words, boxes as fractions of the whole page (null: none, read the picture instead). */
  pdfWords?(page: Page, source: SourceFile): Promise<OcrLine[] | null>;
  /** A page's shape as seen (width / height), so a stamp copied onto it keeps its own shape. */
  pageAspect?(page: Page, source: SourceFile): Promise<number>;
  copyText(text: string): Promise<void>;
  /** OCR engine for "Tekst do wyszukiwania" in the given language (may download deu/spa data). */
  createOcr(lang: Lang): Promise<OcrEngine>;
  share: typeof shareOrDownload;
  /** Plain download of the exported file (Windows, Android, Mac). */
  download(file: File): void;
  /** iPhone/iPad: save through the share sheet on a separate tap instead of a download. */
  shareFirst: boolean;
  /** The phone's share menu takes files ("Wyślij" in the save sheet). */
  canShareFiles: boolean;
  /** Locks a finished PDF with a password. */
  encryptPdf(bytes: Uint8Array, password: string): Promise<Uint8Array>;
  forgetPdf(fileId: string): Promise<void>;
  storage: StorageLike | null;
  /** "Moje dokumenty": where documents are kept. */
  library: DocLibrary | null;
  /** Small picture of a page for the list. */
  docThumb(page: Page, source: SourceFile): Promise<string | null>;
}

function browserStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function browserDeps(): StoreDeps {
  return {
    importFiles,
    analyzePages,
    // the heavy parts (pdf-lib, text recognition) load on first use, not with the start screen
    createDetector: () =>
      import('../orientation/tesseract').then((m) => m.createTesseractDetector({ basePath: import.meta.env.BASE_URL, workers: 2 })),
    exportPdf: async (doc, sources, onProgress, opts) =>
      (await import('../export/exportPdf')).exportPdf(doc, sources, browserRasterizer, onProgress, {
        compress: opts.compress,
        ocr: opts.ocr ?? undefined,
        signal: opts.signal,
        onOcrMissing: opts.onOcrMissing,
        watermark: opts.watermark
          ? {
              ...(await watermarkPng(opts.watermark.line, opts.watermark.color)),
              style: opts.watermark.style,
              opacity: WM_OPACITY[opts.watermark.strength],
            }
          : undefined,
        overlay: browserOverlay,
      }),
    exportImages: (doc, sources, onProgress, opts) => exportImages(doc, sources, browserRasterizer, onProgress, opts),
    pageText: (page, source, ocr) => pageText(page, source, browserRasterizer, ocr),
    pageLines: (page, source, ocr) => pageLines(page, source, browserRasterizer, ocr),
    pdfWords,
    pageAspect: pageShape,
    copyText: (text) => navigator.clipboard.writeText(text),
    createOcr: async (lang) => {
      const [{ createOcrEngine }, { tesseractPaths }] = await Promise.all([import('../export/ocr'), import('../orientation/tesseract')]);
      return createOcrEngine(lang, tesseractPaths(import.meta.env.BASE_URL));
    },
    share: shareOrDownload,
    download: downloadFile,
    shareFirst: prefersShareSheet(),
    canShareFiles: canShareFiles(),
    encryptPdf: (bytes, password) => import('../export/encrypt').then((m) => m.encryptPdf(bytes, password)),
    forgetPdf,
    storage: browserStorage(),
    library: indexedDbLibrary,
    docThumb: docThumbnail,
  };
}

const DESKEW_KEY = storageKey('wduck.deskew');
const AUTO_ROTATE_KEY = storageKey('wduck.autoRotate');
const DETECT_BLANK_KEY = storageKey('wduck.detectBlank');
const ANALYZE = { concurrency: 2, maxSide: ANALYSIS_MAX_SIDE } as const;
const SAVE_DOC_DELAY_MS = 500;
/** "Popraw skan": a page straightened by at least this much counts as fixed (degrees). */
const FIXED_SKEW_DEG = 0.5;
/** Names of the files downloaded so far (so a repeat gets " (2)" instead of the phone's question). */
const DOWNLOADED_KEY = storageKey('duckfix-downloaded');
/** While changes keep coming (analysis progress), the doc is still saved at least this often. */
const SAVE_DOC_MAX_WAIT_MS = 2500;

/**
 * Applies an analysis result to one history state. Unanalyzed pages start at rotation 0 and only
 * user actions change it, so a non-zero rotation means the user already turned the page: keep it
 * and drop 'check-orientation' (the user's tap settled it), but still record
 * autoRotation/skew/other flags/analyzed.
 */
export function mergeAnalysis(doc: Doc, a: PageAnalysis): Doc {
  const page = doc.pages.find((p) => p.id === a.pageId);
  if (!page || page.analyzed) return doc;
  const userRotated = page.rotation !== 0;
  const next = applyAnalysis(doc, a.pageId, a);
  if (!userRotated) return next;
  return {
    ...next,
    pages: next.pages.map((p) =>
      p.id === a.pageId ? { ...p, rotation: page.rotation, flags: p.flags.filter((f) => f !== 'check-orientation') } : p,
    ),
  };
}

/** The words of page numbers in the app's language. */
export const footerWords = (): FooterWords => ({
  page: strings.footerPage,
  of: strings.footerOf,
  short: strings.footerShort,
  annex: strings.footerAnnex,
});

function errorMessage(e: unknown): string {
  return e instanceof ImportError ? strings.errors[e.code] : strings.genericError;
}

/** One opened document; replaced on open/goHome so late async work can tell it is stale. */
interface Session {
  controller: AbortController;
  runs: number;
}

export function createAppStore(overrides: Partial<StoreDeps> = {}) {
  const deps: StoreDeps = { ...browserDeps(), ...overrides };
  const listeners = new Set<() => void>();
  let history: History<Doc> = createHistory<Doc>({ pages: [] });
  let session: Session = { controller: new AbortController(), runs: 0 };
  let detector: Promise<OrientationDetector> | null = null;
  let metrics = createMetrics();
  /** The open document's place in "Moje dokumenty" (null on Home). */
  let docId: string | null = null;
  /** Last doc handed to session storage, and the pending debounced save. */
  let persistedDoc: Doc = history.present;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** The doc `state.exportReady` was built from; any other doc makes the file stale. */
  let exportedDoc: Doc | null = null;
  /** Aborts the running export ("Anuluj"). */
  let exportCtrl: AbortController | null = null;
  /** Straightened camera pages are added one after another, in the order they were taken. */
  let scanChain: Promise<void> = Promise.resolve();
  /** OCR engine, created on the first searchable export and kept for the open document. */
  let ocr: { lang: Lang; engine: Promise<OcrEngine> } | null = null;
  const disposeOcr = () => {
    const old = ocr;
    ocr = null;
    void old?.engine.then((e) => e.dispose()).catch(() => {});
  };
  const getOcr = (): Promise<OcrEngine> => {
    const lang = currentLanguage();
    if (ocr?.lang !== lang) {
      disposeOcr();
      const engine = deps.createOcr(lang);
      // a failed start (offline, first deu/spa download) is retried on the next export
      engine.catch(() => {
        if (ocr?.engine === engine) ocr = null;
      });
      ocr = { lang, engine };
    }
    return ocr.engine;
  };
  /** When the oldest unsaved change was scheduled (start of the max-wait window). */
  let savePendingSince: number | null = null;

  /** A switch that is on unless it was turned off. */
  const readOn = (key: string): boolean => {
    try {
      return deps.storage?.getItem(key) !== '0';
    } catch {
      return true;
    }
  };

  let state: AppState = {
    phase: 'home',
    doc: history.present,
    sources: new Map(),
    progress: { done: 0, total: 0 },
    selection: new Set(),
    selecting: false,
    rotating: false,
    filterFlagged: false,
    previewId: null,
    previewTool: null,
    signFlow: false,
    fixPick: false,
    savedAt: 0,
    sizeChange: null,
    noticeCard: null,
    canUndo: false,
    canRedo: false,
    busy: null,
    backupNote: null,
    exportProgress: null,
    exportReady: null,
    exportSend: false,
    canShareFiles: deps.canShareFiles,
    saveSheetOpen: false,
    menuOpen: false,
    saveSheetIds: null,
    splitParts: null,
    scanPhoto: null,
    scanQueue: [],
    scanTotal: 0,
    scanCardFiles: [],
    filterSheetIds: null,
    scanIndex: null,
    exportOptions: loadExportOptions(deps.storage),
    tool: null,
    passwordAsk: null,
    notice: null,
    autoFixed: null,
    error: null,
    deskew: readOn(DESKEW_KEY),
    autoRotate: readOn(AUTO_ROTATE_KEY),
    detectBlank: readOn(DETECT_BLANK_KEY),
    restorable: false,
    library: [],
    folders: [],
    footerSheetOpen: false,
    docTextOpen: false,
    docsOpen: false,
    diagnostics: false,
    preparing: false,
  };

  const cancelDocSave = () => {
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = null;
    savePendingSince = null;
  };

  /** Reads the list of kept documents again (after a change, on Home). */
  const refreshLibrary = () => {
    const asked = libraryChanges;
    const lib = deps.library;
    if (!lib) return undefined;
    return Promise.all([lib.list(), lib.folders()]).then(
      ([list, folders]) => {
        if (asked !== libraryChanges) return; // a newer change is shown
        // a folder that is gone (or never was) does not hide a document
        const known = new Set(folders.map((f) => f.id));
        set({
          library: list.map((m) => (m.folder && !known.has(m.folder) ? { ...m, folder: undefined } : m)),
          folders,
          restorable: list.length > 0,
        });
      },
      () => {},
    );
  };
  /** Counts renames and deletions, so a list read before one of them is not shown after it. */
  let libraryChanges = 0;

  /** Makes the small picture of the first page for the list (in the background). */
  const updateThumb = (id: string, doc: Doc, sources: Map<string, SourceFile>) => {
    const first = doc.pages[0];
    const src = first && sources.get(first.source.fileId);
    if (!first || !src || !deps.library) return;
    const lib = deps.library;
    void deps
      .docThumb(first, src)
      .then((thumb) => (thumb ? lib.patch(id, { thumb, thumbV: THUMB_VERSION }) : undefined))
      .then(() => (state.phase === 'home' ? refreshLibrary() : undefined))
      .catch(() => {})
      .finally(() => {
        // the document was closed meanwhile: let go of its PDF again
        if (docId !== id) void deps.forgetPdf(src.id).catch(() => {});
      });
  };

  /** Documents kept without a current picture (none, or a smaller one from an earlier version) get one, one at a time. */
  let filling = false;
  const fillThumbs = async () => {
    const lib = deps.library;
    if (filling || !lib) return;
    filling = true;
    try {
      for (const m of state.library.filter((x) => !x.thumb || x.thumbV !== THUMB_VERSION)) {
        const s = await lib.load(m.id);
        const first = s?.doc.pages[0];
        const src = first && s.sources.find((f) => f.id === first.source.fileId);
        if (!first || !src) continue;
        const thumb = await deps.docThumb(first, src);
        if (src.id && docId !== m.id && !state.sources.has(src.id)) void deps.forgetPdf(src.id).catch(() => {});
        if (!thumb) continue;
        await lib.patch(m.id, { thumb, thumbV: THUMB_VERSION });
        set({ library: state.library.map((x) => (x.id === m.id ? { ...x, thumb, thumbV: THUMB_VERSION } : x)) });
      }
    } catch {
      /* no picture: the page icon stays */
    } finally {
      filling = false;
    }
  };

  /** The open document could not be kept in "Moje dokumenty" (storage blocked or full): its id. */
  let notKeptId: string | null = null;
  /** Closing that document was already warned about once: the next close means it. */
  let closeWarnedId: string | null = null;
  const keptOk = (id: string) => () => {
    if (notKeptId === id) notKeptId = null;
  };
  /** Says at once that the work is not kept; saving the PDF still works. */
  const keptFailed = (id: string) => () => {
    if (docId !== id || notKeptId === id) return;
    notKeptId = id;
    set({ error: strings.libraryNotSaved });
  };

  /** Files left out at opening (they cannot be read): named, the rest is open. */
  const tellSkipped = (skipped: string[] | undefined) => {
    if (!skipped?.length) return;
    const notice = strings.skippedFiles(skipped.length, skipped.join(', '));
    set({ notice, noticeCard: { notice, kind: 'warn', title: notice } });
  };

  const saveDocNow = () => {
    cancelDocSave();
    persistedDoc = history.present;
    const id = docId;
    if (id)
      void deps.library
        ?.saveDoc(id, persistedDoc, { updatedAt: Date.now(), pages: persistedDoc.pages.length })
        ?.then(keptOk(id), keptFailed(id));
  };

  /** Stores the doc 500 ms after the last change (but at most 2.5 s after the first unsaved one), while a document is open. */
  const scheduleDocSave = () => {
    if (!deps.library || !docId || state.sources.size === 0 || history.present === persistedDoc) return;
    const now = Date.now();
    const since = savePendingSince ?? now;
    cancelDocSave();
    savePendingSince = since;
    const delay = Math.max(0, Math.min(SAVE_DOC_DELAY_MS, since + SAVE_DOC_MAX_WAIT_MS - now));
    saveTimer = setTimeout(saveDocNow, delay);
  };

  /** Stores doc + sources at once (a new document, or the source set changed). */
  const saveAll = () => {
    cancelDocSave();
    persistedDoc = history.present;
    if (!docId || !deps.library) return;
    const sources = [...state.sources.values()];
    const s = { doc: persistedDoc, sources };
    const known = state.library.find((m) => m.id === docId);
    const meta: DocMeta = {
      id: docId,
      name: known?.name ?? docName ?? docNameFrom(sources[0]?.name ?? strings.defaultDocName),
      updatedAt: Date.now(),
      pages: persistedDoc.pages.length,
      size: sizeOf(s),
      thumb: known?.thumb ?? null,
      thumbV: known?.thumbV,
      folder: known?.folder,
    };
    docName = meta.name;
    void deps.library.save(meta, s).then(() => {
      keptOk(meta.id)();
      return updateThumb(meta.id, s.doc, state.sources);
    }, keptFailed(meta.id));
  };
  /** The open document's name in the list. */
  let docName: string | null = null;
  /** Named by the user here ("Zmień nazwę"): the file is saved under that name as it is. */
  let docRenamed = false;

  /**
   * Downloads the files under names not downloaded before: a phone asks "Download again?" for a
   * name already in Pobrane and drops the file unless the user says yes. The names used are
   * remembered; a repeat gets " (2)", " (3)"… like the phone itself would after asking.
   */
  const downloadAll = (files: File[]): File[] => {
    let used: string[] = [];
    try {
      used = JSON.parse(deps.storage?.getItem(DOWNLOADED_KEY) ?? '[]') as string[];
      if (!Array.isArray(used)) used = [];
    } catch {
      used = [];
    }
    const taken = new Set(used.map((n) => n.toLowerCase()));
    const out = files.map((f) => {
      const dot = f.name.lastIndexOf('.');
      const stem = dot > 0 ? f.name.slice(0, dot) : f.name;
      const ext = dot > 0 ? f.name.slice(dot) : '';
      let name = f.name;
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem} (${n})${ext}`;
      taken.add(name.toLowerCase());
      used.push(name);
      return name === f.name ? f : new File([f], name, { type: f.type, lastModified: f.lastModified });
    });
    try {
      deps.storage?.setItem(DOWNLOADED_KEY, JSON.stringify(used.slice(-300)));
    } catch {
      /* private mode: names are not remembered */
    }
    out.forEach((f) => deps.download(f));
    return out;
  };

  /** Publishes a new snapshot; doc/canUndo/canRedo always come from the history. */
  const set = (patch: Partial<AppState>) => {
    const next = { ...state, ...patch };
    if (next.exportReady && history.present !== exportedDoc) next.exportReady = null; // doc changed since export
    state = {
      ...next,
      doc: history.present,
      canUndo: history.canUndo,
      canRedo: history.canRedo,
    };
    scheduleDocSave();
    listeners.forEach((l) => l());
  };

  /** The recognition engine is loaded (no waiting before the next analysis). */
  let detectorReady = false;
  const getDetector = (): Promise<OrientationDetector> => {
    detector ??= deps.createDetector().then(
      (d) => {
        detectorReady = true;
        return d;
      },
      (e) => {
        detector = null; // allow a retry on the next document
        throw e;
      },
    );
    return detector;
  };

  const getSource = (fileId: string): SourceFile => {
    const s = state.sources.get(fileId);
    if (!s) throw new Error(`Missing source file ${fileId}`);
    return s;
  };

  /** Pages the last analysis turned or straightened by itself ("Cofnij" puts them back). */
  let autoIds = new Set<string>();
  const autoCounts = (): AppState['autoFixed'] => {
    const pages = history.present.pages.filter((p) => autoIds.has(p.id));
    const turned = pages.filter((p) => p.rotation !== 0 && p.rotation === p.autoRotation).length;
    const straightened = pages.filter((p) => Math.abs(p.skewDeg) >= FIXED_SKEW_DEG).length;
    return turned || straightened ? { turned, straightened } : null;
  };

  /** "Popraw skan" is done: how many pages were turned or straightened, then saving. */
  const finishFix = () => {
    const fixed = history.present.pages.filter(
      (p) => p.analyzed && ((p.autoRotation ?? 0) !== 0 || Math.abs(p.skewDeg) >= FIXED_SKEW_DEG),
    ).length;
    set({ tool: null, notice: fixed ? strings.fixedNotice(fixed) : strings.fixedNone });
    actions.openSaveSheet();
  };

  /** `deskew`: straighten and turn even when the settings are off ("Popraw skan"). */
  const runAnalysis = async (pages: Page[], opts: { deskew?: boolean } = {}) => {
    const todo = pages.filter((p) => !p.analyzed);
    if (todo.length === 0) return;
    const deskew = opts.deskew || state.deskew;
    const autoRotate = opts.deskew || state.autoRotate;
    const detectBlank = state.detectBlank;
    if (!deskew && !autoRotate && !detectBlank) {
      // nothing to look for: the pages stay as they are in the file, and the file is ready at once
      const none = (p: Page): PageAnalysis => ({ pageId: p.id, rotation: 0, skewDeg: 0, flags: [], confidence: 0, ms: 0 });
      history.mapAll((d) => todo.reduce((acc, p) => mergeAnalysis(acc, none(p)), d));
      set({});
      return;
    }
    const own = session;
    if (own.runs === 0) autoIds = new Set(); // a new round of analysis: a new note
    const { signal } = own.controller;
    const current = () => own === session && !signal.aborted;
    own.runs++;
    set({
      phase: 'analyzing',
      progress: { done: state.progress.done, total: state.progress.total + todo.length },
    });
    try {
      if (!detectorReady) set({ preparing: true }); // "Przygotowuję rozpoznawanie…" instead of a stuck 0/N
      const det = await getDetector().finally(() => {
        if (state.preparing) set({ preparing: false });
      });
      if (!current()) return;
      await deps.analyzePages(
        todo,
        {
          render: renderPage,
          release: releaseCanvas,
          detector: det,
          thresholds: DEFAULT_THRESHOLDS,
          getSource,
          toGrayImage: canvasToGrayImage,
        },
        (a) => {
          if (!current()) return;
          metrics.record(a);
          // turning off: the page keeps the way it is, and its way is not something to check
          // "Mało tekstu" and "Sprawdź obrót" are about turning; "Pusta?" about blank pages
          const flags = a.flags.filter(
            (f) => (autoRotate || (f !== 'check-orientation' && f !== 'low-text')) && (detectBlank || f !== 'blank'),
          );
          const r = { ...a, rotation: autoRotate ? a.rotation : (0 as const), flags };
          history.mapAll((d) => mergeAnalysis(d, r));
          if (r.rotation !== 0 || Math.abs(r.skewDeg) >= FIXED_SKEW_DEG) autoIds.add(a.pageId);
          set({ progress: { ...state.progress, done: state.progress.done + 1 } });
        },
        { ...ANALYZE, deskew, signal },
      );
    } catch {
      // "Popraw skan" did not get to fix the pages: the error says so, not "nothing to fix"
      if (current()) set({ error: strings.analysisError, tool: state.tool === 'fix' ? null : state.tool });
    } finally {
      own.runs--;
      if (own === session && own.runs === 0 && state.phase === 'analyzing') {
        if (state.tool === 'fix') {
          set({ phase: 'review' });
          finishFix();
        } else set({ phase: 'review', autoFixed: autoCounts() });
      }
    }
  };

  const closeSession = () => {
    disposeOcr();
    session.controller.abort();
    session = { controller: new AbortController(), runs: 0 };
    for (const id of state.sources.keys()) void deps.forgetPdf(id).catch(() => {});
  };

  /** Personal data found on a page, as boxes on the whole page (a small margin around each). */
  const personalOn = async (pageId: string): Promise<FoundPersonal[]> => {
    const page = history.present.pages.find((p) => p.id === pageId);
    const source = page && state.sources.get(page.source.fileId);
    if (!page || !source) return [];
    // a PDF's own words first (exact, at once, boxes on the whole page); else the page is read
    const own = await deps.pdfWords?.(page, source).catch(() => null);
    const hits = findPersonal(own?.length ? own : await deps.pageLines(page, source, getOcr));
    // the picture read is the cropped page: back to fractions of the whole page
    const c = own?.length ? { x: 0, y: 0, w: 1, h: 1 } : (page.crop ?? { x: 0, y: 0, w: 1, h: 1 });
    const PAD = 0.004;
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return hits.map((h) => {
      const x = clamp(c.x + (h.x0 - PAD) * c.w);
      const y = clamp(c.y + (h.y0 - PAD) * c.h);
      return { pageId, kind: h.kind, box: { x, y, w: clamp(c.x + (h.x1 + PAD) * c.w) - x, h: clamp(c.y + (h.y1 + PAD) * c.h) - y } };
    });
  };

  /** Pushes a user action onto the undo history (no-op when nothing changed). */
  const commit = (next: Doc, patch: Partial<AppState> = {}) => {
    if (next.pages === history.present.pages) return;
    history.push(next);
    set(patch);
  };

  const existing = (ids: Iterable<string>) => {
    const present = new Set(history.present.pages.map((p) => p.id));
    return [...ids].filter((id) => present.has(id));
  };

  /** The start-screen tile a photo being framed was picked for (its tool starts once the photo opens). */
  let scanTool: Tool | null = null;

  /**
   * A locked PDF waiting for its password: the passwords typed so far, and how to try again with one more
   * (opening a new document or adding files to the open one); `cancel` runs if no password is given.
   */
  let locked: {
    file: File;
    passwords: Map<File, string>;
    retry: (passwords: Map<File, string>) => Promise<void>;
    cancel: () => void;
  } | null = null;

  /** The error is a locked PDF: its password is asked for (true), else false. */
  const askPassword = (
    e: unknown,
    passwords: Map<File, string>,
    retry: (passwords: Map<File, string>) => Promise<void>,
    cancel: () => void,
  ): boolean => {
    if (!(e instanceof ImportError && (e.code === 'encrypted' || e.code === 'wrongPassword') && e.file)) return false;
    locked = { file: e.file, passwords, retry, cancel };
    set({ busy: null, passwordAsk: { name: e.file.name, wrong: e.code === 'wrongPassword' } });
    return true;
  };

  const actions = {
    /** Shows a document right away and analyzes its unanalyzed pages in the background. */
    load(doc: Doc, sources: SourceFile[], opts: { deskew?: boolean } = {}) {
      closeSession();
      history = createHistory(doc);
      persistedDoc = doc;
      metrics = createMetrics();
      set({
        phase: 'review',
        sources: new Map(sources.map((s) => [s.id, s])),
        progress: { done: 0, total: 0 },
        selection: new Set(),
        selecting: false,
        rotating: false,
        filterFlagged: false,
        previewId: null,
        busy: null,
        exportProgress: null,
        restorable: false,
        notice: null, // a message of the last document is not about this one
        autoFixed: null,
      });
      void runAnalysis(doc.pages, opts);
    },

    /** Opens files as a new document; `tool` (a tile on the start screen) starts once it is open. */
    async open(files: File[], tool?: Tool, passwords: Map<File, string> = new Map()) {
      if (files.length === 0 || state.busy) return;
      // The stored document is only replaced once the import succeeded (saveAll overwrites it).
      set({ busy: 'opening', error: null, docsOpen: false, passwordAsk: null });
      try {
        const { sources, pages, skipped } = await deps.importFiles(files, { passwords });
        actions.load({ pages }, sources, { deskew: tool === 'fix' });
        docId = crypto.randomUUID();
        docName = null;
        docRenamed = false;
        saveAll();
        tellSkipped(skipped);
        if (tool) actions.runTool(tool);
      } catch (e) {
        // a locked PDF: its password is asked for, then the same files open again
        const retry = (pw: Map<File, string>) => actions.open(files, tool, pw);
        if (askPassword(e, passwords, retry, () => set({ tool: null }))) return;
        set({ busy: null, error: errorMessage(e), tool: null });
      }
    },

    /** The password typed for the locked PDF: the files are opened again with it. */
    async unlockWith(password: string) {
      if (!locked) return;
      const { passwords, file, retry } = locked;
      locked = null;
      set({ passwordAsk: null });
      await retry(new Map(passwords).set(file, password));
    },

    /** No password after all: nothing opens (or nothing is added). */
    cancelPassword() {
      const cancel = locked?.cancel;
      locked = null;
      set({ passwordAsk: null });
      cancel?.();
    },

    /** Starts a tool on the open document. */
    runTool(tool: Tool) {
      if (state.rotating) set({ rotating: false, filterFlagged: false, selecting: false, selection: new Set() });
      if (history.present.pages.length === 0) return set({ tool: null });
      // Połącz and Podziel have their own screens (MergeScreen, SplitScreen)
      if (tool === 'merge' || tool === 'split') return set({ tool, selecting: false, selection: new Set(), splitParts: null });
      if (SHEET_TOOLS.includes(tool)) {
        set({ tool });
        if (state.busy) return; // the sheet waits until the document is free
        set({ saveSheetOpen: true, saveSheetIds: null });
      } else if (tool === 'number') set({ tool: null, footerSheetOpen: true });
      else if (tool === 'text') set({ tool: null, docTextOpen: true });
      else if (tool === 'fixtext') {
        // one page: straight into it; more: the page with the words to fix is chosen first
        if (history.present.pages.length > 1) set({ tool: null, fixPick: true, selecting: false, rotating: false });
        else set({ tool: null, previewId: history.present.pages[0].id, previewTool: 'fixText' });
      } else if (tool === 'delete') set({ tool, selecting: true, selection: new Set() });
      else if (tool === 'reorder') set({ tool, selecting: false, selection: new Set() });
      else if (tool === 'unlock') {
        set({ tool: null, notice: strings.unlockedNotice });
        actions.openSaveSheet();
      } else if (tool === 'redact') {
        set({ tool, selecting: false, rotating: false });
      } else if (tool === 'sign') {
        // "Podpisz": straight onto the last page (where signatures go), with the signature ready
        const last = history.present.pages[history.present.pages.length - 1];
        set({ tool: null, previewId: last.id, previewTool: 'sign', signFlow: true });
      } else if (tool === 'fix') {
        // the pages are being fixed: the result is told when they are done
        set({ tool });
        if (state.phase !== 'analyzing') finishFix();
      } else set({ tool: null });
    },

    /** Leaves the tool (its mode ends too). */
    endTool() {
      set({ tool: null, selecting: state.tool === 'delete' ? false : state.selecting, selection: new Set() });
    },

    /** Closes the document; it stays in "Moje dokumenty". False when it stays open (a warning was shown instead). */
    goHome(): boolean {
      if (saveTimer !== null) saveDocNow();
      if (docId && notKeptId === docId && closeWarnedId !== docId && history.present.pages.length > 0) {
        // the work would be gone for good: say so once; the next close means it
        closeWarnedId = docId;
        set({ error: strings.libraryCloseWarn });
        return false;
      }
      if (docId && notKeptId === docId) set({ error: null });
      if (docId) updateThumb(docId, history.present, state.sources);
      docId = null;
      docName = null;
      docRenamed = false;
      closeSession();
      history = createHistory<Doc>({ pages: [] });
      persistedDoc = history.present;
      set({
        phase: 'home',
        sources: new Map(),
        progress: { done: 0, total: 0 },
        selection: new Set(),
        selecting: false,
        rotating: false,
        filterFlagged: false,
        previewId: null,
        busy: null,
        exportProgress: null,
        tool: null,
        notice: null,
        autoFixed: null,
      });
      void refreshLibrary();
      return true;
    },

    rotate(ids: Iterable<string>, delta: 90 | -90 | 180, aspectOf?: (id: string) => number | undefined) {
      const valid = existing(ids);
      if (valid.length) commit(rotatePages(history.present, valid, delta, aspectOf));
    },

    /** Puts the pages in this order (Połącz moves whole files); ignored unless `ids` are exactly the pages. */
    reorderPages(ids: string[]) {
      const pages = history.present.pages;
      const byId = new Map(pages.map((p) => [p.id, p]));
      if (ids.length !== pages.length || new Set(ids).size !== ids.length || !ids.every((id) => byId.has(id))) return;
      if (ids.every((id, i) => pages[i].id === id)) return;
      commit({ ...history.present, pages: ids.map((id) => byId.get(id)!) });
    },

    move(from: number, to: number) {
      const n = history.present.pages.length;
      const ok = (i: number) => Number.isInteger(i) && i >= 0 && i < n;
      if (!ok(from) || !ok(to) || from === to) return;
      commit(movePage(history.present, from, to));
    },

    /** Moves page `activeId` to the position of page `overId` (drag & drop). */
    moveById(activeId: string, overId: string) {
      const pages = history.present.pages;
      const from = pages.findIndex((p) => p.id === activeId);
      const to = pages.findIndex((p) => p.id === overId);
      if (from >= 0 && to >= 0) actions.move(from, to);
    },

    remove(ids: Iterable<string>) {
      const valid = existing(ids);
      if (!valid.length) return;
      // removing ends the selection mode (nothing selected is left); the note offers "Cofnij"
      const notice = strings.removedNotice(valid.length);
      commit(deletePages(history.present, valid), {
        notice,
        noticeCard: { notice, kind: 'info', title: notice, undo: true },
        selection: new Set(),
        selecting: false,
        tool: state.tool === 'delete' ? null : state.tool,
        previewId: state.previewId !== null && valid.includes(state.previewId) ? null : state.previewId,
      });
    },

    /** A photo to frame; `tool`: the start-screen tile it was picked for, started once it opens. */
    setScanPhoto(file: File | null, index: number | null = null, tool: Tool | null = null) {
      // only a new photo sets it (the round ends before its last page is added, so ending keeps it)
      if (file) scanTool = tool;
      set({ scanPhoto: file, scanIndex: file ? index : null, scanQueue: [], scanTotal: file ? 1 : 0, scanCardFiles: [] });
    },

    /** Several camera photos go through the crop screen one after another. */
    setScanPhotos(files: File[], index: number | null = null, cardFiles: File[] = []) {
      if (!files.length) return actions.setScanPhoto(null);
      scanTool = null;
      set({
        scanPhoto: files[0],
        scanQueue: files.slice(1),
        scanTotal: files.length,
        scanIndex: index,
        scanCardFiles: cardFiles,
      });
    },

    /** Next photo of the round; `added`: the current one became a page (the place moves on by one). */
    nextScan(added: boolean) {
      const [next, ...rest] = state.scanQueue;
      if (!next) return actions.setScanPhoto(null);
      const at = state.scanIndex === null ? null : state.scanIndex + (added ? 1 : 0);
      set({ scanPhoto: next, scanQueue: rest, scanIndex: at });
    },

    /** Adds a straightened camera page: opens a new document from Home, else appends it. */
    addScan(blob: Blob, at: number | null = null): Promise<void> {
      const tool = scanTool ?? undefined;
      scanTool = null;
      scanChain = scanChain
        .then(async () => {
          const day = new Date().toISOString().slice(0, 10);
          const file = new File([blob], `${strings.scanName} ${day}.jpg`, { type: 'image/jpeg' });
          if (state.phase === 'home') await actions.open([file], tool);
          else await actions.insertAt(at ?? history.present.pages.length, [file]);
        })
        .catch(() => set({ error: strings.genericError }));
      return scanChain;
    },

    openFilterSheet(ids: Iterable<string>) {
      const valid = existing(ids);
      if (valid.length) set({ filterSheetIds: valid });
    },

    setMenuOpen(menuOpen: boolean) {
      if (state.menuOpen !== menuOpen) set({ menuOpen });
    },

    closeFilterSheet() {
      set({ filterSheetIds: null });
    },

    /** Sets the look of pages (undoable); the sheet closes. */
    setFilter(ids: Iterable<string>, filter: ScanFilter) {
      const valid = existing(ids);
      set({ filterSheetIds: null });
      if (valid.length) commit(setPageFilter(history.present, valid, filter));
    },

    /** Places a signature on a page (fractions of the page, origin top-left). */
    addStamp(pageId: string, stamp: Stamp) {
      if (existing([pageId]).length) commit(addStampTo(history.present, pageId, stamp));
    },

    moveStamp(pageId: string, stampId: string, box: Partial<Pick<Stamp, 'x' | 'y' | 'w' | 'h' | 'rot' | 'src' | 'preset' | 'opacity'>>) {
      commit(moveStampOn(history.present, pageId, stampId, box));
    },

    /** "Na wierzch" / "Pod spód" for a signature or a drawing (one undo step). */
    layerItem(pageId: string, itemId: string, to: 'front' | 'back') {
      commit(mapPages(history.present, [pageId], (p) => (to === 'front' ? bringToFront(p, itemId) : sendToBack(p, itemId))));
    },

    /** "Zablokuj" / "Odblokuj". */
    lockItem(pageId: string, itemId: string, locked: boolean) {
      commit(mapPages(history.present, [pageId], (p) => setLocked(p, itemId, locked)));
    },

    addMark(pageId: string, mark: Mark) {
      if (existing([pageId]).length) commit(addMarkTo(history.present, pageId, mark));
    },

    updateMark(pageId: string, markId: string, patch: MarkPatch) {
      commit(updateMarkOn(history.present, pageId, markId, patch));
    },

    removeMark(pageId: string, markId: string) {
      commit(removeMarkFrom(history.present, pageId, markId));
    },

    removeMarks(pageId: string, markIds: string[]) {
      if (markIds.length) commit(removeMarksFrom(history.present, pageId, markIds));
    },

    /** Several marks at once, one undo step. */
    addMarks(pageId: string, marks: Mark[]) {
      if (marks.length && existing([pageId]).length) commit(addMarksTo(history.present, pageId, marks));
    },

    /** "Prostuj": the page's tilt set by hand (one undo step). */
    setFooterSheet(open: boolean) {
      set({ footerSheetOpen: open });
    },

    setDocText(open: boolean) {
      set({ docTextOpen: open });
    },

    /** "Numeracja i stopka" for the whole document (undefined: none); one undo step. */
    setFooter(footer: Footer | undefined) {
      if (history.present.footer === footer) return;
      const { footer: _old, ...rest } = history.present;
      history.push(footer ? { ...rest, footer } : rest);
      set({});
    },

    /** `aspect`: width / height of the raw page, so what is on it turns with it exactly. */
    setSkew(pageId: string, deg: number, aspect?: number) {
      const page = history.present.pages.find((p) => p.id === pageId);
      if (page && page.skewDeg !== deg) commit(setSkewOn(history.present, pageId, deg, aspect));
    },

    /** "Na wybrane strony": a mark copied onto the given pages, same place (one undo step). */
    markOnPages(mark: Mark, pageIds: string[]) {
      const valid = existing(pageIds);
      if (valid.length) commit(copyMarkToPages(history.present, mark, valid, () => crypto.randomUUID()));
    },

    /** "Na wybrane strony" for a signature or picture. */
    stampOnPages(stamp: Stamp, pageIds: string[]) {
      const valid = existing(pageIds);
      if (valid.length) commit(copyStampToPages(history.present, stamp, valid, () => crypto.randomUUID()));
    },

    /** Copies a mark of one page onto every other page, same place (one undo step). */
    markOnAllPages(pageId: string, mark: Mark) {
      const others = history.present.pages.filter((p) => p.id !== pageId).map((p) => p.id);
      if (others.length) commit(copyMarkToPages(history.present, mark, others, () => crypto.randomUUID()));
    },

    /** Copies a signature of one page onto every other page, same place (one undo step). */
    /** `fromAspect`: the shape of the page it was put on; on pages of another shape (landscape) it is not stretched. */
    async stampOnAllPages(pageId: string, stamp: Stamp, fromAspect?: number) {
      const others = history.present.pages.filter((p) => p.id !== pageId);
      if (!others.length) return;
      let shapes: { fromAspect: number; aspects: Map<string, number> } | undefined;
      if (fromAspect && deps.pageAspect) {
        const aspects = new Map<string, number>();
        await Promise.all(
          others.map(async (p) => {
            const src = state.sources.get(p.source.fileId);
            const a = src ? await deps.pageAspect!(p, src).catch(() => undefined) : undefined;
            if (a) aspects.set(p.id, a);
          }),
        );
        shapes = { fromAspect, aspects };
      }
      const ids = others.map((p) => p.id).filter((id) => history.present.pages.some((p) => p.id === id));
      if (ids.length) commit(copyStampToPages(history.present, stamp, ids, () => crypto.randomUUID(), shapes));
    },

    /** "Kadruj" on the given pages (undefined = whole page). */
    setCrop(ids: string[], crop: Box | undefined) {
      const valid = existing(ids);
      if (valid.length) commit(setCropOn(history.present, valid, crop));
    },

    removeStamp(pageId: string, stampId: string) {
      commit(removeStampFrom(history.present, pageId, stampId));
    },

    /**
     * "Ukryj dane osobowe": reads the page, finds PESEL, ID and account numbers, phones and e-mails,
     * and covers each with a cover of the given colour (one undo step). Returns how many it covered.
     */
    async hidePersonal(pageId: string, color: 'black' | 'white' = 'black'): Promise<number> {
      const hits = await personalOn(pageId);
      if (hits.length && existing([pageId]).length) actions.coverPersonal(hits, color);
      return hits.length;
    },

    /** "Zamaż dane": personal data on every page (one page at a time), not covered yet. */
    async findPersonalAll(onPage?: (done: number, total: number) => void, signal?: AbortSignal): Promise<FoundPersonal[]> {
      const out: FoundPersonal[] = [];
      const pages = history.present.pages;
      for (const [i, page] of pages.entries()) {
        signal?.throwIfAborted();
        onPage?.(i, pages.length);
        out.push(...(await personalOn(page.id)));
      }
      signal?.throwIfAborted();
      onPage?.(pages.length, pages.length);
      return out;
    },

    /** Covers what was found (one undo step); black hides it for good when saved. */
    coverPersonal(hits: FoundPersonal[], color: 'black' | 'white' = 'black') {
      let doc = history.present;
      for (const h of hits) {
        if (!existing([h.pageId]).length) continue;
        doc = addMarkTo(doc, h.pageId, { id: crypto.randomUUID(), kind: 'cover', color, ...h.box });
      }
      commit(doc);
    },

    /** "Popraw tekst": the words of a page as it will be saved, as boxes on the whole page. */
    async pageWords(pageId: string): Promise<FixLine[]> {
      const page = history.present.pages.find((p) => p.id === pageId);
      const source = page && state.sources.get(page.source.fileId);
      if (!page || !source) return [];
      const own = await deps.pdfWords?.(page, source).catch(() => null);
      if (own?.length) return fixLines(own);
      return fixLines(await deps.pageLines(page, source, getOcr), page.crop);
    },

    /** Text of a page for "Kopiuj tekst". */
    pageText(pageId: string): Promise<string> {
      const page = history.present.pages.find((p) => p.id === pageId);
      const source = page && state.sources.get(page.source.fileId);
      if (!page || !source) return Promise.resolve('');
      return deps.pageText(page, source, getOcr);
    },

    copyText(text: string): Promise<void> {
      return deps.copyText(text);
    },

    /** "Tekst całego dokumentu": the text of every page in order ('' where there is none), one page at a time. */
    async docText(onPage?: (done: number, total: number) => void, signal?: AbortSignal): Promise<string[]> {
      const pages = history.present.pages;
      const out: string[] = [];
      for (const [i, page] of pages.entries()) {
        signal?.throwIfAborted();
        onPage?.(i, pages.length);
        const source = state.sources.get(page.source.fileId);
        out.push(source ? (await deps.pageText(page, source, getOcr)).trim() : '');
      }
      signal?.throwIfAborted();
      return out;
    },

    /** The document's text as a .txt file: shared (or on iPhone always through the share sheet), else downloaded. */
    async saveText(text: string, send = false): Promise<void> {
      const file = new File([text], `${actions.defaultFileName(true)}.txt`, { type: 'text/plain;charset=utf-8' });
      if (send || deps.shareFirst) {
        await deps.share(file);
        return;
      }
      const [saved] = downloadAll([file]);
      set({ notice: strings.savedNotice(saved.name, formatSize(file.size)) });
    },

    showError(message: string) {
      set({ error: message });
    },

    /** "Usuń puste strony": removes every page flagged blank (undoable like any removal). */
    removeBlankPages() {
      actions.remove(history.present.pages.filter((p) => p.flags.includes('blank')).map((p) => p.id));
    },

    /** "Nowy dokument": white A4 pages with the given marks (none: one empty page), opened as a new document. */
    async createDoc(name: string, pageMarks: Mark[][] = [[]]) {
      if (state.busy) return;
      set({ busy: 'opening', error: null, docsOpen: false });
      try {
        const count = Math.max(1, pageMarks.length);
        const { sources, pages } = await deps.importFiles([await (await import('../import/blankPage')).blankPageFile(name, count)]);
        // made here, meant as they are: nothing to analyse, nothing to offer as "Pusta?"
        const made = pages.map((p, i) => ({
          ...p,
          analyzed: true,
          flags: [],
          autoRotation: 0 as const,
          ...(pageMarks[i]?.length ? { marks: pageMarks[i] } : {}),
        }));
        actions.load({ pages: made }, sources);
        docId = crypto.randomUUID();
        docName = name;
        docRenamed = false;
        saveAll();
        if (pageMarks.every((m) => !m.length)) set({ previewId: made[0]?.id ?? null }); // open to write on it
      } catch (e) {
        set({ busy: null, error: errorMessage(e) });
      }
    },

    /** "Pusta strona": a white A4 page at `index`, meant to be empty (not analysed, not offered to "Usuń puste"). */
    async insertBlank(index: number) {
      if (state.busy) return;
      const own = session;
      set({ busy: 'opening', error: null });
      try {
        const { sources, pages } = await deps.importFiles([await (await import('../import/blankPage')).blankPageFile(strings.blankPage)]);
        if (own !== session) return;
        const at = Math.max(0, Math.min(Math.trunc(index) || 0, history.present.pages.length));
        const all = new Map(state.sources);
        sources.forEach((s) => all.set(s.id, s));
        const blank = pages.map((p) => ({ ...p, analyzed: true, flags: [], autoRotation: 0 as const }));
        history.push(insertPages(history.present, at, blank));
        set({ sources: all, busy: null });
        saveAll();
      } catch (e) {
        if (own === session) set({ busy: null, error: errorMessage(e) });
      }
    },

    async insertAt(index: number, files: File[], passwords: Map<File, string> = new Map()) {
      if (files.length === 0 || state.busy) return;
      const own = session;
      set({ busy: 'opening', error: null, passwordAsk: null });
      try {
        const { sources, pages, skipped } = await deps.importFiles(files, { passwords });
        if (own !== session) {
          sources.forEach((s) => void deps.forgetPdf(s.id).catch(() => {}));
          return;
        }
        const at = Math.max(0, Math.min(Math.trunc(index) || 0, history.present.pages.length));
        const all = new Map(state.sources);
        sources.forEach((s) => all.set(s.id, s));
        history.push(insertPages(history.present, at, pages));
        set({ sources: all, busy: null });
        saveAll();
        tellSkipped(skipped);
        void runAnalysis(pages);
      } catch (e) {
        if (own !== session) return;
        // a locked PDF: its password is asked for, then the same files are added again
        const retry = (pw: Map<File, string>) => (own === session ? actions.insertAt(index, files, pw) : Promise.resolve());
        if (askPassword(e, passwords, retry, () => {})) return;
        set({ busy: null, error: errorMessage(e) });
      }
    },

    undo() {
      history.undo();
      // "Usunięto 2 strony · Cofnij" is done with once the pages are back
      set(state.noticeCard?.undo ? { notice: null, noticeCard: null } : {});
    },

    /** Where the undo history is now ("Edytuj" remembers it to take its changes back with ✕). */
    historyMark(): number {
      return history.position;
    },

    /**
     * ✕ in Edytuj: the document goes back to `before` (as it was when editing started), also when
     * Cofnij there went further back than that. One step: Cofnij brings the edits back.
     */
    restoreDoc(before: Doc) {
      if (history.present === before) return;
      history.push(before);
      set({});
    },

    /** Every change since `mark` is taken back (they can still be redone). */
    undoTo(mark: number) {
      while (history.position > mark && history.canUndo) history.undo();
      set({});
    },

    redo() {
      history.redo();
      set({});
    },

    /** Opens the save sheet for the whole document, or for the given pages only. */
    openSaveSheet(ids?: Iterable<string>) {
      if (state.busy || history.present.pages.length === 0) return;
      const only = ids ? existing(ids) : null;
      if (only && only.length === 0) return;
      set({ saveSheetOpen: true, saveSheetIds: only });
    },

    /** "Anuluj": back to the Połącz / Podziel screen it came from, else the tool ends. */
    closeSaveSheet() {
      const back = state.tool === 'merge' || state.tool === 'split';
      set({ saveSheetOpen: false, saveSheetIds: null, splitParts: null, tool: back ? state.tool : null });
    },

    /** "Podziel na N pliki": the save sheet saves these groups of pages, one file each. */
    splitInto(parts: string[][]) {
      const valid = parts.map((ids) => existing(ids)).filter((ids) => ids.length > 0);
      if (valid.length < 2 || state.busy) return;
      set({ splitParts: valid, saveSheetOpen: true, saveSheetIds: null });
    },

    /** Suggested file name (without extension): first file's name + " (poprawiony)"; `plain`: without it (Podziel). */
    /** The name shown above the pages (no "(poprawiony)": the saved file is called what the user sees). */
    defaultFileName(_plain = false): string {
      const first = state.sources.values().next().value as SourceFile | undefined;
      if (docRenamed && docName) return docName;
      return exportFileName(docName ? `${docName}.pdf` : (first?.name ?? strings.defaultDocName), '').replace(/\.pdf$/, '');
    },

    /** Stops a running export; nothing is saved and no error is shown. */
    cancelExport() {
      exportCtrl?.abort();
    },

    /** Builds the PDF; sharing is a separate tap (shareExport) with a fresh user activation. */
    async export(
      opts: ExportOptions = state.exportOptions,
      extra: {
        name?: string;
        ids?: string[] | null;
        /** Lock the PDF with this password (never remembered). */
        password?: string;
        /** One PDF per page. */
        split?: boolean;
        /** "Podziel": one PDF per group of pages. */
        parts?: string[][];
        /** "Wyślij": the file waits for one tap that opens the share menu, instead of a download. */
        send?: boolean;
        /** "Znak wodny": this text (and today's date) across every page; a plain text uses the usual look. */
        watermark?: string | WatermarkOptions;
      } = {},
    ) {
      if (state.busy || history.present.pages.length === 0) return;
      // a PDF tool's choices are for that once: the usual save keeps its own
      const byTool = state.tool !== null;
      if (!byTool) saveExportOptions(deps.storage, opts);
      const own = session;
      // page numbers as in the whole document (a part keeps the numbers its pages have there)
      const numbered = withFooter(history.present, footerWords());
      const byId = new Map(numbered.pages.map((p) => [p.id, p]));
      // the chosen pages in the chosen order ("5-3" saves 5, 4, 3)
      const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((p): p is Page => !!p);
      const groups = extra.parts?.map(pick).filter((g) => g.length > 0) ?? null;
      const doc = groups ? { pages: groups.flat() } : extra.ids ? { pages: pick(extra.ids) } : numbered;
      const send = !!extra.send;
      const wm: WatermarkOptions | null =
        typeof extra.watermark === 'string' ? { text: extra.watermark, ...WM_DEFAULTS } : (extra.watermark ?? null);
      const watermark: WatermarkSpec | undefined = wm?.text.trim()
        ? { line: watermarkLine(wm.text, currentLanguage(), new Date(), wm.date), style: wm.style, color: wm.color, strength: wm.strength }
        : undefined;
      const ready = send || deps.shareFirst;
      if (doc.pages.length === 0) return;
      const base = (extra.name ?? '').trim().replace(/[\\/:*?"<>|]+/g, '-') || actions.defaultFileName();
      // "Kompresuj": afterwards say how big the file was and is
      const compressing = state.tool === 'compress';
      const sizeBefore = [...state.sources.values()].reduce((n, f) => n + f.blob.size, 0);
      const ctrl = new AbortController();
      exportCtrl = ctrl;
      set({
        busy: 'exporting',
        exportProgress: null,
        exportReady: null,
        exportSend: false,
        error: null,
        notice: null,
        saveSheetOpen: false,
        saveSheetIds: null,
        splitParts: null,
        exportOptions: byTool ? state.exportOptions : opts,
        tool: null,
      });
      try {
        // a size with a limit: saved again smaller until it fits (or the smallest is reached)
        const limit = sizeLimit(opts);
        // a file that already fits starts at full quality (its text and sharpness kept): only bigger ones shrink
        let level = sizeBefore <= limit ? 0 : sizeStart(opts);
        const smaller = (bytes: number) => {
          if (bytes <= limit || level >= MAX_LEVEL || pass >= MAX_LEVEL) return false; // never more tries than levels
          level = Math.min(MAX_LEVEL, level + (bytes / limit > 2.5 ? 2 : 1));
          return true;
        };
        let pass = 0;
        const progress = (p: { done: number; total: number; ocr: boolean }) =>
          own === session && set({ exportProgress: pass > 0 ? { ...p, shrink: true } : p });
        /** "Nie udało się zejść do 1 MB…" when even the smallest is too big. */
        const tooBig = (bytes: number) => (bytes > limit ? ` ${strings.sizeTooBig(formatSize(limit), formatSize(bytes))}` : '');
        if (opts.format === 'jpg') {
          let blobs: Blob[];
          for (;;) {
            blobs = await deps.exportImages(doc, state.sources, (done, total) => progress({ done, total, ocr: false }), {
              compress: level,
              signal: ctrl.signal,
              watermark,
            });
            if (own !== session) return;
            if (!smaller(blobs.reduce((n, b) => n + b.size, 0))) break;
            pass++;
          }
          const files = blobs.map(
            (b, i) => new File([b], blobs.length === 1 ? `${base}.jpg` : `${base} ${i + 1}.jpg`, { type: 'image/jpeg' }),
          );
          if (ready) {
            exportedDoc = history.present;
            const over = tooBig(files.reduce((s, f) => s + f.size, 0)).trim();
            set({
              busy: null,
              exportProgress: null,
              exportReady: files,
              exportSend: send,
              notice: over || null,
              savedAt: Date.now(),
              noticeCard: over ? { notice: over, kind: 'warn', title: strings.tooBigTitle, detail: over } : null,
            });
          } else {
            const saved = downloadAll(files);
            const bytes = files.reduce((s, f) => s + f.size, 0);
            const name = saved.length === 1 ? saved[0].name : `${base} (${saved.length})`;
            const notice = strings.savedNotice(name, formatSize(bytes)) + tooBig(bytes);
            set({
              busy: null,
              exportProgress: null,
              savedAt: Date.now(),
              notice,
              noticeCard: {
                notice,
                kind: tooBig(bytes) ? 'warn' : 'success',
                title: tooBig(bytes) ? strings.tooBigTitle : strings.savedTitle,
                detail: strings.savedDetail(name, formatSize(bytes)),
                file: files.length === 1 ? files[0] : undefined,
              },
            });
          }
          return;
        }
        let engine: OcrEngine | null = null;
        let ocrFailed = false;
        if (opts.ocr) {
          try {
            // its language files may never load (offline, blocked): Anuluj works, and after a while it saves without
            engine = await guard(getOcr(), ctrl.signal, OCR_START_MS);
          } catch (e) {
            if (isAbort(e)) throw e;
            if ((e as { name?: string })?.name === 'TimeoutError') disposeOcr(); // a stuck start: the next export tries anew
            ocrFailed = true; // save without the text layer and say so
          }
        }
        // one file, or one per page ("Każda strona osobno")
        const parts = groups
          ? groups.map((pages) => ({ pages }))
          : extra.split && doc.pages.length > 1
            ? doc.pages.map((p) => ({ pages: [p] }))
            : [doc];
        const total = doc.pages.length;
        let files: File[];
        for (;;) {
          let before = 0;
          files = [];
          for (const [i, part] of parts.entries()) {
            let bytes = await deps.exportPdf(
              part,
              state.sources,
              (done) => progress({ done: before + done, total, ocr: engine !== null }),
              { compress: level, ocr: engine, signal: ctrl.signal, watermark, onOcrMissing: () => (ocrFailed = true) },
            );
            if (own !== session) return;
            if (extra.password) bytes = await deps.encryptPdf(bytes, extra.password);
            if (own !== session) return;
            before += part.pages.length;
            files.push(pdfFile(bytes, parts.length === 1 ? `${base}.pdf` : `${base} ${i + 1}.pdf`));
          }
          if (!smaller(files.reduce((n, f) => n + f.size, 0))) break;
          pass++;
        }
        const over = tooBig(files.reduce((n, f) => n + f.size, 0)).trim();
        const out = files.length === 1 ? files[0] : files;
        if (ready) {
          exportedDoc = history.present;
          const bytes = files.reduce((n, f) => n + f.size, 0);
          // "Kompresuj" says smaller only when it is: a file that was already small says so
          const shrunk = bytes < sizeBefore;
          const note = [
            compressing ? (shrunk ? strings.compressedReady : strings.compressedSameNote) : '',
            over,
            ocrFailed ? strings.ocrUnavailable : '',
          ]
            .filter(Boolean)
            .join(' ');
          set({
            busy: null,
            exportProgress: null,
            exportReady: out,
            exportSend: send,
            notice: note || null,
            savedAt: Date.now(),
            sizeChange: compressing ? { from: sizeBefore, to: bytes, notice: note } : null,
            noticeCard: note
              ? {
                  notice: note,
                  kind: over ? 'warn' : compressing ? 'success' : 'info',
                  title: over ? strings.tooBigTitle : compressing ? (shrunk ? strings.compressedTitle : strings.compressedSameTitle) : note,
                  detail: over || undefined,
                }
              : null,
          });
        } else {
          const done = downloadAll(files);
          const size = formatSize(files.reduce((n, f) => n + f.size, 0));
          const savedName = done.length === 1 ? done[0].name : `${base} (${done.length})`;
          const shrunk = files.reduce((n, f) => n + f.size, 0) < sizeBefore;
          const saved = compressing
            ? `${strings.compressedNotice(savedName, formatSize(sizeBefore), size)}${shrunk ? '' : ` ${strings.compressedSameNote}`}`
            : strings.savedNotice(savedName, size);
          const note = [saved, over, ocrFailed ? strings.ocrUnavailable : ''].filter(Boolean).join(' ');
          set({
            busy: null,
            exportProgress: null,
            savedAt: Date.now(),
            notice: note,
            sizeChange: compressing ? { from: sizeBefore, to: files.reduce((n, f) => n + f.size, 0), notice: note } : null,
            noticeCard: {
              notice: note,
              kind: over ? 'warn' : 'success',
              title: over
                ? strings.tooBigTitle
                : compressing
                  ? shrunk
                    ? strings.compressedTitle
                    : strings.compressedSameTitle
                  : strings.savedTitle,
              detail: over || strings.savedDetail(savedName, size),
              file: files.length === 1 ? files[0] : undefined,
            },
          });
        }
      } catch (e) {
        if (own !== session) return;
        const cancelled = ctrl.signal.aborted && (e as { name?: string })?.name === 'AbortError';
        const error = cancelled ? null : e instanceof LockedPdfError ? strings.exportLocked(e.fileName) : strings.exportError;
        set({ busy: null, exportProgress: null, error });
      } finally {
        if (exportCtrl === ctrl) exportCtrl = null;
      }
    },

    /** Opens the share sheet (or downloads) for the exported PDF; call it from the user's tap. */
    async shareExport() {
      const file = state.exportReady;
      if (!file) return;
      try {
        const result = await deps.share(file);
        if (result !== 'cancelled' && state.exportReady === file) {
          exportedDoc = null;
          // the phone's share menu says nothing afterwards: a short "Gotowe"
          const notice = strings.sharedTitle;
          set({
            exportReady: null,
            exportSend: false,
            savedAt: Date.now(),
            notice,
            noticeCard: { notice, kind: 'success', title: notice, detail: strings.sharedDetail },
          });
        }
      } catch {
        set({ error: strings.exportError });
      }
    },

    /** The button on a "Zapisano" note: the phone's share menu, or (a computer) the PDF in a new tab. */
    async openSaved(file: File) {
      if (state.canShareFiles) {
        try {
          await deps.share(file);
        } catch {
          set({ error: strings.exportError });
        }
        return;
      }
      const url = URL.createObjectURL(file);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },

    /** "Cofnij" on the duck's note: the pages it turned or straightened go back (one undo step). */
    undoAutoFix() {
      const ids = autoIds;
      autoIds = new Set();
      const pages = history.present.pages.map((p) =>
        ids.has(p.id) ? { ...p, rotation: p.rotation === p.autoRotation ? (0 as const) : p.rotation, skewDeg: 0 } : p,
      );
      commit({ ...history.present, pages });
      set({ autoFixed: null });
    },

    dismissAutoFixed() {
      set({ autoFixed: null });
    },

    dismissNotice() {
      set({ notice: null });
    },

    openPreview(id: string) {
      set({ previewId: id });
    },

    /** Opens a page straight in Edytuj with a tool ("Zamaż ręcznie": Zakryj). */
    openPreviewWith(id: string, tool: 'cover') {
      set({ previewId: id, previewTool: tool });
    },

    /** A short note over the pages (it goes by itself). */
    showNotice(text: string) {
      set({ notice: text, noticeCard: null });
    },

    /** "Popraw tekst": the chosen page opens straight in Edytuj with the tool. */
    pickFixPage(id: string) {
      set({ fixPick: false, previewId: id, previewTool: 'fixText' });
    },

    cancelFixPick() {
      if (state.fixPick) set({ fixPick: false });
    },

    /** The preview took its starting tool. */
    takePreviewTool() {
      if (state.previewTool) set({ previewTool: null });
    },

    closePreview() {
      if (state.previewId !== null) set({ previewId: null });
      // "Podpisz": signed, the last step is saving
      if (state.signFlow) {
        set({ signFlow: false });
        actions.openSaveSheet();
      }
    },

    toggleSelecting() {
      set({ selecting: !state.selecting, selection: new Set(), tool: null });
    },

    /** "Obróć" (or "N do sprawdzenia": only the flagged pages): a tap turns a page. */
    startRotating(flaggedOnly = false) {
      set({ rotating: true, selecting: false, selection: new Set(), tool: null, filterFlagged: flaggedOnly, previewId: null });
    },

    endRotating() {
      set({ rotating: false, selecting: false, selection: new Set(), filterFlagged: false });
    },

    /** "Zmień nazwę": the open document's name, in "Moje dokumenty" and for the saved file. */
    renameDoc(name: string) {
      const clean = name
        .trim()
        .replace(/\.pdf$/i, '')
        .trim();
      if (!clean) return;
      docName = clean;
      docRenamed = true;
      if (docId && deps.library) void actions.renameStored(docId, clean);
      else set({});
    },

    /** "Wszystkie": every page shown (only the flagged ones while that filter is on); again: none. */
    selectAll() {
      const shown = state.filterFlagged ? history.present.pages.filter(isFlagged) : history.present.pages;
      const all = shown.length > 0 && shown.every((p) => state.selection.has(p.id));
      set({ selection: all ? new Set() : new Set(shown.map((p) => p.id)) });
    },

    /** "Duplikuj": a copy of each page right after it (its signatures and marks too); ends selecting. */
    duplicate(ids: Iterable<string>) {
      const valid = new Set(existing(ids));
      if (!valid.size) return;
      const pages = history.present.pages.flatMap((p) =>
        valid.has(p.id)
          ? [
              p,
              {
                ...p,
                id: crypto.randomUUID(),
                ...(p.stamps && { stamps: p.stamps.map((x) => ({ ...x, id: crypto.randomUUID() })) }),
                ...(p.marks && { marks: p.marks.map((x) => ({ ...x, id: crypto.randomUUID() })) }),
              },
            ]
          : [p],
      );
      commit({ pages }, { selection: new Set(), selecting: false });
    },

    toggleSelected(id: string) {
      const selection = new Set(state.selection);
      if (!selection.delete(id)) selection.add(id);
      set({ selection });
    },

    /** Clears the selection too, so actions never touch pages hidden by the filter. */
    setFilterFlagged(filterFlagged: boolean) {
      set({ filterFlagged, selection: new Set() });
    },

    /** Applies to the next analysis run. */
    setAutoRotate(autoRotate: boolean) {
      try {
        deps.storage?.setItem(AUTO_ROTATE_KEY, autoRotate ? '1' : '0');
      } catch {
        // private mode / blocked storage: keep the in-memory value only
      }
      set({ autoRotate });
    },

    /** "Wykrywaj puste strony"; applies to the next analysis run. */
    setDetectBlank(detectBlank: boolean) {
      try {
        deps.storage?.setItem(DETECT_BLANK_KEY, detectBlank ? '1' : '0');
      } catch {
        // private mode / blocked storage: keep the in-memory value only
      }
      set({ detectBlank });
    },

    /** Applies to the next analysis run. */
    setDeskew(deskew: boolean) {
      try {
        deps.storage?.setItem(DESKEW_KEY, deskew ? '1' : '0');
      } catch {
        // private mode / blocked storage: keep the in-memory value only
      }
      set({ deskew });
    },

    /**
     * "Zapisz kopię": everything kept on this phone in one .duckfix file, downloaded (iPhone: the
     * note's button shares it, as the share menu needs a fresh tap).
     */
    async saveBackup() {
      if (!deps.library || state.busy) return;
      if (saveTimer !== null) saveDocNow(); // the open document with its newest change
      set({ busy: 'backup', backupNote: null });
      try {
        const data = await collectBackup(deps.library, deps.storage ?? { getItem: () => null, setItem: () => {} }, STORAGE_NS);
        const file = new File([writeBackup(data)], backupFileName(), { type: 'application/octet-stream' });
        if (!deps.shareFirst) deps.download(file);
        set({
          busy: null,
          backupNote: {
            kind: 'success',
            title: strings.backupSavedTitle,
            detail: strings.backupSaved(data.docs.length, formatSize(file.size)),
            file,
          },
        });
      } catch {
        set({ busy: null, backupNote: { kind: 'error', title: strings.backupFailed } });
      }
    },

    /** "Wczytaj kopię": adds what the backup has and this phone does not (nothing here is removed). */
    async loadBackup(file: File) {
      if (!deps.library || state.busy) return;
      set({ busy: 'backup', backupNote: null });
      try {
        const data = await readBackup(file);
        const { added, skipped } = await restoreBackup(
          data,
          deps.library,
          deps.storage ?? { getItem: () => null, setItem: () => {} },
          STORAGE_NS,
        );
        libraryChanges++;
        await refreshLibrary();
        set({
          busy: null,
          backupNote: { kind: 'success', title: strings.backupLoadedTitle, detail: strings.backupLoaded(added, skipped) },
        });
      } catch (e) {
        const code = e instanceof BackupError ? e.code : null;
        const title = code === 'notBackup' ? strings.backupNotOne : code === 'newer' ? strings.backupNewer : strings.backupFailed;
        set({ busy: null, backupNote: { kind: 'error', title } });
      }
    },

    dismissError() {
      set({ error: null });
    },

    /** Reopens the newest kept document ("Wróć do ostatniego dokumentu"). */
    restore() {
      const last = state.library[0];
      if (last) void actions.openStored(last.id);
    },

    /** Opens a document from "Moje dokumenty" where it was left, and finishes analyzing its pages. */
    async openStored(id: string) {
      if (state.busy || !deps.library) return;
      set({ busy: 'opening', error: null });
      const s = await deps.library.load(id);
      if (!s) {
        set({ busy: null, error: strings.docMissing });
        void refreshLibrary();
        return;
      }
      actions.load(s.doc, s.sources);
      docId = id;
      docName = state.library.find((m) => m.id === id)?.name ?? null;
      docRenamed = false;
      set({ docsOpen: false });
    },

    openDocs() {
      set({ docsOpen: true });
      void refreshLibrary()?.then(fillThumbs);
    },

    closeDocs() {
      set({ docsOpen: false });
    },

    /** "Zapisz PDF" from the list: the document opens with the save sheet. */
    async saveStored(id: string) {
      await actions.openStored(id);
      if (state.phase !== 'home') actions.openSaveSheet();
    },

    /** "Kompresuj" from the list. */
    async compressStored(id: string) {
      await actions.openStored(id);
      if (state.phase !== 'home') actions.runTool('compress');
    },

    /** "Udostępnij" from the list: the document opens and is made ready to send (one more tap sends it). */
    async shareStored(id: string) {
      await actions.openStored(id);
      if (state.phase !== 'home') await actions.export(state.exportOptions, { send: true });
    },

    /** "Duplikuj": a copy kept beside it, "… (kopia)". */
    async duplicateStored(id: string) {
      if (!deps.library) return;
      const meta = state.library.find((m) => m.id === id);
      const s = await deps.library.load(id);
      if (!meta || !s) return;
      libraryChanges++;
      try {
        await deps.library.save({ ...meta, id: crypto.randomUUID(), name: strings.docCopyName(meta.name), updatedAt: Date.now() }, s);
      } catch {
        set({ error: strings.genericError }); // storage blocked or full: no copy was made
      }
      await refreshLibrary();
    },

    async renameStored(id: string, name: string) {
      const clean = name.trim();
      if (!clean || !deps.library) return;
      if (id === docId) docName = clean;
      libraryChanges++;
      set({ library: state.library.map((m) => (m.id === id ? { ...m, name: clean } : m)) });
      await deps.library.patch(id, { name: clean });
      await refreshLibrary();
    },

    async removeStored(id: string) {
      if (!deps.library || id === docId) return;
      const library = state.library.filter((m) => m.id !== id);
      libraryChanges++;
      set({ library, restorable: library.length > 0 });
      await deps.library.remove(id);
      await refreshLibrary();
    },

    /** "Nowy folder": made with the name typed (empty: none); its id. */
    async createFolder(name: string): Promise<string | null> {
      const clean = name.trim();
      if (!clean || !deps.library) return null;
      const folder = { id: crypto.randomUUID(), name: clean };
      libraryChanges++;
      const folders = [...state.folders, folder];
      set({ folders });
      await deps.library.saveFolders(folders);
      return folder.id;
    },

    async renameFolder(id: string, name: string) {
      const clean = name.trim();
      if (!clean || !deps.library) return;
      libraryChanges++;
      const folders = state.folders.map((f) => (f.id === id ? { ...f, name: clean } : f));
      set({ folders });
      await deps.library.saveFolders(folders);
    },

    /** "Usuń folder": its documents stay, straight in "Moje dokumenty". */
    async removeFolder(id: string) {
      const lib = deps.library;
      if (!lib) return;
      libraryChanges++;
      const inside = state.library.filter((m) => m.folder === id);
      const folders = state.folders.filter((f) => f.id !== id);
      set({ folders, library: state.library.map((m) => (m.folder === id ? { ...m, folder: undefined } : m)) });
      await lib.saveFolders(folders);
      for (const m of inside) await lib.patch(m.id, { folder: undefined });
    },

    /** "Przenieś do folderu" (null: out of any folder). */
    async moveToFolder(docIdToMove: string, folder: string | null) {
      if (!deps.library) return;
      libraryChanges++;
      set({ library: state.library.map((m) => (m.id === docIdToMove ? { ...m, folder: folder ?? undefined } : m)) });
      await deps.library.patch(docIdToMove, { folder: folder ?? undefined });
    },

    /** Writes a pending debounced doc save now (the page is being hidden / may be killed). */
    flushSession() {
      if (saveTimer !== null) saveDocNow();
    },

    /** Starts the text recognition in the background (on the home screen), so a document does not wait for it. */
    warmUp() {
      void getDetector().catch(() => {}); // no internet the first time: the document tries again
    },

    openDiagnostics() {
      set({ diagnostics: true });
    },

    closeDiagnostics() {
      set({ diagnostics: false });
    },

    /** Metrics report for the open document (analysis results since it was opened or restored). */
    metricsReport(device: string): string {
      return metrics.report(history.present, device);
    },
  };

  void refreshLibrary();

  return {
    ...actions,
    getState: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

export type AppStore = ReturnType<typeof createAppStore>;
export type AppActions = Omit<AppStore, 'getState' | 'subscribe'>;

const StoreContext = createContext<AppStore | null>(null);

export function AppStoreProvider({ store, children }: { store: AppStore; children: ReactNode }) {
  return createElement(StoreContext.Provider, { value: store }, children);
}

export function useAppStore(): AppState & AppActions & { getSource(fileId: string): SourceFile | undefined } {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useAppStore outside AppStoreProvider');
  const state = useSyncExternalStore(store.subscribe, store.getState);
  return useMemo(() => ({ ...store, ...state, getSource: (id: string) => state.sources.get(id) }), [store, state]);
}

export const isFlagged = (p: Page): boolean => p.flags.length > 0;
