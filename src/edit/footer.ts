import type { Box, Doc, Footer, FooterItem, FooterSlot, Mark, Page } from '../model/document';
import { LINE_HEIGHT } from './text';

export type { Footer, FooterItem, FooterSlot, NumberFormat } from '../model/document';

export const FOOTER_SLOTS: readonly FooterSlot[] = ['tl', 'tc', 'tr', 'bl', 'bc', 'br'];
/** Words of the numbers in the app's language ("Strona", "z", "str.") and the annex text of the ready style. */
export type FooterWords = { page: string; of: string; short: string; annex: string };

/** Font height as a fraction of the page height for S / M / L (about 8, 10 and 12 pt on A4). */
export const FOOTER_FONT = { 1: 0.0095, 2: 0.0118, 3: 0.0142 } as const;
/** Distance from the top / bottom edge and from the sides, in page fractions. */
const EDGE_Y = 0.025;
const EDGE_X = 0.06;
export const FOOTER_INK = { gray: '#6b6b6b', black: '#111111', blue: '#1a3a9c' } as const;

/** The number as it is written: 2, 2 / 10, Strona 2 z 10, UM-0002, … */
export function numberText(item: Extract<FooterItem, { kind: 'number' }>, n: number, total: number, w: FooterWords): string {
  switch (item.format) {
    case 'n':
      return `${n}`;
    case 'nt':
      return `${n} / ${total}`;
    case 'nOfT':
      return `${n} ${w.of} ${total}`;
    case 'page':
      return `${w.page} ${n}`;
    case 'pageOfT':
      return `${w.page} ${n} ${w.of} ${total}`;
    case 'dash':
      return `– ${n} –`;
    case 'short':
      return `${w.short} ${n}`;
    case 'code':
      return `${item.prefix ?? ''}${String(n).padStart(4, '0')}`;
  }
}

/** What a place shows on the page at `index` (0-based) of `total`. */
export function itemText(item: FooterItem, index: number, total: number, start: number, w: FooterWords): string {
  return item.kind === 'text' ? item.text.trim() : numberText(item, start + index, start + total - 1, w);
}

/** The footer of one page as text marks (not stored: made again for each picture and each save). */
export function footerMarks(footer: Footer, index: number, total: number, w: FooterWords): Mark[] {
  if (footer.skipFirst && index === 0) return [];
  const h = FOOTER_FONT[footer.size] * LINE_HEIGHT;
  const marks: Mark[] = [];
  for (const slot of FOOTER_SLOTS) {
    const item = footer.items[slot];
    if (!item) continue;
    const text = itemText(item, index, total, footer.start, w);
    if (!text) continue;
    const col = slot[1];
    marks.push({
      id: `footer-${slot}`,
      kind: 'text',
      text,
      color: 'black',
      ink: FOOTER_INK[footer.color],
      size: 1,
      font: footer.font === 'sans' ? undefined : footer.font,
      align: col === 'c' ? 'center' : col === 'r' ? 'right' : undefined,
      x: EDGE_X,
      y: slot[0] === 't' ? EDGE_Y : 1 - EDGE_Y - h,
      w: 1 - 2 * EDGE_X,
      h,
    });
  }
  return marks;
}

/** A page's footer in its own frame: on a cropped page it sits in the part that is kept. */
export function pageFooter(footer: Footer, page: Pick<Page, 'crop'>, index: number, total: number, w: FooterWords): Mark[] {
  const marks = footerMarks(footer, index, total, w);
  const c: Box | undefined = page.crop;
  if (!c) return marks;
  return marks.map((m) => (m.kind === 'text' ? { ...m, x: c.x + m.x * c.w, y: c.y + m.y * c.h, w: m.w * c.w, h: m.h * c.h } : m));
}

/** Where a page stands in the numbering ("2 of 5"), or null when it gets no footer (not chosen). */
export function footerPlace(footer: Footer, pageIds: readonly string[], id: string): { index: number; total: number } | null {
  if (!footer.pages) {
    const index = pageIds.indexOf(id);
    return index < 0 ? null : { index, total: pageIds.length };
  }
  const chosen = new Set(footer.pages);
  const numbered = pageIds.filter((p) => chosen.has(p));
  const index = numbered.indexOf(id);
  return index < 0 ? null : { index, total: numbered.length };
}

/** The doc as it is saved: every page with its footer on top of its own marks (the same doc without a footer). */
export function withFooter(doc: Doc, w: FooterWords): Doc {
  const footer = doc.footer;
  if (!footer) return doc;
  const ids = doc.pages.map((p) => p.id);
  return {
    ...doc,
    pages: doc.pages.map((p) => {
      const at = footerPlace(footer, ids, p.id);
      const extra = at ? pageFooter(footer, p, at.index, at.total, w) : [];
      return extra.length ? { ...p, marks: [...(p.marks ?? []), ...extra] } : p;
    }),
  };
}

/** "UM-" from "Umowa najmu": the first letters of the first two words (DOK- when there are none). */
export function codePrefix(name: string): string {
  const letters = name
    .split(/\s+/)
    .map((word) => word.match(/\p{L}/u)?.[0] ?? '')
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toLocaleUpperCase();
  return `${letters || 'DOK'}-`;
}

export const FOOTER_STYLES = ['classic', 'full', 'annex', 'letter', 'name', 'code'] as const;
export type FooterStyle = (typeof FOOTER_STYLES)[number];

/** The places a ready style fills. */
export function footerStyle(style: FooterStyle, ctx: { date: string; name: string; words: FooterWords }): Footer['items'] {
  switch (style) {
    case 'classic':
      return { bc: { kind: 'number', format: 'n' } };
    case 'full':
      return { bc: { kind: 'number', format: 'pageOfT' } };
    case 'annex':
      return { bl: { kind: 'text', text: ctx.words.annex }, br: { kind: 'number', format: 'short' } };
    case 'letter':
      return { bl: { kind: 'text', text: ctx.date }, br: { kind: 'number', format: 'nt' } };
    case 'name':
      return { bl: { kind: 'text', text: ctx.name }, br: { kind: 'number', format: 'nt' } };
    case 'code':
      return { br: { kind: 'number', format: 'code', prefix: codePrefix(ctx.name) } };
  }
}

/** A new footer: the full number at the bottom in the middle, small and grey. */
export const DEFAULT_FOOTER: Footer = {
  items: { bc: { kind: 'number', format: 'pageOfT' } },
  font: 'sans',
  size: 2,
  color: 'gray',
  start: 1,
  skipFirst: false,
  style: 'full',
};
