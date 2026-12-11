import type { Page, Rotation, SourceRef } from '../model/document';
import type { PDFPageProxy } from 'pdfjs-dist';
import { forgetPdf, getPdf, pdfOps } from '../imaging/render';
import { ImportError } from './errors';

export interface SourceFile {
  id: string;
  name: string;
  type: 'pdf' | 'image';
  blob: Blob;
  /**
   * The PDF carries an electronic signature (podpis zaufany, a qualified one): any change, even a
   * turned page, makes it invalid, and a file saved from DuckFix is a new file without it.
   */
  signed?: boolean;
}

const IMAGE_EXT = /\.(jpe?g|png|webp|heic)$/i;
/** With this much text a page reads by its own text without looking further. */
const TEXT_LAYER_MIN_ITEMS = 20;
/** A picture over this share of the page makes a page with a little text a scan (its note is not its content). */
const SCAN_COVER = 0.5;

function detectType(file: File): 'pdf' | 'image' | null {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'pdf';
  if (file.type.startsWith('image/') || IMAGE_EXT.test(file.name)) return 'image';
  return null;
}

function normalizeRotation(deg: number): Rotation {
  return ((((Math.round(deg / 90) * 90) % 360) + 360) % 360) as Rotation;
}

function newPage(source: SourceRef): Page {
  return {
    id: crypto.randomUUID(),
    source,
    rotation: 0,
    skewDeg: 0,
    flags: [],
    autoRotation: null,
    analyzed: false,
  };
}

type Matrix = [number, number, number, number, number, number];

const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Share of the page the largest picture on it covers (a scan is one picture over the whole page). */
async function pictureCover(p: PDFPageProxy): Promise<number> {
  const OPS = await pdfOps();
  const { fnArray, argsArray } = await p.getOperatorList();
  const [x0, y0, x1, y1] = p.view;
  const pageArea = Math.abs((x1 - x0) * (y1 - y0)) || 1;
  const stack: Matrix[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  let best = 0;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i] as unknown[];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = times(ctm, args as Matrix);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (Array.isArray(args?.[0])) ctm = times(ctm, args[0] as Matrix);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) {
      // a picture fills the unit square of the current matrix
      best = Math.max(best, Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]) / pageArea);
    }
  }
  return best;
}

/**
 * Whether a page reads by its own text: plenty of text, or a little text on a page that is not a
 * scan (three short lines keep their exact spelling instead of being read again by OCR).
 */
async function textLayerOf(p: PDFPageProxy, items: number, chars: number): Promise<boolean> {
  if (items > TEXT_LAYER_MIN_ITEMS) return true;
  if (chars === 0) return false;
  try {
    return (await pictureCover(p)) < SCAN_COVER;
  } catch {
    return false;
  }
}

async function importPdf(source: SourceFile): Promise<Page[]> {
  let pdf;
  try {
    pdf = await getPdf(source);
  } catch (e) {
    const name = (e as { name?: string })?.name;
    throw new ImportError(name === 'PasswordException' ? 'encrypted' : 'corrupt', `${source.name}: ${name ?? 'error'}`);
  }
  try {
    const pages: Page[] = [];
    for (let i = 0; i < pdf.numPages; i++) {
      const p = await pdf.getPage(i + 1);
      const text = await p.getTextContent();
      let chars = 0;
      for (const item of text.items) if ('str' in item) chars += item.str.replace(/\s+/g, '').length;
      const hasTextLayer = await textLayerOf(p, text.items.length, chars);
      pages.push(
        newPage({
          kind: 'pdf',
          fileId: source.id,
          pageIndex: i,
          baseRotation: normalizeRotation(p.rotate),
          hasTextLayer,
          textChars: chars,
        }),
      );
      p.cleanup();
    }
    return pages;
  } catch (e) {
    await forgetPdf(source.id);
    throw new ImportError('corrupt', `${source.name}: ${(e as Error).message}`);
  }
}

/**
 * "Odblokuj": a locked PDF opened with its password and kept without it (the library that can do it
 * is loaded only here). A wrong password says so.
 */
