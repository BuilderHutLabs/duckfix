import type { FixLine, FixWord } from './fixText';
import type { WriteLine } from './lines';
import { fitStamp } from './stampFit';

/*
 * "Podpis z datą": a signature and "Wrocław, dnia 10.12.2026" put on a page together. Where the page
 * has a line marked "data" and one marked "podpis" (a form), they go on those lines; otherwise the
 * signature goes low on the right and the date beside it on the left.
 */

/** A word as compared: small letters, no punctuation or brackets around it. */
const bare = (w: string) => w.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');

/** "data" in the four languages (also "(miejscowość i data)" and "Datum:"). */
const DATE_WORDS = new Set(['data', 'date', 'datum', 'fecha']);
/** "podpis", "czytelny podpis", "podpis wnioskodawcy", "Unterschrift", "firma", "signature". */
const isSignWord = (w: string) => /^(podpis|signature|sign|unterschrift|firma)/.test(w);

/** The point where a line to write on would be for a label: over it (label under the line), or after it. */
function spotsFor(b: FixWord): Array<{ x: number; y: number }> {
  return [
    { x: b.x + b.w / 2, y: b.y - 0.02 }, // "……… \n data": the line is just over the label
    { x: Math.min(0.98, b.x + b.w + 0.06), y: b.y }, // "Data: ………": the line follows the label
  ];
}

/**
 * The lines marked "data" and "podpis" on a page, lowest first (a form is signed at its end).
 * `lineAt` is the page's own line finder (a point, fractions of the page → the line there or null).
 */
export function findSignSpots(
  lines: FixLine[],
  lineAt: (at: { x: number; y: number }) => WriteLine | null,
): { date: WriteLine | null; sign: WriteLine | null } {
  let date: WriteLine | null = null;
  let sign: WriteLine | null = null;
  const words = lines.flatMap((l) => l.words).sort((a, b) => b.y - a.y);
  for (const w of words) {
    const t = bare(w.text);
    const kind = DATE_WORDS.has(t) ? 'date' : isSignWord(t) ? 'sign' : null;
    if (!kind || (kind === 'date' ? date : sign)) continue;
    for (const at of spotsFor(w)) {
      const line = lineAt(at);
      if (!line) continue;
      if (kind === 'date') date = line;
      else sign = line;
      break;
    }
    if (date && sign) break;
  }
  // one line found for both (a label "podpis i data"): the date is not put on top of the signature
  if (date && sign && Math.abs(date.y - sign.y) < 0.005 && Math.abs(date.x0 - sign.x0) < 0.01) date = null;
  return { date, sign };
}

/** A signature on a line: in its middle, as wide as fits (at most 35 % of the page), its foot just on it (not over the label under it). */
export function signOnLine(line: WriteLine, pageAspect: number, sigAspect: number): { x: number; y: number; w: number; h: number } {
  const len = Math.max(0.05, line.x1 - line.x0);
  const { w, h } = fitStamp(Math.min(0.35, len * 0.85), pageAspect, sigAspect, 0.14);
  const x = Math.min(Math.max(0, line.x0 + (len - w) / 2), 1 - w);
  const y = Math.min(Math.max(0, line.y - h * 0.94), 1 - h);
  return { x, y, w, h };
}

/** No lines found: the signature low on the right (as "Podpisz" puts it), the date on the left at its foot. */
export function signFallback(pageAspect: number, sigAspect: number): { x: number; y: number; w: number; h: number } {
  const { w, h } = fitStamp(0.35, pageAspect, sigAspect, 0.5);
  return { x: 0.55, y: Math.max(0, 0.82 - h), w, h };
}
