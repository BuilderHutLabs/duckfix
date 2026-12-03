/** How "Podziel" chooses its cuts. */
export type SplitMode = 'each' | 'cuts' | 'every';

/**
 * Where the document is cut, as page indexes: cut `i` starts a new part at page `i` (1 … n-1).
 * "each": before every page; "every": after each `every` pages; "cuts": the chosen ones.
 */
export function cutsFor(mode: SplitMode, n: number, cuts: Set<number>, every: number): Set<number> {
  const out = new Set<number>();
  for (let i = 1; i < n; i++) {
    if (mode === 'each' || (mode === 'every' && i % every === 0) || (mode === 'cuts' && cuts.has(i))) out.add(i);
  }
  return out;
}

/** The pages of each part, between the cuts. */
export function partsOf<T>(pages: T[], cuts: Set<number>): T[][] {
  const parts: T[][] = [];
  pages.forEach((p, i) => {
    if (i === 0 || cuts.has(i)) parts.push([]);
    parts[parts.length - 1].push(p);
  });
  return parts;
}
