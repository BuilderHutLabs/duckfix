// @vitest-environment node
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { pdfTextLines, type PdfTextItem } from '../../src/edit/fixText';
import { coverOf, findPersonal } from '../../src/edit/personal';

let pdfjs: typeof import('pdfjs-dist/legacy/build/pdf.mjs');
beforeAll(async () => {
  pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
});

const SIZE = 11;
const X = 60;
/** Lines as a text PDF writes them: one run of text each, data in the middle of a sentence. */
const LINES: Array<[string, string, string]> = [
  ['ul. Fikcyjna 18/3, 00-000 Warszawa. Kontakt: ', 'jan.lacki@example.com', '.'],
  ['Klient podal numer dokumentu ', 'XYZ000000', ' oraz date urodzenia 21.05.1990.'],
  ['E-mail: ', 'kontakt+test@example.org', '; tel.: +48-000-555-666.'],
  ['Prosi o kontakt pod numerem ', '000 111 222', ' w godzinach 10:00-14:00.'],
  ['PESEL: ', '90052100000', ', NIP: 0000000000, IP: 192.0.2.45.'],
];

describe('a black field over data in a PDF with its own text covers all of it', () => {
  // fonts other than the common sans too: their letters are shared out differently in a run of text
  it.each([StandardFonts.Helvetica, StandardFonts.TimesRoman, StandardFonts.Courier])(
    'no letter of the data sticks out (%s)',
    async (name) => {
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(name);
      const page = doc.addPage([595, 842]);
      LINES.forEach(([a, b, c], i) => page.drawText(a + b + c, { x: X, y: 700 - i * 30, size: SIZE, font }));
      const pdf = await pdfjs.getDocument({ data: await doc.save(), isEvalSupported: false }).promise;
      const p = await pdf.getPage(1);
      const vp = p.getViewport({ scale: 1 });
      const items = (await p.getTextContent()).items.filter((i) => 'str' in i) as unknown as PdfTextItem[];
      const hits = findPersonal(pdfTextLines(items, vp.transform, vp.width, vp.height)).map((h) => coverOf(h, 595 / 842));
      LINES.forEach(([a, b], i) => {
        const start = (X + font.widthOfTextAtSize(a, SIZE)) / 595;
        const end = (X + font.widthOfTextAtSize(a + b, SIZE)) / 595;
        const top = (842 - (700 - i * 30) - SIZE * 0.72) / 842; // capital letters' top
        const bottom = (842 - (700 - i * 30) + SIZE * 0.21) / 842; // the tail of j, p, @
        const mid = (start + end) / 2;
        const hit = hits.find((h) => h.y0 < bottom && h.y1 > top && h.x0 < mid && h.x1 > mid)!;
        expect(hit, b).toBeTruthy();
        expect(hit.x0, `${b}: start`).toBeLessThanOrEqual(start);
        expect(hit.x1, `${b}: end`).toBeGreaterThanOrEqual(end);
        expect(hit.y0, `${b}: top`).toBeLessThanOrEqual(top);
        expect(hit.y1, `${b}: bottom`).toBeGreaterThanOrEqual(bottom);
        // and not much over the words around it (a letter or so: a full stop stuck to the data goes with it, and a font unlike the common sans is placed only roughly)
        expect(start - hit.x0).toBeLessThan((SIZE * 2) / 595);
        expect(hit.x1 - end).toBeLessThan((SIZE * 2) / 595);
      });
    },
  );
});
