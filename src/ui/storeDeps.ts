import { loadLanguage, setLanguage, type Lang } from '../i18n';
import { applySavedLook } from './theme';
import type { OcrEngine } from '../export/ocr';
import { exportImages } from '../export/images';
import { pageLines, pageText, pdfWords } from '../export/pageText';
import { WM_OPACITY, watermarkPng, type WatermarkSpec } from '../export/watermark';
import type { OcrLine } from '../edit/personal';
import type { Doc, Page } from '../model/document';
import { importFiles, type ImportOptions, type SourceFile } from '../import/importFiles';
import { forgetPdf } from '../imaging/render';
import { analyzePages } from '../pipeline/analyze';
import type { OrientationDetector } from '../orientation/detector';
import { browserOverlay, browserRasterizer, pageShape } from '../export/rasterize';
import { canShareFiles, downloadFile, prefersShareSheet, shareOrDownload } from '../export/share';
import { indexedDbLibrary, type DocLibrary } from '../storage/library';
import { docThumbnail } from '../storage/docThumb';
import { keepStorage } from '../storage/persist';

/*
 * What the store needs from the outside world (files, PDF, text recognition, storage), so tests can
 * hand it fakes; browserDeps is the real thing.
 */

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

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
  /** Asks the browser to keep the documents (not cleared when the phone is short of room). */
  keepStorage?(): Promise<boolean>;
  /** The saved look and language put to work at once (after a backup brought other ones). */
  applySettings?(): void;
}

function browserStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function browserDeps(): StoreDeps {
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
    keepStorage: () => keepStorage(),
    applySettings: () => {
      applySavedLook();
      setLanguage(loadLanguage());
    },
  };
}
