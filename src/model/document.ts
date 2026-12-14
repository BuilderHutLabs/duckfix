import { skewPage, turnPage } from '../edit/turn';
import type { ScanFilter } from '../scan/enhance';

export type Rotation = 0 | 90 | 180 | 270;
export type PageFlag = 'check-orientation' | 'low-text' | 'blank';

export type SourceRef =
  | {
      kind: 'pdf';
      fileId: string;
      pageIndex: number;
      baseRotation: Rotation;
      /** The page's text is its content (a digital page, or a scan with a recognised text layer). */
      hasTextLayer: boolean;
      /** Letters in the page's own text (spaces left out); missing on documents saved before it was counted. */
      textChars?: number;
    }
  | { kind: 'image'; fileId: string };

export interface Page {
  id: string;
  source: SourceRef;
  rotation: Rotation;
  skewDeg: number;
  flags: PageFlag[];
  autoRotation: Rotation | null;
  analyzed: boolean;
  /** Look of the page ("Wygląd strony"); missing = as scanned. */
  filter?: ScanFilter;
  /** Signatures placed on the page. */
  stamps?: Stamp[];
  /** Things written or drawn on the page in "Edytuj" (covers, text, …). */
  marks?: Mark[];
  /** "Kadruj": the part of the saved page that is kept; missing = whole page. */
  crop?: Box;
}

/** A rectangle as fractions of the saved page (after rotation and straightening, before crop), origin top-left. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The first seven are the old ones (saved documents use them); the rest came with "Więcej kolorów". */
export const INK_COLORS = [
  'black',
  'blue',
  'red',
  'green',
  'orange',
  'purple',
  'white',
  'graphite',
  'gray',
  'navy',
  'sky',
  'teal',
  'darkGreen',
  'lime',
  'yellow',
  'maroon',
  'pink',
  'lavender',
  'brown',
  'gold',
] as const;
export type InkColor = (typeof INK_COLORS)[number];
/** The first five are the old ones; the rest came with "Więcej kolorów" (light, see-through over text). */
export const HIGHLIGHT_COLORS = [
  'yellow',
  'green',
  'pink',
  'blue',
  'orange',
  'lemon',
  'lime',
  'mint',
  'turquoise',
  'sky',
  'lavender',
  'violet',
  'raspberry',
  'peach',
  'gray',
] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

/** An item on the page in "Edytuj"; same frame as signatures. "Zablokuj": `locked` keeps it in place. */
export type Mark =
  /** fill: "Popraw tekst" covers in the colour of the paper (missing: the colour itself) */
  /** rot: clockwise degrees around the middle (the page was straightened with it on) */
  (
    | ({ id: string; kind: 'cover'; color: 'white' | 'black'; fill?: string; rot?: number } & Box)
    | ({
        id: string;
        kind: 'text';
        text: string;
        color: InkColor;
        size: 1 | 2 | 3;
        /** Pogrubienie. */
        bold?: boolean;
        /** A white box behind the text (it reads on a busy background). */
        bg?: boolean;
        /** Pismo odręczne; serif / mono for page numbers. */
        font?: 'hand' | 'serif' | 'mono';
        /** Centred or right-aligned in its box (page numbers); missing: from the left. */
        align?: 'center' | 'right';
        /** A colour of its own (page numbers in grey), instead of `color`. */
        ink?: string;
        /** Clockwise turn in degrees around the box centre (the page was turned with it on). */
        rot?: number;
        /** "Popraw tekst": the id of the cover this text put over the old words (removed with it). */
        covers?: string;
      } & Box)
    | ({ id: string; kind: 'check' | 'cross'; color: InkColor; rot?: number } & Box)
    /** arrow: from (x, y) to (x + w, y + h); w and h may be negative */
    /** lw: line thickness 1–12 (see lineLevel); missing = the thickness every shape had before */
    | ({ id: string; kind: 'rect' | 'ellipse'; color: InkColor; rot?: number; lw?: number; filled?: boolean } & Box)
    /** arrow, line: from (x, y) to (x + w, y + h); w and h may be negative */
    | ({ id: string; kind: 'arrow' | 'line'; color: InkColor; rot?: number; lw?: number } & Box)
    /** "Numerek": a round badge with a number (1, 2, 3…), square on the screen */
    | ({ id: string; kind: 'num'; color: InkColor; n: number; rot?: number } & Box)
    /** "Dymek": a box with text and a tail out to the point it shows (tx, ty, page fractions) */
    | ({ id: string; kind: 'callout'; color: InkColor; text: string; tx: number; ty: number; rot?: number; lw?: number } & Box)
    /** points: flat [x0, y0, x1, y1, …] */
    /** width: line thickness step (1 thin, 2 normal, 3 thick); missing = 1 */
    /** lw: line thickness 1–12, wins over the old three-step width */
    /** sharp: straight steps, no curves (a Zetka) */
    | { id: string; kind: 'pen'; color: InkColor; points: number[]; width?: 1 | 2 | 3; lw?: number; sharp?: boolean }
    /** thick: band height in page widths ("Na tekście": as tall as the letters); missing = the marker's own width */
    | { id: string; kind: 'highlight'; color: HighlightColor; points: number[]; thick?: number }
  ) & { locked?: boolean };

