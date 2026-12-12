import type { Box } from '../../model/document';
import type { PageBox } from './pageBox';

/** The page's zoom in the preview: scale z, then moved by (x, y) px, from the stage's top-left. */
export type Zoom = { z: number; x: number; y: number };

/** Room kept between a selected item and the edge of what is seen (px). */
const EDGE = 12;

/**
 * The zoom after the page's box in the stage changed (the tool panel grew or shrank, the keyboard
 * came, the phone was turned) while zoomed in: the page stays as large on the screen and the spot at
 * the top-left of what is seen stays put, so the page does not run away. A selected item (`sel`, page
 * fractions) is kept in sight, moved only as far as needed. Zoomed out to 100% or less: the whole page.
 */
export function keepSpot(zm: Zoom, r0: PageBox, r1: PageBox, sel?: Box | null): Zoom {
  const z = (zm.z * r0.width) / r1.width;
  if (z < 1.03) return { z: 1, x: 0, y: 0 };
  let x = zm.x + zm.z * r0.left - z * r1.left;
  let y = zm.y + zm.z * r0.top - z * r1.top;
  if (sel) {
    const top = () => y + z * (r1.top + sel.y * r1.height);
    const left = () => x + z * (r1.left + sel.x * r1.width);
    const h = z * sel.h * r1.height;
    const w = z * sel.w * r1.width;
    if (top() + h > r1.stageH - EDGE) y -= top() + h - (r1.stageH - EDGE);
    if (top() < EDGE) y += EDGE - top();
    if (left() + w > r1.stageW - EDGE) x -= left() + w - (r1.stageW - EDGE);
    if (left() < EDGE) x += EDGE - left();
  }
  // never past the page's own edges
  x = Math.min(0, Math.max(r1.stageW * (1 - z), x));
  y = Math.min(0, Math.max(r1.stageH * (1 - z), y));
  return { z, x, y };
}
