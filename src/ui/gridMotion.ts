import { buzz, canAnimate, motionOk, onScreen } from './motion';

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

/** How long the leaving pages take to go before they are removed (ms). */
export const LEAVE_MS = 240;

/**
 * Removes pages with motion: each lifts a little, tips over and drops away fading, one just after
 * another; then `run` takes them out and the rest glide into the gap.
 */
export function removeWithMotion(ids: Iterable<string>, run: () => void): void {
  const set = new Set(ids);
  buzz(14);
  const leaving = cells().filter((el) => set.has(el.dataset.page!) && canAnimate(el));
  if (!leaving.length) return run();
  const stagger = Math.min(40, 120 / leaving.length);
  leaving.forEach((el, i) => {
    el.style.pointerEvents = 'none';
    const tilt = i % 2 ? 7 : -7;
    el.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 1, transform: 'scale(1.05)', offset: 0.25 },
        { opacity: 0, transform: `translateY(28px) scale(0.55) rotate(${tilt}deg)` },
      ],
      {
        duration: LEAVE_MS - stagger * Math.min(i, 3),
        delay: stagger * Math.min(i, 3),
        easing: 'cubic-bezier(0.5, 0, 0.75, 0)',
        fill: 'forwards',
      },
    );
  });
  window.setTimeout(() => {
    captureGrid();
    run();
  }, LEAVE_MS);
}

/** A page let go after a drag settles in its new place with a small bounce. */
export function landPage(pageId: string): void {
  if (!motionOk()) return;
  requestAnimationFrame(() => {
    const box = document.querySelector(`.cell[data-page="${CSS.escape(pageId)}"] .thumb-box`);
    if (!canAnimate(box)) return;
    box.animate([{ transform: 'scale(1.08)' }, { transform: 'scale(0.96)', offset: 0.55 }, { transform: 'scale(1)' }], {
      duration: 320,
      easing: 'ease-out',
    });
    buzz(6);
  });
}

/** How many of the pages seen fly into the button when saving starts. */
const FLY_MAX = 6;

/**
 * Saving starts: the pages seen on the screen lift off, fly in a short arc into the save button and
 * shrink into it one after another, and the button takes them in with a little gulp.
 */
export function flyPagesInto(target: Element | null): void {
  if (!target || !canAnimate(target)) return;
  const to = target.getBoundingClientRect();
  const tx = to.left + to.width / 2;
  const ty = to.top + to.height / 2;
  const imgs = [...document.querySelectorAll<HTMLImageElement>('.cell img.thumb-frame')]
    .filter((img) => onScreen(img.getBoundingClientRect()))
    .slice(0, FLY_MAX);
  if (!imgs.length) return;
  imgs.forEach((img, i) => {
    const r = img.getBoundingClientRect();
    // the picture's own turn (getBoundingClientRect is of the turned box: draw it unturned, then turn)
    const turn = img.style.transform || '';
    const w = img.offsetWidth;
    const h = img.offsetHeight;
    const fly = img.cloneNode() as HTMLImageElement;
    fly.className = 'save-fly';
    fly.removeAttribute('style');
    Object.assign(fly.style, {
      left: `${r.left + r.width / 2 - w / 2}px`,
      top: `${r.top + r.height / 2 - h / 2}px`,
      width: `${w}px`,
      height: `${h}px`,
    });
    document.body.appendChild(fly);
    const dx = tx - (r.left + r.width / 2);
    const dy = ty - (r.top + r.height / 2);
    const end = Math.min(1, 30 / Math.max(w, h));
    const tilt = (i % 2 ? 1 : -1) * (5 + i * 2);
    const a = fly.animate(
      [
        { transform: `translate(0, 0) scale(1) ${turn}`, opacity: 1 },
        {
          transform: `translate(${dx * 0.4}px, ${dy * 0.4 - 50}px) scale(${(1 + end) / 1.7}) ${turn} rotate(${tilt}deg)`,
          opacity: 1,
          offset: 0.5,
        },
        { transform: `translate(${dx}px, ${dy}px) scale(${end}) ${turn} rotate(${tilt / 2}deg)`, opacity: 0 },
      ],
      { duration: 620, delay: i * 60, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'both' },
    );
    a.onfinish = a.oncancel = () => fly.remove();
  });
  const land = 620 * 0.8 + (imgs.length - 1) * 60;
  target.animate(
    [
      { transform: 'scale(1)' },
      { transform: 'scale(1.06)', offset: 0.4 },
      { transform: 'scale(0.98)', offset: 0.75 },
      { transform: 'scale(1)' },
    ],
    { duration: 420, delay: land, easing: 'ease-out' },
  );
  window.setTimeout(() => buzz(8), land);
}