async function unlockPdf(file: File, password: string): Promise<Blob> {
  const { PDFDocument, PDFInvalidObject, PDFName, PDFStream } = await import('@cantoo/pdf-lib');
  let doc;
  try {
    doc = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { password, updateMetadata: false });
  } catch {
    throw new ImportError('wrongPassword', file.name, file);
  }
  // Its contents are read without the lock now. A file whose list of objects is itself packed (as
  // Acrobat and qpdf save) keeps that old list as an object, and it still names the lock: left in,
  // the copy kept would look locked to the saving library and every save would fail.
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    let type: string | undefined;
    if (obj instanceof PDFStream) type = obj.dict.get(PDFName.of('Type'))?.toString();
    else if (obj instanceof PDFInvalidObject) {
      // kept as raw bytes (it cannot be read once unlocked): its own header says what it was
      const raw = new Uint8Array(obj.sizeInBytes());
      obj.copyBytesInto(raw, 0);
      type = /\/Type\s*(\/XRef|\/ObjStm)\b/.exec(new TextDecoder('latin1').decode(raw.subarray(0, 600)))?.[1];
    }
    if (type === '/XRef' || type === '/ObjStm') doc.context.delete(ref);
  }
  delete doc.context.trailerInfo.Encrypt;
  const bytes = await doc.save({ useObjectStreams: false });
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

/** Whether a PDF names a lock anywhere (a cheap look at its bytes; its dictionaries are never packed). */
function holds(bytes: Uint8Array, text: string): boolean {
  const needle = Array.from(text, (c) => c.charCodeAt(0));
  outer: for (let i = 0; i + needle.length <= bytes.length; i++) {
    for (let k = 0; k < needle.length; k++) if (bytes[i + k] !== needle[k]) continue outer;
    return true;
  }
  return false;
}

async function namesLock(file: File): Promise<boolean> {
  return holds(new Uint8Array(await file.arrayBuffer()), '/Encrypt');
}

/**
 * A signature that was made, not just an empty field to sign in: its value says which bytes it
 * covers (/ByteRange). Signers write it in plain text, never in a compressed object stream, since
 * they fill it in after the file is written.
 */
export async function isSigned(file: Blob): Promise<boolean> {
  return holds(new Uint8Array(await file.arrayBuffer()), '/ByteRange');
}

/**
 * A PDF locked only by its owner (it opens without a password, with limits such as no editing):
 * shown as usual, but the saving library refuses a locked file, so the copy kept is unlocked the
 * same way "Odblokuj" does, with the empty open password. One that needs a password stays as it is
 * and its password is asked for.
 */
async function withoutOwnerLock(file: File): Promise<Blob> {
  if (!(await namesLock(file))) return file;
  try {
    return await unlockPdf(file, '');
  } catch {
    return file;
  }
}

export interface ImportOptions {
  /** Passwords of locked PDFs ("Odblokuj"). */
  passwords?: Map<File, string>;
  /** Whether a picture can be shown (test seam; the browser decodes it). */
  canDecodeImage?: (blob: Blob) => Promise<boolean>;
}

/** The browser shows the picture: a damaged file (or a format it cannot read) is told at once. */
async function browserDecodes(blob: Blob): Promise<boolean> {
  if (typeof createImageBitmap !== 'function') return true;
  try {
    (await createImageBitmap(blob)).close();
    return true;
  } catch {
    return false;
  }
}

export interface Imported {
  sources: SourceFile[];
  pages: Page[];
  /** Files left out because they cannot be read (damaged), named for the user; the rest opened. */
  skipped: string[];
}

export async function importFiles(files: File[], opts: ImportOptions = {}): Promise<Imported> {
  const sources: SourceFile[] = [];
  const pages: Page[] = [];
  const skipped: string[] = [];
  const decodes = opts.canDecodeImage ?? browserDecodes;
  try {
    for (const file of files) {
      const type = detectType(file);
      if (!type) throw new ImportError('unsupported', file.name);
      const password = type === 'pdf' ? opts.passwords?.get(file) : undefined;
      const blob = password !== undefined ? await unlockPdf(file, password) : type === 'pdf' ? await withoutOwnerLock(file) : file;
      const source: SourceFile = { id: crypto.randomUUID(), name: file.name, type, blob };
      if (type === 'pdf' && (await isSigned(file))) source.signed = true;
      let added: Page[];
      try {
        if (type === 'pdf') added = await importPdf(source);
        else if (await decodes(blob)) added = [newPage({ kind: 'image', fileId: source.id })];
        else throw new ImportError('corrupt', file.name);
      } catch (e) {
        if (e instanceof ImportError && e.code === 'encrypted') e.file = file; // the password is asked for this one
        // one damaged file among others: the rest still open, and the user is told which was left out
        if (e instanceof ImportError && e.code === 'corrupt' && files.length > 1) {
          skipped.push(file.name);
          continue;
        }
        throw e;
      }
      pages.push(...added);
      sources.push(source);
    }
    if (pages.length === 0 && skipped.length > 0) throw new ImportError('corrupt', skipped.join(', '));
  } catch (e) {
    // all-or-nothing: do not leak cached documents of already imported files
    await Promise.all(sources.map((s) => forgetPdf(s.id)));
    throw e;
  }
  return { sources, pages, skipped };
}
