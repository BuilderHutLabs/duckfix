/**
 * "Ukryj dane osobowe": finding personal data in the recognised text of a page, so it can be covered.
 * Works on lines of words with their boxes (pixels of the page image); a number written in groups
 * ("PL61 1090 1014 …", "601 234 567") spans several words and gets one box over all of them.
 */

export interface OcrWord {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}
export interface OcrLine {
  words: OcrWord[];
}
export type PersonalKind = 'account' | 'pesel' | 'id' | 'phone' | 'email' | 'nip' | 'card' | 'maybePesel';
export interface PersonalHit {
  kind: PersonalKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** PESEL check digit (weights 1 3 7 9 1 3 7 9 1 3). */
export function validPesel(d: string): boolean {
  if (!/^\d{11}$/.test(d)) return false;
  const w = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];
  const sum = w.reduce((s, k, i) => s + k * Number(d[i]), 0);
  return (10 - (sum % 10)) % 10 === Number(d[10]);
}

/** NIP check digit (weights 6 5 7 2 3 4 5 6 7, sum mod 11). */
export function validNip(d: string): boolean {
  if (!/^\d{10}$/.test(d)) return false;
  const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const sum = w.reduce((s, k, i) => s + k * Number(d[i]), 0) % 11;
  return sum !== 10 && sum === Number(d[9]);
}

/** A payment card number's check digit (Luhn), 13 to 19 digits. */
export function validCard(d: string): boolean {
  if (!/^\d{13,19}$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let v = Number(d[d.length - 1 - i]);
    if (i % 2) v = v * 2 > 9 ? v * 2 - 9 : v * 2;
    sum += v;
  }
  return sum % 10 === 0;
}

/** Patterns in the order they are tried; a later one never takes text an earlier one took. */
const PATTERNS: Array<{ kind: PersonalKind; re: RegExp; check?(m: string): boolean }> = [
  // bank account: 26 digits, usually in groups of four, optionally with PL in front
  { kind: 'account', re: /(?<![\dA-Z])(?:PL ?)?\d{2}(?: ?\d{4}){6}(?!\d)/gi },
  { kind: 'pesel', re: /(?<!\d)\d{11}(?!\d)/g, check: validPesel },
  // right after the word PESEL it is one even with a wrong check digit (a typo is still someone's number)
  { kind: 'pesel', re: /(?<=\bPESEL\W{0,3})\d{11}(?!\d)/gi },
  // NIP: after the word NIP in any usual form; alone, only written with dashes and with a right check digit
  { kind: 'nip', re: /(?<=\bNIP\W{0,3})(?:PL ?)?(?:\d{10}|\d{3}[- ]\d{3}[- ]\d{2}[- ]\d{2}|\d{3}[- ]\d{2}[- ]\d{2}[- ]\d{3})(?!\d)/gi },
  { kind: 'nip', re: /(?<![\d-])(?:\d{3}-\d{3}-\d{2}-\d{2}|\d{3}-\d{2}-\d{2}-\d{3})(?![\d-])/g, check: validNip },
  // 11 digits standing alone that fail the PESEL check: maybe one with a typo, maybe an order number;
  // listed on their own ("Możliwy PESEL"), so one tap leaves them out
  { kind: 'maybePesel', re: /(?<![\d+])\d{11}(?!\d)/g },
  // payment card: 16 digits in fours (or 13-19 together), with a right check digit
  { kind: 'card', re: /(?<![\d-])(?:\d{13,19}|\d{4}(?:[ -]\d{4}){3}(?:[ -]\d{1,3})?|\d{4}[ -]\d{6}[ -]\d{5})(?![\d])/g, check: validCard },
  // ID card (ABC 123456) and passport (AB 1234567)
  { kind: 'id', re: /(?<![A-Za-z0-9])(?:[A-Z]{3} ?\d{6}|[A-Z]{2} ?\d{7})(?!\d)/g },
  // mobile 601 234 567 / +48 601-234-567, landline 22 123 45 67
  { kind: 'phone', re: /(?<![\d+])(?:\+48[ -]?)?(?:\d{3}[ -]?\d{3}[ -]?\d{3}|\d{2}[ -]\d{3}[ -]\d{2}[ -]\d{2})(?![\d])/g },
  // e-mail; text recognition often reads the @ as Q, © or ®, so those count before a known ending
  {
    kind: 'email',
    re: /[\w.+-]+(?:@|[Q©®](?=[\w-]+(?:\.[\w-]+)*\.(?:pl|com|eu|net|org|de|es|info|io|me|uk)\b))[\w-]+(?:\.[\w-]+)+/g,
  },
];

