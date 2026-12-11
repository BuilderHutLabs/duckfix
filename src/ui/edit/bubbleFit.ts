/** A box on the screen (px). */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface BubbleFit {
  /** The bar's top-left corner on the screen (px). */
  x: number;
  y: number;
  side: 'above' | 'below' | 'inside';
  /** Where its arrow points, from the bar's left edge (px). */
  arrow: number;
  /** The item is off the screen: no bar until it is back. */
  hidden: boolean;
}

/** Room kept between the bar and the edges of what is seen (px). */
const MARGIN = 8;
/** The arrow stays this far from the bar's rounded corners (px). */
const ARROW_EDGE = 18;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

/**
 * Where the bar over a selected item goes, all in screen px: over the item when it fits under the
 * top bar, under it when that fits over the tools, otherwise inside the part of the item that is
 * seen. Sideways it stays on the screen and its arrow points at the (seen part of the) item. An
 * item zoomed or moved off the screen gets no bar.
 */
export function fitBubble(item: ScreenBox, size: { w: number; h: number }, gap: number, area: ScreenBox): BubbleFit {
  const seen = {
    left: Math.max(item.left, area.left),
    right: Math.min(item.right, area.right),
    top: Math.max(item.top, area.top),
    bottom: Math.min(item.bottom, area.bottom),
  };
  const hidden = seen.left >= seen.right || seen.top >= seen.bottom;
  const cx = (seen.left + seen.right) / 2;
  const x = clamp(cx - size.w / 2, area.left + MARGIN, Math.max(area.left + MARGIN, area.right - MARGIN - size.w));
  const arrow = clamp(cx - x, ARROW_EDGE, size.w - ARROW_EDGE);
  if (item.top - gap - size.h >= area.top + MARGIN) return { x, y: item.top - gap - size.h, side: 'above', arrow, hidden };
  if (item.bottom + gap + size.h <= area.bottom - MARGIN) return { x, y: item.bottom + gap, side: 'below', arrow, hidden };
  const y = clamp((seen.top + seen.bottom) / 2 - size.h / 2, area.top + MARGIN, Math.max(area.top + MARGIN, area.bottom - MARGIN - size.h));
  return { x, y, side: 'inside', arrow, hidden };
}
