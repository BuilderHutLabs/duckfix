import { PDFDocument } from 'pdf-lib';

/** A4 in PDF points. */
export const A4_POINTS = { w: 595.28, h: 841.89 } as const;

/** "Pusta strona": white A4 pages (one unless asked) as a PDF file, opened like any other file. */
export async function blankPageFile(name: string, pages = 1): Promise<File> {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < Math.max(1, pages); i++) pdf.addPage([A4_POINTS.w, A4_POINTS.h]);
  return new File([(await pdf.save()) as BlobPart], `${name}.pdf`, { type: 'application/pdf' });
}
