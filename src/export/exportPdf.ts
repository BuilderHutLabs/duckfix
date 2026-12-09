import { watermarkSpots, type WatermarkStyle } from './watermark';
import {
  EncryptedPDFError,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFObjectCopier,
  PDFRef,
  degrees,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import { effectiveRotation, type Doc, type Page } from '../model/document';
import type { SourceFile } from '../import/importFiles';
import { DICTS, strings } from '../i18n';
import type { OcrEngine } from './ocr';
import { guard, isAbort } from './guard';
import { copyOutlines, fixLinks, markLinks, type PageMap } from './links';

/** Longest wait for the text of one page (OCR that cannot load its language files never answers). */
export const OCR_PAGE_MS = 60_000;

export type Rasterizer = (
  page: Page,
  source: SourceFile,
  /** Quality level (0 = full quality). */
  opts?: { compress: number },
) => Promise<{ bytes: Uint8Array; format: 'png' | 'jpg'; widthPt: number; heightPt: number }>;

/**
 * Draws a page's signatures, stamps and "Edytuj" marks (no covers) as one see-through picture of
 * the page as seen, so they can go on top of the original PDF page.
 */
export type OverlayPainter = (page: Page, source: SourceFile) => Promise<{ png: Uint8Array }>;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The "(poprawiony)" suffix of any language, plus " (1)" that Android may add. */
const ANY_SUFFIX = new RegExp(
  `(${Object.values(DICTS)
    .map((d) => escapeRe(d.exportSuffix))
    .join('|')})( \\(\\d+\\))?$`,
);

/** The "Kopia dla…" text as a picture (PNG with transparency) and its size in pixels. */
export interface WatermarkImage {
  png: Uint8Array;
  width: number;
  height: number;
  /** How it lies on the page and how see-through it is (missing: three diagonal lines, 20 %). */
  style?: WatermarkStyle;
  opacity?: number;
}

/**
 * Draws the watermark three times along the page diagonal, as seen (a page shown turned by its
 * /Rotate gets the text turned back, so it always reads bottom-left to top-right).
 */
function drawWatermark(page: PDFPage, image: PDFImage, mark: WatermarkImage, rotation: number) {
  const { width: W, height: H } = page.getSize();
  const turned = rotation % 180 !== 0;
  const vw = turned ? H : W;
  const vh = turned ? W : H;
  const diag = Math.hypot(vw, vh);
  const { length, spots } = watermarkSpots(mark.style ?? 'diagonal');
  const L = diag * length;
  const h = (L * mark.height) / mark.width;
  // angle as seen, then in the page's own space (the viewer turns the page clockwise by `rotation`)
  const seen = Math.atan2(vh, vw);
  const phi = seen + (rotation * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const side = Math.min(vw, vh);
  for (const [k, a] of spots) {
    // centre of this line: the page centre moved across the diagonal (and along it, for tiles)
    const off = k * side;
    const along = a * side;
    const cx = W / 2 - sin * off + cos * along;
    const cy = H / 2 + cos * off + sin * along;
    // drawImage turns around the picture's bottom-left corner
    const x = cx - (cos * L) / 2 + (sin * h) / 2;
    const y = cy - (sin * L) / 2 - (cos * h) / 2;
    page.drawImage(image, { x, y, width: L, height: h, rotate: degrees((phi * 180) / Math.PI), opacity: mark.opacity ?? 0.2 });
  }
}

export function exportFileName(original: string, suffix: string = strings.exportSuffix): string {
  // a corrected file opened again keeps one suffix
  const base = original.replace(/\.[^./\\]*$/, '').replace(ANY_SUFFIX, '');
  return `${base}${suffix}.pdf`;
}

function needsRaster(page: Page): boolean {
  return (
    page.source.kind === 'image' ||
    page.skewDeg !== 0 ||
    (page.filter !== undefined && page.filter !== 'color') ||
    (page.stamps?.length ?? 0) > 0 ||
    (page.marks?.length ?? 0) > 0 ||
    page.crop !== undefined
  );
}

/**
 * Marks, signatures and stamps on an otherwise untouched PDF page can lie on top of it as a
 * picture: the page keeps its own text and sharpness. A cover must really remove what is under it,
 * so a page with one is still saved as an image.
 */
function overlayable(page: Page): boolean {
  return (
    page.source.kind === 'pdf' &&
    page.skewDeg === 0 &&
    (page.filter === undefined || page.filter === 'color') &&
    page.crop === undefined &&
    ((page.stamps?.length ?? 0) > 0 || (page.marks?.length ?? 0) > 0) &&
    !(page.marks ?? []).some((m) => m.kind === 'cover')
  );
}

/**
 * Where the overlay picture goes in the page's own space so that it covers `box` and reads upright
 * once a viewer turns the page clockwise by `rotation` (drawImage turns around the picture's
 * bottom-left corner, anticlockwise).
 */
export function overlayPlacement(
  box: { x: number; y: number; width: number; height: number },
  rotation: number,
): { x: number; y: number; width: number; height: number; rotate: number } {
  const r = (((rotation % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const { x, y, width: W, height: H } = box;
  const turned = r % 180 !== 0;
  const corner = { 0: [x, y], 90: [x + W, y], 180: [x + W, y + H], 270: [x, y + H] }[r];
  return { x: corner[0], y: corner[1], width: turned ? H : W, height: turned ? W : H, rotate: r };
}

/** A source PDF still locked by a password: saving it needs it opened again with "Odblokuj". */
export class LockedPdfError extends Error {
  constructor(readonly fileName: string) {
    super(`${fileName}: locked`);
    this.name = 'LockedPdfError';
  }
}

/**
 * A PDF page copied as is keeps its own text; anything else has none until OCR adds it. A smaller
 * file (`compress`) makes every page a picture: its own text is gone, so it is recognized again.
 */
function hasOwnText(page: Page, overlay: boolean, compress: number): boolean {
  if (compress > 0) return false;
  return page.source.kind === 'pdf' && page.source.hasTextLayer && (!needsRaster(page) || (overlay && overlayable(page)));
}

export async function exportPdf(
  doc: Doc,
  sources: Map<string, SourceFile>,
  rasterize: Rasterizer,
  /** Called after each page with (pages done, total pages). */
  onProgress?: (done: number, total: number) => void,
  opts: {
    compress?: number;
    ocr?: OcrEngine;
    signal?: AbortSignal;
    watermark?: WatermarkImage;
    overlay?: OverlayPainter;
    /** OCR failed or took too long: the pages are saved without their searchable text. */
    onOcrMissing?: () => void;
  } = {},
): Promise<Uint8Array> {
  const compress = opts.compress ?? 0;
  let ocr = opts.ocr;
  opts.signal?.throwIfAborted();
  const out = await PDFDocument.create();
  const mark = opts.watermark;
  const markImage = mark ? await out.embedPng(mark.png) : null;
  const loaded = new Map<string, Promise<PDFDocument>>();
  const loadSource = (fileId: string, source: SourceFile): Promise<PDFDocument> => {
    let p = loaded.get(fileId);
    if (!p) {
      p = source.blob.arrayBuffer().then((buf) =>
        PDFDocument.load(buf).then(
          (d) => {
            markLinks(d); // links remember their target pages as numbers (see links.ts)
            return d;
          },
          (e: unknown) => {
            // (the class may come from another copy of the library: its message tells it too)
            const locked = e instanceof EncryptedPDFError || /is encrypted/.test((e as Error)?.message ?? '');
            throw locked ? new LockedPdfError(source.name) : e;
          },
        ),
      );
      loaded.set(fileId, p);
    }
    return p;
  };

  const total = doc.pages.length;
  let done = 0;
  /** Where each source page went (links and bookmarks lead there), and the file of each copied page. */
  const pageMap: PageMap = new Map();
  const fileOf = new Map<string, string>();
  const placed = (page: Page, ref: PDFPage['ref']) => {
    if (page.source.kind !== 'pdf') return;
    const key = `${page.source.fileId}:${page.source.pageIndex}`;
    if (!pageMap.has(key)) pageMap.set(key, ref);
  };
  for (const page of doc.pages) {
    const source = sources.get(page.source.fileId);
    if (!source) throw new Error(`Missing source file ${page.source.fileId}`);

    // with OCR, a scanned PDF page without text is rasterized too, so it can be recognized
    const ocrThis = ocr && !hasOwnText(page, !!opts.overlay, compress);
    const onTop = !!opts.overlay && compress === 0 && !ocrThis && overlayable(page);
    if (compress > 0 || (needsRaster(page) && !onTop) || ocrThis) {
      const r = await rasterize(page, source, { compress });
      const image = r.format === 'png' ? await out.embedPng(r.bytes) : await out.embedJpg(r.bytes);
      const outPage = out.addPage([r.widthPt, r.heightPt]);
      placed(page, outPage.ref);
      outPage.drawImage(image, { x: 0, y: 0, width: r.widthPt, height: r.heightPt });
      if (ocrThis && ocr) {
        // a page that originally had text and is now an image (compress/skew) also gets recognized
        try {
          const image = new Blob([r.bytes as BlobPart], { type: `image/${r.format === 'png' ? 'png' : 'jpeg'}` });
          const layer = await guard(ocr.textLayer(image), opts.signal, OCR_PAGE_MS);
          const [text] = await out.embedPdf(layer);
          outPage.drawPage(text, { x: 0, y: 0, width: r.widthPt, height: r.heightPt });
        } catch (e) {
          if (isAbort(e)) throw e;
          // no text for this page, and none tried for the rest (it would wait as long again)
          ocr = undefined;
          opts.onOcrMissing?.();
        }
      }
      if (mark && markImage) drawWatermark(outPage, markImage, mark, 0);
    } else if (page.source.kind === 'pdf') {
      const src = await loadSource(page.source.fileId, source);
      const [copied] = await out.copyPages(src, [page.source.pageIndex]);
      // copyPages keeps the source /Rotate; set the absolute effective value.
      copied.setRotation(degrees(effectiveRotation(page)));
      out.addPage(copied);
      placed(page, copied.ref);
      fileOf.set(copied.ref.toString(), page.source.fileId);
      if (onTop && opts.overlay) {
        const { png } = await opts.overlay(page, source);
        const at = overlayPlacement(copied.getCropBox(), effectiveRotation(page));
        copied.drawImage(await out.embedPng(png), { ...at, rotate: degrees(at.rotate) });
      }
      if (mark && markImage) drawWatermark(copied, markImage, mark, effectiveRotation(page));
    }
    onProgress?.(++done, total);
    opts.signal?.throwIfAborted();
  }
  fixLinks(out, fileOf, pageMap);
  // bookmarks of each PDF, in the order its pages first come
  const files: Array<{ fileId: string; src: PDFDocument }> = [];
  for (const page of doc.pages) {
    if (page.source.kind !== 'pdf' || files.some((f) => f.fileId === page.source.fileId)) continue;
    const source = sources.get(page.source.fileId);
    const src = source ? await loadSource(page.source.fileId, source).catch(() => null) : null;
    if (src) files.push({ fileId: page.source.fileId, src });
  }
  copyOutlines(out, files, pageMap);
  await keepForm(out, loaded);
  return out.save();
}

/**
 * Pages copied as they are bring their form fields along, but the list of fields lives in the
 * document, not in a page: without it the fields are only pictures. The list is made again from the
 * fields on the pages kept (a page saved as a picture has its filled-in values in that picture).
 */
async function keepForm(out: PDFDocument, loaded: Map<string, Promise<PDFDocument>>): Promise<void> {
  const forms: Array<{ src: PDFDocument; form: PDFDict }> = [];
  for (const p of loaded.values()) {
    const src = await p;
    const form = src.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
    if (form) forms.push({ src, form });
  }
  if (!forms.length) return;
  const roots = new Set<PDFRef>();
  for (const page of out.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    for (let i = 0; i < (annots?.size() ?? 0); i++) {
      let ref = annots!.get(i);
      if (!(ref instanceof PDFRef)) continue;
      let dict = out.context.lookupMaybe(ref, PDFDict);
      if (dict?.get(PDFName.of('Subtype')) !== PDFName.of('Widget')) continue;
      // the field is the topmost parent of the widget
      for (let parent = dict.get(PDFName.of('Parent')); parent instanceof PDFRef; parent = dict.get(PDFName.of('Parent'))) {
        const up = out.context.lookupMaybe(parent, PDFDict);
        if (!up) break;
        ref = parent;
        dict = up;
      }
      roots.add(ref as PDFRef);
    }
  }
  if (!roots.size) return;
  const acro = out.context.obj({ Fields: [...roots] });
  // looks of the fields (fonts, default text style) from the first form
  const { src, form } = forms[0];
  const copier = PDFObjectCopier.for(src.context, out.context);
  for (const key of ['DA', 'DR', 'NeedAppearances', 'Q']) {
    const v = form.get(PDFName.of(key));
    if (v) acro.set(PDFName.of(key), copier.copy(v));
  }
  out.catalog.set(PDFName.of('AcroForm'), out.context.register(acro));
}