/** Patch for a mark: any of its fields (kind and id stay). */
export type MarkPatch = Partial<{
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  text: string;
  size: 1 | 2 | 3;
  points: number[];
  width: 1 | 2 | 3;
  lw: number;
  filled: boolean | undefined;
  n: number;
  tx: number;
  ty: number;
  bold: boolean;
  bg: boolean;
  font: 'hand' | 'serif' | 'mono' | undefined;
  locked: boolean | undefined;
}>;

/**
 * An image (signature) on a page: position and size as fractions of the page as it is saved
 * (after rotation and straightening), origin top-left.
 */
export interface Stamp {
  id: string;
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Clockwise turn in degrees around the box centre. */
  rot?: number;
  /** A ready-made stamp ("Pieczątka"): what it says, so its date can be changed later. */
  preset?: StampPreset;
  /** "Przezroczystość": 0.2 – 1 (missing: fully seen). */
  opacity?: number;
  /** "Pod spód": drawn under the "Edytuj" drawings (missing: over them). */
  under?: boolean;
  /** "Zablokuj": cannot be moved, resized or turned until unlocked. */
  locked?: boolean;
  /** What it is, for the names read out by screen readers: a QR code, a stamp (missing: a signature, or a stamp with `preset`). */
  what?: 'qr' | 'stamp';
}

/** What an image on a page is: its own name and the names of its buttons. */
export function stampWhat(s: Pick<Stamp, 'what' | 'preset'>): 'qr' | 'stamp' | 'signature' {
  return s.what ?? (s.preset ? 'stamp' : 'signature');
}

export interface StampPreset {
  kind: 'certified' | 'copy' | 'paid' | 'received' | 'filed';
  ink: 'red' | 'blue';
  /** YYYY-MM-DD */
  date: string;
  /** "Wpłynęło": the case number written on it (missing: a line to write it on). */
  caseNo?: string;
}

/** The six places of "Numeracja i stopka": top / bottom, left / centre / right. */
export type FooterSlot = 'tl' | 'tc' | 'tr' | 'bl' | 'bc' | 'br';
/** 2 · 2 / 10 · 2 z 10 · Strona 2 · Strona 2 z 10 · – 2 – · str. 2 · UM-0002 */
export type NumberFormat = 'n' | 'nt' | 'nOfT' | 'page' | 'pageOfT' | 'dash' | 'short' | 'code';
export type FooterItem = { kind: 'number'; format: NumberFormat; prefix?: string } | { kind: 'text'; text: string };
/** Page numbers and footer texts of the whole document (drawn on every page, renumbered as pages move). */
export interface Footer {
  items: Partial<Record<FooterSlot, FooterItem>>;
  font: 'sans' | 'serif' | 'mono';
  size: 1 | 2 | 3;
  color: 'gray' | 'black' | 'blue';
  /** The first page's number. */
  start: number;
  /** "Bez numeru na pierwszej stronie" (a cover letter): nothing there, the next page is still 2. */
  skipFirst: boolean;
  /** The ready style it started from (shown as chosen). */
  style?: string;
  /** "Tylko wybrane strony": the pages that get it (numbered among themselves); missing: every page. */
  pages?: string[];
}

