import type { StampKind } from './stamps';

/**
 * "Szybko wstaw": ready things put on the page with one tap. The person chooses which (at most
 * QUICK_LIMIT), in which order, and may add texts of their own.
 */
export type QuickKind = 'date' | 'check' | 'cross' | 'initials' | 'name' | 'placeDate' | 'signDate' | 'stamp' | 'text';

export interface QuickItem {
  id: string;
  kind: QuickKind;
  /** A ready-made stamp (Za zgodność, Zapłacono…). */
  stamp?: StampKind;
  /** An own text ("Proszę o podpis"). */
  text?: string;
}

/** At most this many on the card: it stays one glance, two rows of four. */
export const QUICK_LIMIT = 8;

export const BUILT_IN: QuickItem[] = [
  { id: 'date', kind: 'date' },
  { id: 'check', kind: 'check' },
  { id: 'cross', kind: 'cross' },
  { id: 'initials', kind: 'initials' },
  { id: 'name', kind: 'name' },
  { id: 'placeDate', kind: 'placeDate' },
  /** "Podpis z datą": the saved signature and "Wrocław, dnia …" together. */
  { id: 'signDate', kind: 'signDate' },
  { id: 'stamp-certified', kind: 'stamp', stamp: 'certified' },
  { id: 'stamp-paid', kind: 'stamp', stamp: 'paid' },
  { id: 'stamp-received', kind: 'stamp', stamp: 'received' },
  { id: 'stamp-copy', kind: 'stamp', stamp: 'copy' },
];

/** On at first: few, so the card is not crowded. */
export const DEFAULT_ON = ['date', 'signDate', 'check', 'initials', 'stamp-certified', 'stamp-paid'];
/** Items added after the first version, offered once to people with a card of their own: [id, place]. */
export const NEW_ITEMS: Array<[string, number]> = [['signDate', 1]];

export interface QuickConfig {
  /** The chosen ones, in their order on the card. */
  on: string[];
  /** Own texts. */
  custom: Array<{ id: string; text: string }>;
  /** The card was left open last time. */
  open: boolean;
  /** Tucked to the left edge as a small tab (it hid what was under it). */
  tucked?: boolean;
  /** The NEW_ITEMS already offered (put on the card once; turned off later, they stay off). */
  offered?: string[];
}

export const defaultQuick = (): QuickConfig => ({ on: [...DEFAULT_ON], custom: [], open: false, offered: NEW_ITEMS.map(([id]) => id) });

/** A card set up before an item existed gets it once, at its place, when there is room. */
export function offerNew(c: QuickConfig, items: Array<[string, number]> = NEW_ITEMS): QuickConfig {
  let on = c.on;
  const offered = new Set(c.offered ?? []);
  for (const [id, at] of items) {
    if (offered.has(id)) continue;
    offered.add(id);
    if (!on.includes(id) && on.length < QUICK_LIMIT) on = [...on.slice(0, at), id, ...on.slice(at)];
  }
  return on === c.on && offered.size === (c.offered ?? []).length ? c : { ...c, on, offered: [...offered] };
}

/** Every item there is: the ready ones and the person's own texts. */
export function allItems(c: QuickConfig): QuickItem[] {
  return [...BUILT_IN, ...c.custom.map((t) => ({ id: t.id, kind: 'text' as const, text: t.text }))];
}

/** The chosen items in their order (ones no longer there are left out). */
export function chosenItems(c: QuickConfig): QuickItem[] {
  const all = new Map(allItems(c).map((i) => [i.id, i]));
  return c.on.map((id) => all.get(id)).filter((i): i is QuickItem => !!i);
}

/** Turns an item on (at the end, if there is room) or off. Unchanged when the limit is reached. */
export function toggleQuick(c: QuickConfig, id: string): QuickConfig {
  if (c.on.includes(id)) return { ...c, on: c.on.filter((x) => x !== id) };
  if (c.on.length >= QUICK_LIMIT) return c;
  return { ...c, on: [...c.on, id] };
}

/** Moves the chosen item at `from` to `to`. */
export function moveQuick(c: QuickConfig, from: number, to: number): QuickConfig {
  if (from === to || from < 0 || from >= c.on.length) return c;
  const on = [...c.on];
  const [id] = on.splice(from, 1);
  on.splice(Math.max(0, Math.min(on.length, to)), 0, id);
  return { ...c, on };
}

/** Adds an own text, on the card too when there is room. */
export function addCustom(c: QuickConfig, text: string, id: string = crypto.randomUUID()): QuickConfig {
  const clean = text.trim();
  if (!clean) return c;
  const item = { id: `text-${id}`, text: clean };
  const next = { ...c, custom: [...c.custom, item] };
  return next.on.length < QUICK_LIMIT ? { ...next, on: [...next.on, item.id] } : next;
}

/** Changes an own text; an empty one removes it. */
export function editCustom(c: QuickConfig, id: string, text: string): QuickConfig {
  const clean = text.trim();
  if (!clean) return { ...c, custom: c.custom.filter((t) => t.id !== id), on: c.on.filter((x) => x !== id) };
  return { ...c, custom: c.custom.map((t) => (t.id === id ? { ...t, text: clean } : t)) };
}

/** "Jan Maria Kowalski" → "J.M.K." */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => `${w[0].toLocaleUpperCase()}.`)
    .join('');
}
