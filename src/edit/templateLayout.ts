import type { Mark } from '../model/document';
import { LINE_HEIGHT } from './text';
import { TEXT_DOC, wrap } from './textLayout';
import { segText, type Seg, type Template, type Values } from './templates';

type Measure = (line: string, fontPx: number) => number;

/** Body text height as a fraction of the page height: about 12 pt on A4. */
export const F = 0.0145;
export const TITLE = 1.45;
/** The signature place: a dotted line with the words under it, about 6 cm wide. */
const SIGN_W = 0.34;
const SIGN_DOTS = '.'.repeat(40);

/**
 * A filled-in template as text marks on A4 pages (serif, like a typed letter): sender top left,
 * place and date top right, addressee on the right, the title centred, the paragraphs, and the
 * places to sign. Everything stays editable in "Edytuj".
 */
export function layoutTemplate(t: Template, v: Values, measure: Measure): Mark[][] {
  const parts = t.parts(v);
  const { pageW, pageH, marginX, marginY } = TEXT_DOC;
  const width = 1 - 2 * marginX;
  const lineH = F * LINE_HEIGHT;
  const pages: Mark[][] = [[]];
  let top = marginY;
  const page = () => pages[pages.length - 1];
  const serifMeasure: Measure = (l, px) => measure(l, px) * 1.02;
  const text = (s: string, box: { x: number; y: number; w: number }, lines: number, opts: Partial<Extract<Mark, { kind: 'text' }>> = {}) =>
    page().push({
      id: crypto.randomUUID(),
      kind: 'text',
      text: s,
      color: 'black',
      size: 2,
      font: 'serif',
      ...opts,
      x: box.x,
      y: box.y,
      w: box.w,
      h: lines * F * (opts.bold ? TITLE : 1) * LINE_HEIGHT,
    } as Mark);
  /** Lines of `s` wrapped to `w` (page fraction) at the body size. */
  const lines = (s: string, w: number, scale = 1) =>
    s.split('\n').flatMap((p) => wrap(p, F * scale * pageH, w * pageW, (l, px) => serifMeasure(l, px) * (scale > 1 ? 1.08 : 1)));
  /** Room for `n` more lines, or a new page. */
  const room = (n: number) => {
    if (top + n * lineH <= 1 - marginY || page().length === 0) return;
    pages.push([]);
    top = marginY;
  };
  /** Lines put one under another from `top`, going on on the next page when this one is full (a long addressee too). */
  const flow = (ls: string[], x: number, w: number, opts: Partial<Extract<Mark, { kind: 'text' }>> = {}) => {
    let i = 0;
    while (i < ls.length) {
      if (top + lineH > 1 - marginY + 1e-9) {
        pages.push([]);
        top = marginY;
      }
      const fit = Math.max(1, Math.floor((1 - marginY - top + 1e-9) / lineH));
      const chunk = ls.slice(i, i + fit);
      text(chunk.join('\n'), { x, y: top, w }, chunk.length, opts);
      top += chunk.length * lineH;
      i += chunk.length;
    }
  };

  // top: sender on the left, place and date on the right, on the same line
  const where = segText(parts.where, v);
  // rows and paragraphs left empty by skipped fields go away entirely
  const filled = (rows: Seg[][] = []) => rows.map((row) => segText(row, v)).filter((s) => s.trim());
  const fromLines = filled(parts.from).flatMap((s) => lines(s, width * 0.5));
  text(where, { x: marginX + width * 0.5, y: top, w: width * 0.5 }, 1, { align: 'right' });
  const first = top;
  flow(fromLines, marginX, width * 0.5);
  if (top < first + lineH) top = first + lineH;
  top += lineH;
  // addressee: on the right half
  const toLines = filled(parts.to).flatMap((s) => lines(s, width * 0.45));
  if (toLines.length) {
    top += lineH;
    flow(toLines, marginX + width * 0.55, width * 0.45, { bold: false });
  }
  // the title, centred, with room around it; it never stays alone at the bottom of a page
  top += lineH * 2;
  room(4);
  text(parts.title, { x: marginX, y: top, w: width }, 1, { bold: true, align: 'center' });
  top += F * TITLE * LINE_HEIGHT + lineH * 1.5;
  // the paragraphs
  for (const para of filled(parts.paragraphs)) {
    flow(lines(para, width), marginX, width);
    top += lineH * 0.6;
  }
  // the places to sign: dots with the words under them (right, or left and right)
  top += lineH * 3;
  room(2);
  const spots = parts.sign.length > 1 ? [marginX, 1 - marginX - SIGN_W] : [1 - marginX - SIGN_W];
  parts.sign.forEach((label, i) => {
    text(`${SIGN_DOTS}\n${label}`, { x: spots[i], y: top, w: SIGN_W }, 2, { align: 'center' });
  });
  return pages;
}
