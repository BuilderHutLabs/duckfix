// @vitest-environment node
import { PDFDocument, PDFHexString, PDFName, PDFNumber, StandardFonts, degrees } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { ImportError } from '../../src/import/errors';
import { importFiles } from '../../src/import/importFiles';
import { setPdfjsLoader } from '../../src/imaging/render';

beforeAll(() => {
  setPdfjsLoader(() => import('pdfjs-dist/legacy/build/pdf.mjs'));
});

function pdfFile(bytes: Uint8Array, name = 'a.pdf'): File {
  return new File([bytes as BlobPart], name, { type: 'application/pdf' });
}

async function threePagePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 3; i++) doc.addPage([200, 300]);
  doc.getPage(1).setRotation(degrees(90));
  return doc.save();
}

// pdf-lib cannot encrypt; we add an /Encrypt dict (Standard handler, bogus
// O/U entries) to the trailer, which is enough for pdf.js to ask for a password.
async function encryptedPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 300]);
  const ctx = doc.context;
  const hex32 = PDFHexString.of('00'.repeat(32));
  const encrypt = ctx.obj({
    Filter: 'Standard',
    V: 1,
    R: 2,
    O: hex32,
    U: hex32,
    P: PDFNumber.of(-4),
  });
  ctx.trailerInfo.Encrypt = ctx.register(encrypt);
  const id = PDFHexString.of('11'.repeat(16));
  ctx.trailerInfo.ID = ctx.obj([id, id]);
  return doc.save({ useObjectStreams: false });
}

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) =>
  c.charCodeAt(0),
);

/** One page with a few short lines of real text; with `scan`, a picture over the whole page under them. */
async function shortTextPdf(lines: string[], scan = false): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  if (scan) page.drawImage(await doc.embedPng(PNG), { x: 0, y: 0, width: 595, height: 842 });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  lines.forEach((t, i) => page.drawText(t, { x: 50, y: 800 - i * 20, size: 12, font }));
  return doc.save();
}

/** A PDF with an electronic signature (as gov.pl or a qualified signature leaves it): a signature field with a value. */
async function signedPdf(withValue = true): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 300]);
  const ctx = doc.context;
  const field: Record<string, unknown> = {
    FT: 'Sig',
    T: PDFHexString.fromText('Podpis1'),
    Type: 'Annot',
    Subtype: 'Widget',
    Rect: [0, 0, 0, 0],
    P: page.ref,
  };
  if (withValue) {
    field.V = ctx.register(
      ctx.obj({
        Type: 'Sig',
        Filter: 'Adobe.PPKLite',
        SubFilter: 'ETSI.CAdES.detached',
        ByteRange: [0, 100, 200, 50],
        Contents: PDFHexString.of('00'.repeat(64)),
      }),
    );
  }
  const ref = ctx.register(ctx.obj(field as never));
  page.node.set(PDFName.of('Annots'), ctx.obj([ref]));
  doc.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [ref], SigFlags: 3 }));
  return doc.save({ useObjectStreams: false });
}