export interface Doc {
  pages: Page[];
  footer?: Footer;
}

export function addRotation(a: Rotation, b: number): Rotation {
  return ((((a + b) % 360) + 360) % 360) as Rotation;
}

export function mapPages(doc: Doc, ids: string[], fn: (p: Page) => Page): Doc {
  const set = new Set(ids);
  return { ...doc, pages: doc.pages.map((p) => (set.has(p.id) ? fn(p) : p)) };
}

/** Flags a manual rotation resolves: the user has looked at the page ("checked"). */
const CHECKED_BY_ROTATION: readonly PageFlag[] = ['check-orientation', 'low-text', 'blank'];

/**
 * `aspectOf` gives width / height of a page as it looks before the turn (for upright text and signatures);
 * unknown pages are taken as A4 standing up.
 */
export function rotatePages(doc: Doc, ids: string[], delta: 90 | -90 | 180, aspectOf?: (id: string) => number | undefined): Doc {
  return mapPages(doc, ids, (p) => ({
    ...turnPage(p, delta, aspectOf?.(p.id) ?? Math.SQRT1_2),
    rotation: addRotation(p.rotation, delta),
    flags: p.flags.filter((f) => !CHECKED_BY_ROTATION.includes(f)),
  }));
}

export function movePage(doc: Doc, fromIndex: number, toIndex: number): Doc {
  const pages = [...doc.pages];
  const [moved] = pages.splice(fromIndex, 1);
  pages.splice(toIndex, 0, moved);
  return { ...doc, pages };
}

/** Sets the look (Kolor / Wybielony / Czarno-biały) of the given pages. */
export function setPageFilter(doc: Doc, ids: string[], filter: ScanFilter): Doc {
  return mapPages(doc, ids, (p) => ({ ...p, filter }));
}

export function addStamp(doc: Doc, pageId: string, stamp: Stamp): Doc {
  return mapPages(doc, [pageId], (p) => ({ ...p, stamps: [...(p.stamps ?? []), stamp] }));
}

export function moveStamp(
  doc: Doc,
  pageId: string,
  stampId: string,
  box: Partial<Pick<Stamp, 'x' | 'y' | 'w' | 'h' | 'rot' | 'src' | 'preset' | 'opacity' | 'locked'>>,
): Doc {
  return mapPages(doc, [pageId], (p) => ({
    ...p,
    stamps: (p.stamps ?? []).map((s) => (s.id === stampId ? { ...s, ...box } : s)),
  }));
}

export function removeStamp(doc: Doc, pageId: string, stampId: string): Doc {
  return mapPages(doc, [pageId], (p) => ({ ...p, stamps: (p.stamps ?? []).filter((s) => s.id !== stampId) }));
}

export function addMark(doc: Doc, pageId: string, mark: Mark): Doc {
  return mapPages(doc, [pageId], (p) => ({ ...p, marks: [...(p.marks ?? []), mark] }));
}

export function updateMark(doc: Doc, pageId: string, markId: string, patch: MarkPatch): Doc {
  return mapPages(doc, [pageId], (p) => ({
    ...p,
    marks: (p.marks ?? []).map((m) => (m.id === markId ? ({ ...m, ...patch } as Mark) : m)),
  }));
}

export function removeMark(doc: Doc, pageId: string, markId: string): Doc {
  return removeMarks(doc, pageId, [markId]);
}

/** Gumka: several marks gone at once (one undo step). */
export function removeMarks(doc: Doc, pageId: string, markIds: string[]): Doc {
  const gone = new Set(markIds);
  return mapPages(doc, [pageId], (p) => {
    const marks = p.marks ?? [];
    // a replacement's text takes its cover along: no gap is left where the old words were
    for (const m of marks) if (gone.has(m.id) && m.kind === 'text' && m.covers) gone.add(m.covers);
    return { ...p, marks: marks.filter((m) => !gone.has(m.id)) };
  });
}

/** "Na wszystkie strony": a copy of the mark (same place on the page) on each of the other pages. */
/** Several marks at once ("Popraw napis": a white cover and the new text), one change. */
export function addMarks(doc: Doc, pageId: string, marks: Mark[]): Doc {
  return mapPages(doc, [pageId], (p) => ({ ...p, marks: [...(p.marks ?? []), ...marks] }));
}

