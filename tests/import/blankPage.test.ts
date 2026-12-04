// @vitest-environment node
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { blankPageFile } from '../../src/import/blankPage';

describe('blankPageFile', () => {
  it('one white A4 page as a PDF file', async () => {
    const file = await blankPageFile('Pusta strona');
    expect(file.name).toBe('Pusta strona.pdf');
    expect(file.type).toBe('application/pdf');
    const pdf = await PDFDocument.load(await file.arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
    const { width, height } = pdf.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
  });

  it('several pages when asked', async () => {
    const pdf = await PDFDocument.load(await (await blankPageFile('Nowy dokument', 3)).arrayBuffer());
    expect(pdf.getPageCount()).toBe(3);
  });
});
