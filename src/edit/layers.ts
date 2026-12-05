import type { Box, Mark, Page, Stamp } from '../model/document';
import { strokeBox } from './draw';

/**
 * What lies over what on a page. Signatures, stamps and pictures (`stamps`) are drawn in two groups
 * around the "Edytuj" drawings (`marks`): those marked `under` first, then the drawings, then the rest;
 * inside each group the later one is on top.
 */
export const stampsUnder = (stamps: Stamp[] | undefined): Stamp[] => (stamps ?? []).filter((s) => s.under);
export const stampsOver = (stamps: Stamp[] | undefined): Stamp[] => (stamps ?? []).filter((s) => !s.under);

/** The area a drawing covers (an arrow's box made positive, a stroke's points). */
export function markArea(m: Mark): Box {
  if ('points' in m) return strokeBox(m.points);
  return { x: Math.min(m.x, m.x + m.w), y: Math.min(m.y, m.y + m.h), w: Math.abs(m.w), h: Math.abs(m.h) };
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function without<T extends object>(o: T, key: keyof T): T {
  const { [key]: _gone, ...rest } = o;
  return rest as T;
}
const setUnder = (s: Stamp, under: boolean): Stamp => (under ? { ...s, under: true } : without(s, 'under'));

function move<T extends { id: string }>(list: T[], id: string, to: 'front' | 'back'): T[] {
  const item = list.find((x) => x.id === id)!;
  const rest = list.filter((x) => x.id !== id);
  return to === 'front' ? [...rest, item] : [item, ...rest];
}

function reorder(page: Page, id: string, to: 'front' | 'back'): Page {
  const stamps = page.stamps ?? [];
  const marks = page.marks ?? [];
  if (stamps.some((s) => s.id === id)) {
    return { ...page, stamps: move(stamps, id, to).map((s) => (s.id === id ? setUnder(s, to === 'back') : s)) };
  }
  const m = marks.find((x) => x.id === id);
  if (!m) return page;
  // a drawing goes over (or under) the signatures it touches as well: they change their group
  const area = markArea(m);
  return {
    ...page,
    marks: move(marks, id, to),
    ...(page.stamps && { stamps: stamps.map((s) => (overlaps(area, s) ? setUnder(s, to === 'front') : s)) }),
  };
}

/** "Na wierzch": over everything it touches. */
export const bringToFront = (page: Page, id: string): Page => reorder(page, id, 'front');
/** "Pod spód": under everything it touches. */
export const sendToBack = (page: Page, id: string): Page => reorder(page, id, 'back');

/** "Zablokuj" / "Odblokuj" a signature or a drawing. */
export function setLocked(page: Page, id: string, locked: boolean): Page {
  const lock = <T extends { id: string; locked?: boolean }>(x: T): T =>
    x.id !== id ? x : locked ? { ...x, locked: true } : without(x, 'locked');
  return {
    ...page,
    ...(page.stamps && { stamps: page.stamps.map(lock) }),
    ...(page.marks && { marks: page.marks.map(lock) }),
  };
}

export const isLocked = (page: Page, id: string): boolean =>
  !!((page.stamps ?? []).find((s) => s.id === id)?.locked || (page.marks ?? []).find((m) => m.id === id)?.locked);