describe('importFiles', () => {
  it('a page with three short lines of its own text counts as text, letters counted', async () => {
    const { pages } = await importFiles([pdfFile(await shortTextPdf(['O0I1l5S8B', 'example+qa@example.test', 'Ref 7']))]);
    expect(pages[0].source).toMatchObject({ hasTextLayer: true, textChars: 9 + 23 + 4 });
  });

  it('a scan with a short printed note on it is still a scan (read by OCR), its letters counted', async () => {
    const { pages } = await importFiles([pdfFile(await shortTextPdf(['Scanned 2026-12-01'], true))]);
    expect(pages[0].source).toMatchObject({ hasTextLayer: false, textChars: 17 });
  });

  it('imports pdf pages with baseRotation from /Rotate', async () => {
    const { sources, pages } = await importFiles([pdfFile(await threePagePdf())]);
    expect(sources).toHaveLength(1);
    expect(sources[0].type).toBe('pdf');
    expect(pages).toHaveLength(3);
    const rots = pages.map((p) => (p.source.kind === 'pdf' ? p.source.baseRotation : -1));
    expect(rots).toEqual([0, 90, 0]);
    const p = pages[1];
    expect(p.source).toMatchObject({ kind: 'pdf', fileId: sources[0].id, pageIndex: 1, hasTextLayer: false });
    expect(p).toMatchObject({ rotation: 0, skewDeg: 0, flags: [], autoRotation: null, analyzed: false });
    expect(new Set(pages.map((x) => x.id)).size).toBe(3);
  });

  it('rejects encrypted pdf with code encrypted', async () => {
    const err = await importFiles([pdfFile(await encryptedPdf())]).catch((e) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect(err.code).toBe('encrypted');
  });

  it('rejects random bytes as corrupt', async () => {
    const bytes = new Uint8Array(512).map((_, i) => (i * 37 + 11) % 256);
    const err = await importFiles([pdfFile(bytes, 'junk.pdf')]).catch((e) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect(err.code).toBe('corrupt');
  });

  it('a picture that cannot be read, among good files: left out at once and named; the good pages open', async () => {
    const broken = new File([new Uint8Array([1, 2, 3])], 'zepsute.png', { type: 'image/png' });
    const good = pdfFile(await threePagePdf(), 'umowa.pdf');
    const canDecodeImage = async (b: Blob) => b.size > 10;
    const { sources, pages, skipped } = await importFiles([good, broken], { canDecodeImage });
    expect(pages).toHaveLength(3);
    expect(sources.map((s) => s.name)).toEqual(['umowa.pdf']);
    expect(skipped).toEqual(['zepsute.png']);
  });

  it('a damaged PDF among good files is left out the same way', async () => {
    const junk = pdfFile(
      new Uint8Array(512).map((_, i) => (i * 37 + 11) % 256),
      'junk.pdf',
    );
    const { pages, skipped } = await importFiles([pdfFile(await threePagePdf()), junk]);
    expect(pages).toHaveLength(3);
    expect(skipped).toEqual(['junk.pdf']);
  });

  it('only an unreadable picture: says it cannot be read (nothing opens)', async () => {
    const broken = new File([new Uint8Array([1, 2, 3])], 'zepsute.png', { type: 'image/png' });
    const err = await importFiles([broken], { canDecodeImage: async () => false }).catch((e) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect(err.code).toBe('corrupt');
  });

  it('rejects unsupported file types', async () => {
    const f = new File(['hello'], 'a.txt', { type: 'text/plain' });
    const err = await importFiles([f]).catch((e) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect(err.code).toBe('unsupported');
  });

  it('imports an image as a single page, by extension when MIME is empty', async () => {
    const f = new File([new Uint8Array([1, 2, 3])], 'scan.HEIC', { type: '' });
    const { sources, pages } = await importFiles([f]);
    expect(sources[0].type).toBe('image');
    expect(pages).toHaveLength(1);
    expect(pages[0].source).toEqual({ kind: 'image', fileId: sources[0].id });
  });
});

describe('importFiles: a PDF with a password ("Odblokuj")', () => {
  const locked = async () => {
    const { encryptPdf } = await import('../../src/export/encrypt');
    const doc = await PDFDocument.create();
    doc.addPage([200, 300]);
    doc.addPage([200, 300]);
    return pdfFile(await encryptPdf(await doc.save(), 'tajne'), 'zamkniety.pdf');
  };

  it('without the password: says which file is locked', async () => {
    const file = await locked();
    const err = await importFiles([file]).catch((e) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect(err.code).toBe('encrypted');
    expect(err.file).toBe(file);
  });

  it('with the right password: opens, and the file kept is no longer locked', async () => {
    const file = await locked();
    const { sources, pages } = await importFiles([file], { passwords: new Map([[file, 'tajne']]) });
    expect(pages).toHaveLength(2);
    const text = new TextDecoder('latin1').decode(new Uint8Array(await sources[0].blob.arrayBuffer()));
    expect(text).not.toMatch(/\/Encrypt/);
  });

  it('a file locked by another program (two passwords, object streams): opens with the open password and can be saved', async () => {
    const { PDFDocument: Cantoo, StandardFonts: Fonts } = await import('@cantoo/pdf-lib');
    const doc = await Cantoo.create();
    const font = await doc.embedFont(Fonts.Helvetica);
    for (let i = 0; i < 3; i++) doc.addPage([200, 300]).drawText(`Strona ${i + 1}`, { x: 20, y: 250, size: 12, font });
    doc.encrypt({
      userPassword: 'otworz',
      ownerPassword: 'wlasciciel',
      permissions: { printing: 'lowResolution', copying: false, modifying: false },
    });
    const file = pdfFile(await doc.save({ useObjectStreams: true }), 'obcy.pdf');

    const { sources, pages } = await importFiles([file], { passwords: new Map([[file, 'otworz']]) });
    expect(pages).toHaveLength(3);
    // the library that saves opens the file kept, and its text reads as before
    const kept = new Uint8Array(await sources[0].blob.arrayBuffer());
    await expect(PDFDocument.load(kept)).resolves.toBeDefined();
    const { importFiles: again } = await import('../../src/import/importFiles');
    const reopened = await again([pdfFile(kept)]);
    expect(reopened.pages[0].source).toMatchObject({ textChars: 'Strona1'.length });
  });

  it('a file with only an owner password (opens without one): the copy kept can be saved', async () => {
    const { PDFDocument: Cantoo, StandardFonts: Fonts } = await import('@cantoo/pdf-lib');
    const doc = await Cantoo.create();
    const font = await doc.embedFont(Fonts.Helvetica);
    doc.addPage([200, 300]).drawText('Umowa 147', { x: 20, y: 250, size: 12, font });
    doc.encrypt({ userPassword: '', ownerPassword: 'wlasciciel', permissions: { printing: 'lowResolution', modifying: false } });
    const file = pdfFile(await doc.save({ useObjectStreams: true }), 'ograniczony.pdf');

    const { sources, pages } = await importFiles([file]);
    expect(pages).toHaveLength(1);
    const kept = new Uint8Array(await sources[0].blob.arrayBuffer());
    await expect(PDFDocument.load(kept)).resolves.toBeDefined();
    const reopened = await importFiles([pdfFile(kept)]);
    expect(reopened.pages[0].source).toMatchObject({ textChars: 'Umowa147'.length });
  });

  it('with a wrong password: says the password is wrong', async () => {
    const file = await locked();
    const err = await importFiles([file], { passwords: new Map([[file, 'zle']]) }).catch((e) => e);
    expect(err.code).toBe('wrongPassword');
    expect(err.file).toBe(file);
  });

  it('a PDF with an electronic signature is marked signed; a plain one, an empty signature field and a picture are not', async () => {
    const { sources } = await importFiles(
      [
        pdfFile(await signedPdf(), 'podpisany.pdf'),
        pdfFile(await threePagePdf(), 'zwykly.pdf'),
        pdfFile(await signedPdf(false), 'puste-pole.pdf'),
        new File([PNG as BlobPart], 'zdjecie.png', { type: 'image/png' }),
      ],
      { canDecodeImage: async () => true },
    );
    expect(sources.map((s) => Boolean(s.signed))).toEqual([true, false, false, false]);
  });
});
