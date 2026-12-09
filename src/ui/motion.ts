/**
 * Small helpers for the app's animations. Nothing moves when the phone asks for less motion (or
 * "Ogranicz animacje" is on in the settings), nor
 * where the browser cannot animate (then the change simply happens at once).
 */
export function motionOk(): boolean {
  return (
    typeof window !== 'undefined' &&
    document.documentElement.getAttribute('data-motion') !== 'reduced' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Less motion asked for (by the phone or by "Ogranicz animacje"); a browser that cannot say is not asking. */
export function motionReduced(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.getAttribute('data-motion') === 'reduced') return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function canAnimate(el: Element | null | undefined): el is Element & { animate: Element['animate'] } {
  return !!el && typeof (el as { animate?: unknown }).animate === 'function' && motionOk();
}

/** A box seen on the screen (at least partly). */
export function onScreen(r: DOMRect): boolean {
  return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
}

/** The thumbnail picture of a page in the grid, if it is there and seen. */
export function thumbOf(pageId: string): DOMRect | null {
  const el = document.querySelector(
    `.cell[data-page="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(pageId) : pageId}"] .thumb-frame`,
  );
  const r = el?.getBoundingClientRect();
  return r && onScreen(r) ? r : null;
}

/**
 * A short buzz at a moment that matters (saved, corners caught, a page picked up). Android only:
 * an iPhone does not let web pages vibrate. Nothing when the phone asks for less motion.
 */
export function buzz(pattern: number | number[] = 10): void {
  try {
    if (!motionOk()) return;
    navigator.vibrate?.(pattern);
  } catch {
    // not allowed yet (no tap so far) or not there
  }
}

/** Where the last tap on the start screen was, so what opens can grow out of it. */
let tap: { x: number; y: number; t: number } | null = null;
export function noteTap(x: number, y: number): void {
  tap = { x, y, t: Date.now() };
}
/** The last tap, if it was recent (a file chooser in between may take a while). */
export function lastTap(withinMs = 60_000): { x: number; y: number } | null {
  return tap && Date.now() - tap.t < withinMs ? tap : null;
}

type ViewTransitionDoc = Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };

/**
 * A change of the whole look (theme, colour): the new look spreads as a circle from where the finger
 * was. Where the browser cannot (or the phone asks for less motion) it simply changes at once.
 */
export function revealChange(update: () => void, at?: { x: number; y: number }): void {
  const doc = document as ViewTransitionDoc;
  if (!doc.startViewTransition || !motionOk()) return update();
  const x = at?.x ?? window.innerWidth / 2;
  const y = at?.y ?? window.innerHeight / 2;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  try {
    const t = doc.startViewTransition(update);
    void t.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => {});
  } catch {
    update();
  }
}

/** The small picture a document is being opened from (in "Moje dokumenty"): it grows into the editor. */
let origin: { rect: DOMRect; src: string | null; t: number } | null = null;
export function noteOrigin(rect: DOMRect, src: string | null): void {
  origin = { rect, src, t: Date.now() };
}
/** Takes the picture to grow from, once, if it was noted recently (opening may take a moment). */
export function takeOrigin(withinMs = 5000): { rect: DOMRect; src: string | null } | null {
  const o = origin;
  origin = null;
  return o && Date.now() - o.t < withinMs ? o : null;
}

/**
 * "Not now": a button that cannot do anything at the moment gives a short shake from side to side
 * (and a small double buzz on Android) instead of doing nothing at all.
 */
export function nope(el: Element | null): void {
  buzz([8, 40, 8]);
  if (!canAnimate(el)) return;
  el.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-5px)' },
      { transform: 'translateX(5px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(2px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 360, easing: 'ease-out' },
  );
}