/** Largest tilt "Prostuj" sets by hand, either way (degrees). */
export const MAX_SKEW = 15;

/** "Prostuj": the page's tilt by hand (degrees, clockwise), within ±MAX_SKEW. */
/**
 * "Prostuj": the page's tilt. What is placed on the page turns with it (covers keep covering, text
 * keeps its place on the sheet); `aspect` = width / height of the raw page (A4 standing up if unknown).
 */
export function setSkew(doc: Doc, pageId: string, deg: number, aspect = Math.SQRT1_2): Doc {
  const skewDeg = Math.round(Math.min(MAX_SKEW, Math.max(-MAX_SKEW, deg)) * 10) / 10;
  return mapPages(doc, [pageId], (p) => ({ ...skewPage(p, p.skewDeg, skewDeg, aspect), skewDeg }));
}

export function copyMarkToPages(doc: Doc, mark: Mark, pageIds: string[], newId: () => string): Doc {
  return mapPages(doc, pageIds, (p) => ({ ...p, marks: [...(p.marks ?? []), { ...mark, id: newId() }] }));
}

/** "Na wszystkie strony" for a signature. */
export function copyStampToPages(
  doc: Doc,
  stamp: Stamp,
  pageIds: string[],
  newId: () => string,
  /** Page shapes (width / height as shown): a copy on a page of another shape keeps the stamp's own shape. */
  shapes?: { fromAspect: number; aspects: Map<string, number> },
): Doc {
  return mapPages(doc, pageIds, (p) => {
    const to = shapes?.aspects.get(p.id);
    let box = { x: stamp.x, y: stamp.y, w: stamp.w, h: stamp.h };
    if (shapes && to) {
      let w = stamp.w;
      let h = (stamp.h * to) / shapes.fromAspect;
      if (h > 0.9) {
        w *= 0.9 / h;
        h = 0.9;
      }
      box = { x: Math.min(stamp.x, 1 - w), y: Math.min(stamp.y, 1 - h), w, h };
    }
    return { ...p, stamps: [...(p.stamps ?? []), { ...stamp, ...box, id: newId() }] };
  });
}

const WHOLE = 0.005;
/** Sets the crop of the given pages; (almost) the whole page is stored as no crop. */
export function setCrop(doc: Doc, ids: string[], crop: Box | undefined): Doc {
  const whole = !crop || (crop.x < WHOLE && crop.y < WHOLE && crop.x + crop.w > 1 - WHOLE && crop.y + crop.h > 1 - WHOLE);
  return mapPages(doc, ids, (p) => {
    const next = { ...p };
    if (whole) delete next.crop;
    else next.crop = { ...crop };
    return next;
  });
}

export function deletePages(doc: Doc, ids: string[]): Doc {
  const set = new Set(ids);
  return { ...doc, pages: doc.pages.filter((p) => !set.has(p.id)) };
}

export function insertPages(doc: Doc, atIndex: number, pages: Page[]): Doc {
  const next = [...doc.pages];
  next.splice(atIndex, 0, ...pages);
  return { ...doc, pages: next };
}

export function applyAnalysis(doc: Doc, id: string, r: { rotation: Rotation; skewDeg: number; flags: PageFlag[] }): Doc {
  return mapPages(doc, [id], (p) => ({
    ...p,
    rotation: r.rotation,
    autoRotation: r.rotation,
    skewDeg: r.skewDeg,
    flags: [...r.flags],
    analyzed: true,
  }));
}

export function clearFlag(doc: Doc, id: string, flag: PageFlag): Doc {
  return mapPages(doc, [id], (p) => ({ ...p, flags: p.flags.filter((f) => f !== flag) }));
}

export function effectiveRotation(page: Page): Rotation {
  const base = page.source.kind === 'pdf' ? page.source.baseRotation : 0;
  return addRotation(base, page.rotation);
}

export function untouchedRate(doc: Doc): number {
  const analyzed = doc.pages.filter((p) => p.analyzed);
  if (analyzed.length === 0) return 0;
  return analyzed.filter((p) => p.rotation === p.autoRotation).length / analyzed.length;
}
