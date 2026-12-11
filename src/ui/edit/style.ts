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
  /** The two inks picked last from "Więcej kolorów", shown in the row after black, blue and red. */
  recent: InkColor[];
}

/** Always in the row of colours: the usual pen inks, and white (to write on a dark page). */
export const FIXED_INKS: readonly InkColor[] = ['black', 'blue', 'red'];
const ALWAYS: readonly InkColor[] = [...FIXED_INKS, 'white'];
const RECENT_DEFAULT: InkColor[] = ['green', 'orange'];

const KEY = storageKey('duckfix-edit-style');
const DEFAULT: EditStyle = { ink: 'black', size: 2, highlight: 'yellow', line: LINE_DEFAULT, recent: RECENT_DEFAULT };

const isInk = (c: unknown): c is InkColor => INK_COLORS.includes(c as InkColor);

/**
 * The two last-used inks after picking `c`. A colour already in the row stays where it is (the dots never
 * jump under the finger); a new one from the palette comes first and the older of the two goes. Black,
 * blue, red and white are always in the row.
 */
export function rememberInk(recent: InkColor[], c: InkColor): InkColor[] {
  if (ALWAYS.includes(c) || recent.includes(c)) return recent;
  return [c, ...recent.filter((r) => r !== c)].slice(0, 2);
}

/** Colour, size and thickness of new marks, remembered on this phone. */
export function loadEditStyle(): EditStyle {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<EditStyle> | null;
    const kept = (Array.isArray(v?.recent) ? v.recent : []).filter((c) => isInk(c) && !ALWAYS.includes(c));
    const recent = [...new Set([...kept, ...RECENT_DEFAULT])].slice(0, 2);
    const line = Number(v?.line);
    return {
      ink: isInk(v?.ink) ? v!.ink : 'black',
      size: v?.size === 1 || v?.size === 3 ? v.size : 2,
      highlight: HIGHLIGHT_COLORS.includes(v?.highlight as HighlightColor) ? (v!.highlight as HighlightColor) : 'yellow',
      line: Number.isInteger(line) && line >= 1 && line <= LINE_MAX ? line : LINE_DEFAULT,
      recent,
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
