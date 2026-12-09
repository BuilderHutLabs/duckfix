// @vitest-environment node
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRef, StandardFonts, degrees } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  LockedPdfError,
  exportFileName,
  exportPdf,
  overlayPlacement,
  type OverlayPainter,
  type Rasterizer,
} from '../../src/export/exportPdf';
import type { Doc, Page, Rotation } from '../../src/model/document';
import type { SourceFile } from '../../src/import/importFiles';

// 1x1 transparent-ish PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) =>
  c.charCodeAt(0),
);

async function makePdf(sizes: Array<[number, number]>, baseRotation: Rotation = 0): Promise<SourceFile> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  sizes.forEach(([w, h], i) => {
    const p = pdf.addPage([w, h]);
    p.drawText(`P${i + 1}`, { x: 20, y: 20, font });
    if (baseRotation) p.setRotation(degrees(baseRotation));
  });
  const bytes = await pdf.save();
  return { id: 'f1', name: 'a.pdf', type: 'pdf', blob: new Blob([bytes as BlobPart]) };
}

function pdfPage(i: number, over: Partial<Page> = {}, base: Rotation = 0, fileId = 'f1'): Page {
  return {
    id: `p${i}`,
    source: { kind: 'pdf', fileId, pageIndex: i, baseRotation: base, hasTextLayer: true },
    rotation: 0,
    skewDeg: 0,
    flags: [],
    autoRotation: null,
    analyzed: true,
    ...over,
  };
}

const fakeRaster = (): Rasterizer & ReturnType<typeof vi.fn> =>
  vi.fn(async () => ({ bytes: PNG, format: 'png' as const, widthPt: 300, heightPt: 400 }));

function imageCount(pdf: PDFDocument): number {
  return pdf.context.enumerateIndirectObjects().filter(([, o]) => {
    const dict = (o as { dict?: PDFDict }).dict;
    return dict?.get(PDFName.of('Subtype')) === PDFName.of('Image');
  }).length;
}

/** stand-in for tesseract's text-only page */
async function textOnlyPdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([50, 50]).drawText('x', { size: 8, opacity: 0 });
  return pdf.save();
}

async function load(bytes: Uint8Array) {
  return PDFDocument.load(bytes);
}