/** How much a place to black out is widened on each side, as a share of its height (about half a letter of a wide font). */
const MARGIN = 0.7;

/**
 * The black field for a place found: a little over its edges, as where letters lie is known only
 * roughly (a run of PDF text, a picture read), and a field a hair too big is better than a letter of
 * the data showing. In the hit's own units (its height sets the margin, so the page's shape does not).
 */
export function coverOf(h: PersonalHit, aspect = 1): PersonalHit {
  const m = (h.y1 - h.y0) * MARGIN;
  return { ...h, x0: h.x0 - m / aspect, x1: h.x1 + m / aspect, y0: h.y0 - m, y1: h.y1 + m };
}

export function findPersonal(lines: OcrLine[]): PersonalHit[] {
  const hits: PersonalHit[] = [];
  for (const line of lines) {
    // the line as text, remembering where each word starts and ends
    let text = '';
    const spans = line.words.map((w) => {
      if (text) text += ' ';
      const start = text.length;
      text += w.text;
      return { start, end: text.length, w };
    });
    const taken: Array<[number, number]> = [];
    const found: Array<{ at: number; hit: PersonalHit }> = [];
    for (const { kind, re, check } of PATTERNS) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        const s = m.index!;
        const e = s + m[0].length;
        if (check && !check(m[0].replace(/\D/g, ''))) continue;
        if (taken.some(([a, b]) => s < b && e > a)) continue;
        const words = spans.filter((p) => p.start < e && p.end > s).map((p) => p.w.bbox);
        if (!words.length) continue;
        taken.push([s, e]);
        found.push({
          at: s,
          hit: {
            kind,
            x0: Math.min(...words.map((b) => b.x0)),
            y0: Math.min(...words.map((b) => b.y0)),
            x1: Math.max(...words.map((b) => b.x1)),
            y1: Math.max(...words.map((b) => b.y1)),
          },
        });
      }
    }
    hits.push(...found.sort((a, b) => a.at - b.at).map((f) => f.hit));
  }
  return hits;
}

/** A text written on the page (Edytuj → Tekst, a letter from a template), where it lies (page fractions). */
export interface PageText {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  align?: 'center' | 'right';
  rot?: number;
}

/**
 * Texts written on the page as lines of words with boxes on the whole page, for findPersonal: each
 * line of a text takes an even share of its height, each letter an even share of the longest line's
 * width (a word's box is padded half a letter each side, as letters differ in width). A turned text
 * is one line over its whole box: where each letter lies cannot be told, so all of it is covered.
 */
export function textMarkLines(texts: PageText[]): OcrLine[] {
  const out: OcrLine[] = [];
  for (const t of texts) {
    const box = { x0: t.x, y0: t.y, x1: t.x + t.w, y1: t.y + t.h };
    if (t.rot) {
      out.push({
        words: t.text
          .split(/\s+/)
          .filter(Boolean)
          .map((text) => ({ text, bbox: box })),
      });
      continue;
    }
    const lines = t.text.split('\n');
    const longest = Math.max(1, ...lines.map((l) => l.length));
    const letter = t.w / longest;
    lines.forEach((line, i) => {
      const y0 = t.y + (t.h * i) / lines.length;
      const y1 = t.y + (t.h * (i + 1)) / lines.length;
      const shift = t.align === 'center' ? (longest - line.length) / 2 : t.align === 'right' ? longest - line.length : 0;
      const words: OcrWord[] = [];
      for (const m of line.matchAll(/\S+/g)) {
        const s = m.index! + shift;
        const e = s + m[0].length;
        words.push({
          text: m[0],
          bbox: { x0: Math.max(t.x, t.x + (s - 0.5) * letter), y0, x1: Math.min(t.x + t.w, t.x + (e + 0.5) * letter), y1 },
        });
      }
      if (words.length) out.push({ words });
    });
  }
  return out;
}
