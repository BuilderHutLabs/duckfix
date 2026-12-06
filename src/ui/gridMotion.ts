import { buzz, canAnimate, motionOk } from './motion';

/**
 * Pages leaving the grid: they shrink and fade, then the others glide into the room they left
 * (measured before the change, played after it: FLIP).
 */
let snapshot: Map<string, DOMRect> | null = null;
const cells = () => [...document.querySelectorAll<HTMLElement>('.cell[data-page]')];

/** The places of the pages now, to glide from after the next change of the grid. */
export function captureGrid(): void {
  if (!motionOk()) return;
  snapshot = new Map(cells().map((el) => [el.dataset.page!, el.getBoundingClientRect()]));
}

/** After the grid changed: each page that moved glides from where it was. */
export function playGrid(): void {
  const before = snapshot;
  snapshot = null;
  if (!before) return;
  for (const el of cells()) {
    const old = before.get(el.dataset.page!);
    if (!old || !canAnimate(el)) continue;
    const now = el.getBoundingClientRect();
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    if (Math.abs(dx) + Math.abs(dy) < 1) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
      duration: 300,
      easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
    });
  }
}

/** How long the leaving pages shrink before they are removed (ms). */
export const LEAVE_MS = 180;

/** Removes pages with motion: they shrink and fade first, then `run` takes them out. */
export function removeWithMotion(ids: Iterable<string>, run: () => void): void {
  const set = new Set(ids);
  buzz(14);
  const leaving = cells().filter((el) => set.has(el.dataset.page!) && canAnimate(el));
  if (!leaving.length) return run();
  for (const el of leaving) {
    el.style.pointerEvents = 'none';
    el.animate(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(0.6)' },
      ],
      { duration: LEAVE_MS, easing: 'ease-in', fill: 'forwards' },
    );
  }
  window.setTimeout(() => {
    captureGrid();
    run();
  }, LEAVE_MS);
}