describe('exportPdf', () => {
  it('a source the saving library sees as locked: says which file, not a generic failure', async () => {
    const { PDFDocument: Cantoo } = await import('@cantoo/pdf-lib');
    const locked = await Cantoo.create();
    locked.addPage([200, 300]);
    locked.encrypt({ userPassword: '', ownerPassword: 'x' });
    const src: SourceFile = { id: 'f1', name: 'umowa.pdf', type: 'pdf', blob: new Blob([(await locked.save()) as BlobPart]) };
    const doc: Doc = { pages: [pdfPage(0)] };
    const err = await exportPdf(doc, new Map([['f1', src]]), fakeRaster()).catch((e) => e);
    expect(err).toBeInstanceOf(LockedPdfError);
    expect(err.fileName).toBe('umowa.pdf');
  });

  it('a plain save keeps the form fields editable (names and filled-in values)', async () => {
    const pdf = await PDFDocument.create();
    const p1 = pdf.addPage([300, 400]);
    pdf.addPage([300, 400]);
    const field = pdf.getForm().createTextField('reference');
    field.setText('ABC-2026-147');
    field.addToPage(p1, { x: 20, y: 300, width: 200, height: 24 });
    const src: SourceFile = { id: 'f1', name: 'formularz.pdf', type: 'pdf', blob: new Blob([(await pdf.save()) as BlobPart]) };
    const doc: Doc = { pages: [pdfPage(0), pdfPage(1)] };
    const out = await PDFDocument.load(await exportPdf(doc, new Map([['f1', src]]), fakeRaster()));
    const fields = out.getForm().getFields();
    expect(fields.map((f) => f.getName())).toEqual(['reference']);
    expect(out.getForm().getTextField('reference').getText()).toBe('ABC-2026-147');
  });

  it('a field whose page was left out is not kept', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 400]);
    const p2 = pdf.addPage([300, 400]);
    pdf.getForm().createTextField('tylkoNaDrugiej').addToPage(p2, { x: 20, y: 300, width: 200, height: 24 });
    const src: SourceFile = { id: 'f1', name: 'formularz.pdf', type: 'pdf', blob: new Blob([(await pdf.save()) as BlobPart]) };
    const out = await PDFDocument.load(await exportPdf({ pages: [pdfPage(0)] }, new Map([['f1', src]]), fakeRaster()));
    expect(out.getForm().getFields()).toEqual([]);
  });

  it('bookmarks and links inside the document still lead to the right pages after saving', async () => {
    const pdf = await PDFDocument.create();
    const pages = [0, 1, 2].map(() => pdf.addPage([300, 400]));
    const ctx = pdf.context;
    const dest = (i: number) => ctx.obj([pages[i].ref, PDFName.of('XYZ'), null, null, null]);
    // a link on page 1 to page 3
    const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 100, 30], Border: [0, 0, 0], Dest: dest(2) }));
    pages[0].node.set(PDFName.of('Annots'), ctx.obj([link]));
    // two bookmarks: page 1 and page 3
    const outlines = ctx.nextRef();
    const a = ctx.nextRef();
    const b = ctx.nextRef();
    ctx.assign(a, ctx.obj({ Title: PDFHexString.fromText('Wstęp'), Parent: outlines, Next: b, Dest: dest(0) }));
    ctx.assign(b, ctx.obj({ Title: PDFHexString.fromText('Załącznik'), Parent: outlines, Prev: a, Dest: dest(2) }));
    ctx.assign(outlines, ctx.obj({ Type: 'Outlines', First: a, Last: b, Count: 2 }));
    pdf.catalog.set(PDFName.of('Outlines'), outlines);
    const src: SourceFile = { id: 'f1', name: 'a.pdf', type: 'pdf', blob: new Blob([(await pdf.save()) as BlobPart]) };

    const out = await PDFDocument.load(
      await exportPdf({ pages: [pdfPage(0), pdfPage(1), pdfPage(2)] }, new Map([['f1', src]]), fakeRaster()),
    );
    const outPages = out.getPages();
    const annot = out.context.lookup(outPages[0].node.lookup(PDFName.of('Annots'), PDFArray).get(0), PDFDict);
    expect((annot.lookup(PDFName.of('Dest'), PDFArray).get(0) as PDFRef).toString()).toBe(outPages[2].ref.toString());
    const ol = out.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    const first = ol.lookup(PDFName.of('First'), PDFDict);
    const second = first.lookup(PDFName.of('Next'), PDFDict);
    expect((first.lookup(PDFName.of('Title')) as PDFHexString).decodeText()).toBe('Wstęp');
    expect((second.lookup(PDFName.of('Title')) as PDFHexString).decodeText()).toBe('Załącznik');
    expect((second.lookup(PDFName.of('Dest'), PDFArray).get(0) as PDFRef).toString()).toBe(outPages[2].ref.toString());
  });

  it('a page left out: its bookmark goes, and a link to it no longer leads to another page', async () => {
    const pdf = await PDFDocument.create();
    const pages = [0, 1].map(() => pdf.addPage([300, 400]));
    const ctx = pdf.context;
    const link = ctx.register(
      ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 100, 30], Dest: ctx.obj([pages[1].ref, PDFName.of('Fit')]) }),
    );
    pages[0].node.set(PDFName.of('Annots'), ctx.obj([link]));
    const src: SourceFile = { id: 'f1', name: 'a.pdf', type: 'pdf', blob: new Blob([(await pdf.save()) as BlobPart]) };
    const out = await PDFDocument.load(await exportPdf({ pages: [pdfPage(0)] }, new Map([['f1', src]]), fakeRaster()));
    const annots = out.getPages()[0].node.lookup(PDFName.of('Annots'));
    expect(annots instanceof PDFArray ? annots.size() : 0).toBe(0);
    expect(out.getPageCount()).toBe(1);
  });

  it('keeps order and deletions', async () => {
    const src = await makePdf([
      [100, 100],
      [200, 200],
      [300, 300],
    ]);
    const doc: Doc = { pages: [pdfPage(2), pdfPage(0)] };
    const out = await load(await exportPdf(doc, new Map([['f1', src]]), fakeRaster()));
    expect(out.getPageCount()).toBe(2);
    expect(out.getPage(0).getSize()).toEqual({ width: 300, height: 300 });
    expect(out.getPage(1).getSize()).toEqual({ width: 100, height: 100 });
  });

  it('sets absolute effective rotation (base 90 + rotation 90 -> 180)', async () => {
    const src = await makePdf([[100, 200]], 90);
    const doc: Doc = { pages: [pdfPage(0, { rotation: 90 }, 90)] };
    const out = await load(await exportPdf(doc, new Map([['f1', src]]), fakeRaster()));
    expect(out.getPage(0).getRotation().angle).toBe(180);
  });

  it('keeps a landscape page 842x595', async () => {
    const src = await makePdf([[842, 595]]);
    const out = await load(await exportPdf({ pages: [pdfPage(0)] }, new Map([['f1', src]]), fakeRaster()));
    expect(out.getPage(0).getSize()).toEqual({ width: 842, height: 595 });
    expect(out.getPage(0).getRotation().angle).toBe(0);
  });

  it('reports progress after every page', async () => {
    const src = await makePdf([
      [100, 100],
      [200, 200],
      [300, 300],
    ]);
    const doc: Doc = { pages: [pdfPage(0), pdfPage(1, { skewDeg: 1 }), pdfPage(2)] };
    const progress: Array<[number, number]> = [];
    await exportPdf(doc, new Map([['f1', src]]), fakeRaster(), (done, total) => progress.push([done, total]));
    expect(progress).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it('rasterizes only skewed pages', async () => {
    const src = await makePdf([
      [100, 100],
      [100, 100],
    ]);
    const r = fakeRaster();
    const doc: Doc = { pages: [pdfPage(0), pdfPage(1, { skewDeg: 2 })] };
    const out = await load(await exportPdf(doc, new Map([['f1', src]]), r));
    expect(r).toHaveBeenCalledTimes(1);
    expect(r.mock.calls[0][0].id).toBe('p1');
    expect(out.getPage(1).getSize()).toEqual({ width: 300, height: 400 });
    expect(out.getPage(1).getRotation().angle).toBe(0);
    expect(imageCount(out)).toBeGreaterThan(0); // PNG alpha adds an SMask image too
  });

  it('a smaller size level: every page is rasterized, untouched PDF pages too, at that level', async () => {
    const src = await makePdf([
      [100, 100],
      [100, 100],
    ]);
    const r = fakeRaster();
    const doc: Doc = { pages: [pdfPage(0), pdfPage(1, { skewDeg: 2 })] };
    const out = await load(await exportPdf(doc, new Map([['f1', src]]), r, undefined, { compress: 2 }));
    expect(r).toHaveBeenCalledTimes(2);
    expect(r.mock.calls.map((c) => c[2])).toEqual([{ compress: 2 }, { compress: 2 }]);
    expect(out.getPageCount()).toBe(2);
  });

  it('without options an untouched PDF page is copied, not rasterized', async () => {
    const src = await makePdf([[100, 100]]);
    const r = fakeRaster();
    await exportPdf({ pages: [pdfPage(0)] }, new Map([['f1', src]]), r);
    expect(r).not.toHaveBeenCalled();
  });

  it('cancelling stops the export with an AbortError', async () => {
    const src = await makePdf([
      [100, 100],
      [100, 100],
      [100, 100],
    ]);
    const ctrl = new AbortController();
    const run = exportPdf(
      { pages: [pdfPage(0), pdfPage(1), pdfPage(2)] },
      new Map([['f1', src]]),
      fakeRaster(),
      (done) => done === 1 && ctrl.abort(),
      { signal: ctrl.signal },
    );
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('searchable text: OCR runs on image pages, not on PDF pages that already have text', async () => {
    const src = await makePdf([[100, 100]]);
    const img: SourceFile = { id: 'i1', name: 'foto.jpg', type: 'image', blob: new Blob([PNG as BlobPart]) };
    const layer = await textOnlyPdf();
    const ocr = { textLayer: vi.fn(async () => layer), text: vi.fn(async () => ''), dispose: vi.fn(async () => {}) };
    const imagePage: Page = { ...pdfPage(0), id: 'img', source: { kind: 'image', fileId: 'i1' } };
    const doc: Doc = { pages: [pdfPage(0), imagePage] };
    const out = await load(
      await exportPdf(
        doc,
        new Map([
          ['f1', src],
          ['i1', img],
        ]),
        fakeRaster(),
        undefined,
        { ocr },
      ),
    );
    expect(ocr.textLayer).toHaveBeenCalledTimes(1);
    expect(out.getPageCount()).toBe(2);
  });

  it('searchable text: an untouched PDF page without text gets rasterized and recognized', async () => {
    const src = await makePdf([[100, 100]]);
    const r = fakeRaster();
    const ocr = { textLayer: vi.fn(async () => textOnlyPdf()), text: vi.fn(async () => ''), dispose: vi.fn(async () => {}) };
    const scan = pdfPage(0, { source: { kind: 'pdf', fileId: 'f1', pageIndex: 0, baseRotation: 0, hasTextLayer: false } });
    await exportPdf({ pages: [scan] }, new Map([['f1', src]]), r, undefined, { ocr });
    expect(r).toHaveBeenCalledTimes(1);
    expect(ocr.textLayer).toHaveBeenCalledTimes(1);
  });

  it('a page whose recognition never ends: Anuluj (the signal) stops the export at once', async () => {
    const src = await makePdf([[100, 100]]);
    const ocr = { textLayer: vi.fn(() => new Promise<Uint8Array>(() => {})), text: vi.fn(async () => ''), dispose: vi.fn(async () => {}) };
    const scan = pdfPage(0, { source: { kind: 'pdf', fileId: 'f1', pageIndex: 0, baseRotation: 0, hasTextLayer: false } });
    const ctrl = new AbortController();
    const run = exportPdf({ pages: [scan] }, new Map([['f1', src]]), fakeRaster(), undefined, { ocr, signal: ctrl.signal });
    await vi.waitFor(() => expect(ocr.textLayer).toHaveBeenCalled());
    ctrl.abort();
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('recognition that fails (or takes too long): the page is saved without its text, the others are not tried, and it is said', async () => {
    const src = await makePdf([
      [100, 100],
      [100, 100],
    ]);
    const ocr = {
      textLayer: vi.fn(async () => {
        throw new Error('no model');
      }),
      text: vi.fn(async () => ''),
      dispose: vi.fn(async () => {}),
    };
    const scan = (i: number) => pdfPage(i, { source: { kind: 'pdf', fileId: 'f1', pageIndex: i, baseRotation: 0, hasTextLayer: false } });
    const onOcrMissing = vi.fn();
    const out = await PDFDocument.load(
      await exportPdf({ pages: [scan(0), scan(1)] }, new Map([['f1', src]]), fakeRaster(), undefined, { ocr, onOcrMissing }),
    );
    expect(out.getPageCount()).toBe(2);
    expect(ocr.textLayer).toHaveBeenCalledTimes(1);
    expect(onOcrMissing).toHaveBeenCalled();
  });

  it('a smaller file ("Do urzędu") with searchable text: a PDF page with its own text, made a picture, is recognized again', async () => {
    const src = await makePdf([[100, 100]]);
    const ocr = { textLayer: vi.fn(async () => textOnlyPdf()), text: vi.fn(async () => ''), dispose: vi.fn(async () => {}) };
    await exportPdf({ pages: [pdfPage(0)] }, new Map([['f1', src]]), fakeRaster(), undefined, { ocr, compress: 2 });
    expect(ocr.textLayer).toHaveBeenCalledTimes(1);
  });

  it('a page with a look (Wybielony) is rasterized, untouched PDF page or not', async () => {
    const src = await makePdf([
      [100, 100],
      [100, 100],
    ]);
    const r = fakeRaster();
    const doc: Doc = { pages: [pdfPage(0, { filter: 'whiten' }), pdfPage(1)] };
    await exportPdf(doc, new Map([['f1', src]]), r);
    expect(r).toHaveBeenCalledTimes(1);
    expect(r.mock.calls[0][0].filter).toBe('whiten');
  });

  it('a signed page is saved as one image with the signature in it (the rasterizer draws it)', async () => {
    const src = await makePdf([[100, 100]]);
    const r = fakeRaster();
    const sig = { id: 's1', src: `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`, x: 0.5, y: 0.75, w: 0.4, h: 0.1 };
    const doc: Doc = { pages: [pdfPage(0, { stamps: [sig] })] };
    const out = await load(await exportPdf(doc, new Map([['f1', src]]), r));
    expect(r).toHaveBeenCalledTimes(1);
    expect(r.mock.calls[0][0].stamps).toEqual([sig]);
    const plain = await load(await exportPdf({ pages: [pdfPage(0, { skewDeg: 1 })] }, new Map([['f1', src]]), fakeRaster()));
    expect(imageCount(out)).toBe(imageCount(plain)); // nothing drawn on top of the page image
  });

  it('a page with a cover or a crop is saved as an image (the PDF text under a cover is gone)', async () => {
    const src = await makePdf([
      [100, 100],
      [100, 100],
      [100, 100],
    ]);
    const r = fakeRaster();
    const cover = { id: 'm', kind: 'cover' as const, color: 'black' as const, x: 0, y: 0, w: 1, h: 0.2 };
    const doc: Doc = { pages: [pdfPage(0, { marks: [cover] }), pdfPage(1, { crop: { x: 0, y: 0, w: 0.5, h: 1 } }), pdfPage(2)] };
    await exportPdf(doc, new Map([['f1', src]]), r);
    expect(r).toHaveBeenCalledTimes(2);
  });

  it('always rasterizes image pages', async () => {
    const img: SourceFile = { id: 'i1', name: 'foto.jpg', type: 'image', blob: new Blob([PNG as BlobPart]) };
    const r = fakeRaster();
    const page: Page = { ...pdfPage(0), source: { kind: 'image', fileId: 'i1' } };
    const out = await load(await exportPdf({ pages: [page] }, new Map([['i1', img]]), r));
    expect(r).toHaveBeenCalledTimes(1);
    expect(out.getPageCount()).toBe(1);
  });
});

describe('marks on a PDF page with its own text', () => {
  const tick = { id: 't', kind: 'check' as const, color: 'black' as const, x: 0.1, y: 0.1, w: 0.05, h: 0.05 };
  const fakeOverlay = (): OverlayPainter & ReturnType<typeof vi.fn> => vi.fn(async () => ({ png: PNG }));

  it('a ticked or signed page stays a PDF page (its text stays); the marks go on top as one picture', async () => {
    const src = await makePdf([
      [100, 100],
      [100, 100],
    ]);
    const sig = { id: 's1', src: `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`, x: 0.5, y: 0.75, w: 0.4, h: 0.1 };
    const r = fakeRaster();
    const overlay = fakeOverlay();
    const doc: Doc = { pages: [pdfPage(0, { marks: [tick] }), pdfPage(1, { stamps: [sig], rotation: 90 })] };
    const out = await load(await exportPdf(doc, new Map([['f1', src]]), r, undefined, { overlay }));
    expect(r).not.toHaveBeenCalled();
    expect(overlay).toHaveBeenCalledTimes(2);
    expect(overlay.mock.calls[1][0].stamps).toEqual([sig]);
    expect(out.getPage(1).getRotation().angle).toBe(90);
    // the original page content is still there (its font), plus the picture on top
    for (const p of out.getPages()) {
      expect(p.node.Resources()!.lookup(PDFName.of('Font'))).toBeTruthy();
      expect(p.node.Resources()!.lookup(PDFName.of('XObject'))).toBeTruthy();
    }
  });

  it('a cover, a crop, a look, a tilt, a smaller file or a picture page are still saved as an image', async () => {
    const src = await makePdf([
      [100, 100],
      [100, 100],
      [100, 100],
      [100, 100],
    ]);
    const cover = { id: 'm', kind: 'cover' as const, color: 'white' as const, x: 0, y: 0, w: 1, h: 0.2 };
    const pages = [
      pdfPage(0, { marks: [tick, cover] }),
      pdfPage(1, { marks: [tick], crop: { x: 0, y: 0, w: 0.5, h: 1 } }),
      pdfPage(2, { marks: [tick], filter: 'bw' }),
      pdfPage(3, { marks: [tick], skewDeg: 2 }),
    ];
    const r = fakeRaster();
    const overlay = fakeOverlay();
    await exportPdf({ pages }, new Map([['f1', src]]), r, undefined, { overlay });
    expect(r).toHaveBeenCalledTimes(4);
    expect(overlay).not.toHaveBeenCalled();
    const r2 = fakeRaster();
    await exportPdf({ pages: [pdfPage(0, { marks: [tick] })] }, new Map([['f1', src]]), r2, undefined, { overlay, compress: 2 });
    expect(r2).toHaveBeenCalledTimes(1);
  });

  it('a scanned PDF page without text still becomes an image when its text is to be recognized', async () => {
    const src = await makePdf([[100, 100]]);
    const page = pdfPage(0, { marks: [tick] });
    page.source = { ...page.source, hasTextLayer: false } as Page['source'];
    const r = fakeRaster();
    const ocr = { textLayer: vi.fn(async () => textOnlyPdf()) };
    await exportPdf({ pages: [page] }, new Map([['f1', src]]), r, undefined, { overlay: fakeOverlay(), ocr: ocr as never });
    expect(r).toHaveBeenCalledTimes(1);
  });

  it('the picture is placed so it reads upright on a page shown turned by /Rotate', () => {
    // page box 100 x 200 at (10, 20)
    expect(overlayPlacement({ x: 10, y: 20, width: 100, height: 200 }, 0)).toEqual({ x: 10, y: 20, width: 100, height: 200, rotate: 0 });
    expect(overlayPlacement({ x: 10, y: 20, width: 100, height: 200 }, 90)).toEqual({ x: 110, y: 20, width: 200, height: 100, rotate: 90 });
    expect(overlayPlacement({ x: 10, y: 20, width: 100, height: 200 }, 180)).toEqual({
      x: 110,
      y: 220,
      width: 100,
      height: 200,
      rotate: 180,
    });
    expect(overlayPlacement({ x: 10, y: 20, width: 100, height: 200 }, 270)).toEqual({
      x: 10,
      y: 220,
      width: 200,
      height: 100,
      rotate: 270,
    });
  });
});

describe('exportFileName', () => {
  it('uses the given language suffix and strips a suffix from any language', () => {
    expect(exportFileName('scan.pdf', ' (fixed)')).toBe('scan (fixed).pdf');
    expect(exportFileName('scan (corregido).pdf', ' (fixed)')).toBe('scan (fixed).pdf');
    expect(exportFileName('a (korrigiert) (2).pdf', ' (poprawiony)')).toBe('a (poprawiony).pdf');
  });

  it('appends " (poprawiony)" and uses .pdf', () => {
    expect(exportFileName('Scan_20261119_1345.pdf')).toBe('Scan_20261119_1345 (poprawiony).pdf');
    expect(exportFileName('foto.jpg')).toBe('foto (poprawiony).pdf');
    expect(exportFileName('noext')).toBe('noext (poprawiony).pdf');
  });

  it('does not stack the suffix when a corrected file is opened again', () => {
    expect(exportFileName('skan (poprawiony).pdf')).toBe('skan (poprawiony).pdf');
    expect(exportFileName('skan (poprawiony) (1).pdf')).toBe('skan (poprawiony).pdf');
  });
});

/** A PDF holding just the test PNG once (to count the objects one embedded picture makes). */
async function pngOnlyPdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([10, 10]).drawImage(await pdf.embedPng(PNG), { x: 0, y: 0, width: 1, height: 1 });
  return pdf.save();
}

describe('watermark "Kopia dla…"', () => {
  it('every page gets the watermark picture, see-through, over a copied PDF page and over a picture page; the PDF text stays', async () => {
    const src = await makePdf([
      [595, 842],
      [595, 842],
    ]);
    const doc: Doc = { pages: [pdfPage(0), pdfPage(1, { skewDeg: 3 })] };
    const raster = fakeRaster();
    const bytes = await exportPdf(doc, new Map([['f1', src]]), raster, undefined, {
      watermark: { png: PNG, width: 400, height: 60 },
    });
    const out = await PDFDocument.load(bytes);
    const plain = await PDFDocument.load(await exportPdf(doc, new Map([['f1', src]]), fakeRaster()));
    // the watermark picture is added once and shared by both pages; the first page stays a copied PDF page
    expect(imageCount(out)).toBe(imageCount(plain) + imageCount(await PDFDocument.load(await pngOnlyPdf())));
    expect(raster).toHaveBeenCalledTimes(1);
    for (const p of out.getPages()) expect(p.node.Resources()!.lookup(PDFName.of('XObject'))).toBeTruthy();
    // drawn see-through (a graphics state with fill opacity below 1)
    for (const p of out.getPages()) {
      const states = p.node.Resources()!.lookup(PDFName.of('ExtGState'), PDFDict);
      const opacities = states
        .values()
        .map((v) => (out.context.lookup(v, PDFDict).get(PDFName.of('ca')) as unknown as { asNumber(): number }).asNumber());
      expect(opacities.some((o) => o < 1)).toBe(true);
    }
  });

  it('without a watermark nothing is added', async () => {
    const src = await makePdf([[595, 842]]);
    const bytes = await exportPdf({ pages: [pdfPage(0)] }, new Map([['f1', src]]), fakeRaster());
    expect(imageCount(await PDFDocument.load(bytes))).toBe(0);
  });
});
