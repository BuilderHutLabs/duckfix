/**
 * Small helpers for the app's animations. Nothing moves when the phone asks for less motion, nor
 * where the browser cannot animate (then the change simply happens at once).
 */
export function motionOk(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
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
