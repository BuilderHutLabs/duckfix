import type { Box, Mark } from '../model/document';
import type { OcrLine } from './personal';
import { LINE_HEIGHT } from './text';

/** A word read on the page, as a box on the whole page (fractions). */
export interface FixWord extends Box {
  text: string;
}
/** A line of words, with its text and the box around them. */
export interface FixLine {
  text: string;
  words: FixWord[];
  box: Box;
}

/** Around a set of boxes. */
export function around(boxes: Box[]): Box {
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** A word as read off a form: dots or dashes after it and quotes before it go; a mark with no letter or digit is no word. */
function tidy(text: string): string {
  const t = text
    .trim()
    .replace(/[.…_]{2,}.*$/u, '')
    .replace(/^[„"“”'‚]+/u, '');
  return /[\p{L}\p{N}]/u.test(t) ? t : '';
}

/**
 * "Popraw tekst": the lines a page was read to (fractions of the picture read, which is the page
 * after "Kadruj"), as boxes on the whole page, the way marks are placed.
 */
export function fixLines(lines: OcrLine[], crop: Box = { x: 0, y: 0, w: 1, h: 1 }): FixLine[] {
  const out: FixLine[] = [];
  for (const l of lines) {
    const words = l.words
      .map((w) => ({ ...w, text: tidy(w.text) }))
      .filter((w) => w.text)
      .map((w) => ({
        text: w.text,
        x: crop.x + w.bbox.x0 * crop.w,
        y: crop.y + w.bbox.y0 * crop.h,
        w: (w.bbox.x1 - w.bbox.x0) * crop.w,
        h: (w.bbox.y1 - w.bbox.y0) * crop.h,
      }));
    if (words.length) out.push({ text: words.map((w) => w.text).join(' '), words, box: around(words) });
  }
  return out;
}

/** The words not yet covered by a replacement (their middle under a cover). */
export function uncovered(lines: FixLine[], marks: Mark[] | undefined): FixLine[] {
  const covers = (marks ?? []).filter((m): m is Extract<Mark, { kind: 'cover' }> => m.kind === 'cover');
  const hidden = (w: FixWord) => {
    const cx = w.x + w.w / 2;
    const cy = w.y + w.h / 2;
    return covers.some((c) => cx >= c.x && cx <= c.x + c.w && cy >= c.y && cy <= c.y + c.h);
  };
  return lines.map((l) => ({ ...l, words: l.words.filter((w) => !hidden(w)) })).filter((l) => l.words.length);
}

/** A picture of the page in RGBA, row after row. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

const hex = (c: number[]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const lumOf = (r: number, g: number, b: number) => (r * 299 + g * 587 + b * 114) / 1000;

/**
 * The colour of the paper around a word (the lighter half of a ring around it) and of its ink (the
 * darkest pixels inside it), so a replacement looks like the page: no white patch on a grey photo,
 * blue letters stay blue.
 */
export function sampleColors(img: Rgba, box: Box): { paper: string; ink: string } {
  const { width: W, height: H, data } = img;
  const x0 = Math.max(0, Math.floor(box.x * W));
  const y0 = Math.max(0, Math.floor(box.y * H));
  const x1 = Math.min(W - 1, Math.ceil((box.x + box.w) * W));
  const y1 = Math.min(H - 1, Math.ceil((box.y + box.h) * H));
  const pad = Math.max(2, Math.round((y1 - y0) * 0.4));
  const ring: number[][] = [];
  const inside: number[][] = [];
  for (let y = Math.max(0, y0 - pad); y <= Math.min(H - 1, y1 + pad); y++) {
    for (let x = Math.max(0, x0 - pad); x <= Math.min(W - 1, x1 + pad); x++) {
      const i = (y * W + x) * 4;
      const px = [data[i], data[i + 1], data[i + 2]];
      if (x >= x0 && x < x1 && y >= y0 && y < y1) inside.push(px);
      else ring.push(px);
    }
  }
  const mean = (xs: number[][]) => [0, 1, 2].map((k) => xs.reduce((s, p) => s + p[k], 0) / Math.max(1, xs.length));
  const byLum = (xs: number[][]) => [...xs].sort((a, b) => lumOf(a[0], a[1], a[2]) - lumOf(b[0], b[1], b[2]));
  const light = byLum(ring.length ? ring : inside);
  const paper = mean(light.slice(Math.floor(light.length / 2)));
  const dark = byLum(inside);
  const ink = mean(dark.slice(0, Math.max(1, Math.round(dark.length * 0.12))));
  const contrast = lumOf(paper[0], paper[1], paper[2]) - lumOf(ink[0], ink[1], ink[2]);
  return { paper: hex(paper), ink: contrast < 40 ? '#111111' : hex(ink) };
}

/**
 * Where a replacement goes: a cover over the old words (a little margin, hardly any below, so dots
 * and lines under them stay), and the new text starting where they started, the letters as tall.
 * `old` is the box of the old letters as read (cap / ascender top to baseline or descenders).
 */
export function replaceBoxes(
  old: Box,
  text: string,
  pageW: number,
  pageH: number,
  measure: (line: string, fontPx: number) => number,
): { cover: Box; text: Box } {
  const padY = old.h * 0.12;
  const padX = (old.h * 0.18 * pageH) / pageW;
  const cover = {
    x: Math.max(0, old.x - padX),
    y: Math.max(0, old.y - padY),
    w: Math.min(1, old.w + 2 * padX),
    h: old.h + padY + old.h * 0.06,
  };
  // a word read is about 0.78 of the font height (capitals or ascenders down to the baseline)
  const em = old.h / 0.78;
  const width = (Math.max(1, ...text.split('\n').map((l) => measure(l, em * pageH))) * 1.04) / pageW;
  // the glyphs sit in the middle of their 1.25 line box (paint): their top is ~0.16 em down
  return { cover, text: { x: old.x, y: Math.max(0, old.y - 0.16 * em), w: Math.min(1 - old.x, width), h: LINE_HEIGHT * em } };
}

/** A text item of a PDF page (pdf.js): its string, its matrix and its width along the text. */
export interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
}

const times = (m: number[], n: number[]) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/**
 * A PDF's own text as lines of words, boxes as fractions of the page as it is seen (the viewport,
 * turned like the page): exact words, at once, for "Popraw tekst". Each word spans from the top of
 * its letters to the baseline (like a word read from the picture); text running up or down is left out.
 */
/** Widths of the printable ASCII letters (space to ~) in Helvetica / Arial, hundredths of the font size, 3 digits each. */
const ASCII_WIDTHS =
  '028028036056056089067019033033039058028033028028056056056056056056056056056056028028058058058056102067067072072067061078072028050067056083072078067078072067061072067094067067061028028028047056033056056050056056028056056022022050022083056056056056033050028056050072050050050033026033058';
/** Polish letters are as wide as their plain ones. */
const PLAIN: Record<string, string> = {
  ą: 'a',
  ć: 'c',
  ę: 'e',
  ł: 'l',
  ń: 'n',
  ó: 'o',
  ś: 's',
  ź: 'z',
  ż: 'z',
  Ą: 'A',
  Ć: 'C',
  Ę: 'E',
  Ł: 'L',
  Ń: 'N',
  Ó: 'O',
  Ś: 'S',
  Ź: 'Z',
  Ż: 'Z',
};

/**
 * About how wide a letter is, as a share of the font size (Helvetica / Arial, the common sans): a run
 * of PDF text gives only its whole width, and "i" or ":" take far less of it than "m" or "@". Shared
 * out by these, a word's box lies where the word is (even widths put it a letter off in a long run).
 */
export function letterWidth(c: string): number {
  const code = (PLAIN[c] ?? c).charCodeAt(0);
  if (code >= 32 && code < 127) return Number(ASCII_WIDTHS.slice((code - 32) * 3, (code - 32) * 3 + 3)) / 100;
  return 0.56;
}

export function pdfTextLines(items: PdfTextItem[], viewport: number[], vw: number, vh: number): OcrLine[] {
  type Word = { text: string; x0: number; x1: number; top: number; base: number; size: number };
  const words: Word[] = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const t = times(viewport, it.transform);
    const size = Math.hypot(t[2], t[3]);
    // only text running left to right on the page as seen
    if (!size || t[0] <= 0 || Math.abs(t[1]) > 0.1 * Math.abs(t[0])) continue;
    const scale = Math.hypot(t[0], t[1]) / Math.hypot(it.transform[0], it.transform[1]);
    const width = it.width * scale;
    const weigh = (s: string) => [...s].reduce((n, c) => n + letterWidth(c), 0);
    const per = width / Math.max(0.01, weigh(it.str));
    let at = 0;
    for (const part of it.str.split(/(\s+)/u)) {
      const w = weigh(part);
      if (part.trim()) {
        words.push({ text: part, x0: t[4] + at * per, x1: t[4] + (at + w) * per, top: t[5] - size * 0.75, base: t[5], size });
      }
      at += w;
    }
  }
  words.sort((a, b) => a.base - b.base || a.x0 - b.x0);
  const lines: Word[][] = [];
  for (const w of words) {
    const l = lines.find((x) => Math.abs(x[0].base - w.base) < 0.35 * Math.max(x[0].size, w.size));
    if (l) l.push(w);
    else lines.push([w]);
  }
  return lines.map((l) => ({
    words: l
      .sort((a, b) => a.x0 - b.x0)
      .map((w) => ({ text: w.text, bbox: { x0: w.x0 / vw, y0: w.top / vh, x1: w.x1 / vw, y1: w.base / vh } })),
  }));
}
