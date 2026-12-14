import { storageKey } from '../../config';
import { HIGHLIGHT_COLORS, INK_COLORS, type HighlightColor, type InkColor } from '../../model/document';
import { LINE_DEFAULT, LINE_MAX } from '../../edit/draw';
import type { MarkSize } from '../../edit/text';

export interface EditStyle {
  ink: InkColor;
  size: MarkSize;
  highlight: HighlightColor;
  /** "Grubość" of new lines (Pióro, shapes, Skreśl, Kółko, Zetka): 1–12. */
  line: number;
  /** The six inks of the row, the person's own: a colour from "Więcej kolorów" takes the chosen one's place. */
  row: InkColor[];
  /** The five highlighter colours of its row, swapped the same way. */
  hlRow: HighlightColor[];
  /** "Wypełnienie" of new Prostokąty and Kółka (else "Obrys"). */
  filled: boolean;
  /** "Wygładź" for Pióro. */
  smooth: boolean;
  /** The gumka's size (1 small, 2 medium, 3 large). */
  eraser: 1 | 2 | 3;
}

export const ROW_SIZE = 6;
const ROW_DEFAULT: InkColor[] = ['black', 'blue', 'red', 'green', 'orange', 'white'];
const HL_ROW_DEFAULT: HighlightColor[] = ['yellow', 'green', 'pink', 'blue', 'orange'];

const KEY = storageKey('duckfix-edit-style');
const DEFAULT: EditStyle = {
  ink: 'black',
  size: 2,
  highlight: 'yellow',
  line: LINE_DEFAULT,
  row: ROW_DEFAULT,
  hlRow: HL_ROW_DEFAULT,
  filled: false,
  smooth: false,
  eraser: 2,
};

const isInk = (c: unknown): c is InkColor => INK_COLORS.includes(c as InkColor);

/**
 * The row after picking `c` from "Więcej kolorów": it takes the place of `chosen` (the colour picked
 * before), so the person swaps any of the six for another. Already in the row: nothing moves. The
 * chosen colour not in the row (an older mark's): the fourth place takes it.
 */
export function swapInRow<C extends string>(row: C[], chosen: C, c: C): C[] {
  if (row.includes(c)) return row;
  const at = row.indexOf(chosen);
  return row.map((r, i) => (i === (at < 0 ? 3 : at) ? c : r));
}

/** A saved row, if it is six different inks; an older style's two last-used inks fill places 4 and 5. */
function rowOf(v: Partial<EditStyle> & { recent?: unknown }): InkColor[] {
  const row = Array.isArray(v.row) ? v.row : null;
  if (row && row.length === ROW_SIZE && row.every(isInk) && new Set(row).size === ROW_SIZE) return row;
  const recent = (Array.isArray(v.recent) ? v.recent : []).filter((c) => isInk(c) && !ROW_DEFAULT.slice(0, 3).includes(c) && c !== 'white');
  if (recent.length) {
    const two = [...new Set([...recent, 'green', 'orange'] as InkColor[])].slice(0, 2);
    return ['black', 'blue', 'red', ...two, 'white'];
  }
  return ROW_DEFAULT;
}

/** A saved highlighter row, if it is five different highlighter colours. */
function hlRowOf(v: unknown): HighlightColor[] {
  const ok = (c: unknown) => HIGHLIGHT_COLORS.includes(c as HighlightColor);
  return Array.isArray(v) && v.length === HL_ROW_DEFAULT.length && v.every(ok) && new Set(v).size === v.length
    ? (v as HighlightColor[])
    : HL_ROW_DEFAULT;
}

/** Colour, size and thickness of new marks, remembered on this phone. */
export function loadEditStyle(): EditStyle {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Partial<EditStyle> & { recent?: unknown }) | null;
    const line = Number(v?.line);
    return {
      ink: isInk(v?.ink) ? v!.ink : 'black',
      size: v?.size === 1 || v?.size === 3 ? v.size : 2,
      highlight: HIGHLIGHT_COLORS.includes(v?.highlight as HighlightColor) ? (v!.highlight as HighlightColor) : 'yellow',
      line: Number.isInteger(line) && line >= 1 && line <= LINE_MAX ? line : LINE_DEFAULT,
      row: rowOf(v ?? {}),
      hlRow: hlRowOf(v?.hlRow),
      filled: v?.filled === true,
      smooth: v?.smooth === true,
      eraser: v?.eraser === 1 || v?.eraser === 3 ? v.eraser : 2,
    };
  } catch {
    return DEFAULT;
  }
}

export function saveEditStyle(s: EditStyle): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}
