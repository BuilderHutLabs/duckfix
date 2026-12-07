import type { Mark } from '../model/document';
import { LINE_HEIGHT } from './text';

/**
 * "PDF z tekstu": the typed text set on A4 pages as text marks (one block per page, the title
 * bold on top of the first), so it stays editable in "Edytuj". Measures are in a virtual page
 * of pageW × pageH pixels; marks are in page fractions like every mark.
 */
export const TEXT_DOC = {
  pageW: 1000,
  pageH: 1000 * (841.89 / 595.28),
  /** About 20 mm at the sides, 24 mm at the top and bottom of A4. */
  marginX: 0.095,
  marginY: 0.08,
  /** Font height as a fraction of the page height: about 10.5, 12 and 14 pt. */
  font: { 1: 0.0125, 2: 0.01425, 3: 0.0166 } as const,
  titleScale: 1.6,
} as const;

type Measure = (line: string, fontPx: number) => number;

/** One paragraph broken into lines that fit `room` px (a word longer than a line is cut). */
export function wrap(paragraph: string, px: number, room: number, measure: Measure): string[] {
  const words = paragraph.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let line = '';
  for (let word of words) {
    while (measure(word, px) > room && word.length > 1) {
      // a very long word: as much as fits, the rest on the next line
      if (line) {
        lines.push(line);
        line = '';
      }
      let cut = word.length - 1;
      while (cut > 1 && measure(word.slice(0, cut), px) > room) cut--;
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, px) > room) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  return lines;
}

export function layoutText(opts: { title: string; text: string; size: 1 | 2 | 3; measure: Measure }): Mark[][] {
  const title = opts.title.trim();
  const body = opts.text.replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  if (!title && !body.trim()) return [];
  const { pageW, pageH, marginX, marginY } = TEXT_DOC;
  const room = (1 - 2 * marginX) * pageW;
  const f = TEXT_DOC.font[opts.size];
  const lineH = f * LINE_HEIGHT; // page fraction per line
  const id = () => crypto.randomUUID();
  const block = (text: string, y: number, lines: number, fontFrac: number, bold?: boolean): Mark => ({
    id: id(),
    kind: 'text',
    text,
    color: 'black',
    size: opts.size,
    ...(bold ? { bold: true } : {}),
    x: marginX,
    y,
    w: 1 - 2 * marginX,
    h: lines * fontFrac * LINE_HEIGHT,
  });

  const pages: Mark[][] = [];
  let page: Mark[] = [];
  let top = marginY;
  if (title) {
    const tf = f * TEXT_DOC.titleScale;
    const tLines = wrap(title, tf * pageH, room, (l, px) => opts.measure(l, px) * 1.08); // bold is wider
    page.push(block(tLines.join('\n'), top, tLines.length, tf, true));
    top += tLines.length * tf * LINE_HEIGHT + lineH; // one empty line under the title
  }
  const lines = body.trim() ? body.split('\n').flatMap((p) => wrap(p, f * pageH, room, opts.measure)) : [];
  let i = 0;
  while (i < lines.length) {
    const fit = Math.max(1, Math.floor((1 - marginY - top + 1e-9) / lineH));
    const chunk = lines.slice(i, i + fit);
    page.push(block(chunk.join('\n'), top, chunk.length, f));
    i += chunk.length;
    pages.push(page);
    page = [];
    top = marginY;
  }
  if (page.length) pages.push(page);
  return pages;
}
