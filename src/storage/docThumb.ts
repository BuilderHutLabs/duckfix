import { effectiveRotation, type Page } from '../model/document';
import type { SourceFile } from '../import/importFiles';
import { releaseCanvas, renderPage } from '../imaging/render';
import { cropRect, paintPageItems } from '../edit/paint';
import { rotatedSize } from '../export/rasterize';

/**
 * Long side in pixels: sharp on a phone screen (about 3 screen pixels to one) even in the grid's big
 * tiles. Version 1 was 160 px, blurry there.
 */
const SIDE = 720;
/** Pictures made with an older, smaller size are made again. */
export const THUMB_VERSION = 3;

/**
 * Small picture of a page for "Moje dokumenty", as the page will be saved: turned and straightened,
 * with what was put on it (a template's text, signatures, marks) and its crop (JPEG data URL), or null.
 * Version 2 showed only the sheet: a page made from a template looked empty.
 */
export async function docThumbnail(page: Page, source: SourceFile): Promise<string | null> {
  let raw: HTMLCanvasElement | null = null;
  try {
    raw = await renderPage(source, page.source, SIDE);
    // rendered raw: the page's own /Rotate plus the user's turn, and the straightening
    const deg = effectiveRotation(page) + page.skewDeg;
    const full = rotatedSize(raw.width, raw.height, deg);
    let out = document.createElement('canvas');
    out.width = full.w;
    out.height = full.h;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.translate(out.width / 2, out.height / 2);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.drawImage(raw, -raw.width / 2, -raw.height / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    await paintPageItems(ctx, page, full.w, full.h);
    if (page.crop) {
      const c = cropRect(page.crop, full.w, full.h);
      const cut = document.createElement('canvas');
      cut.width = c.w;
      cut.height = c.h;
      cut.getContext('2d')?.drawImage(out, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
      releaseCanvas(out);
      out = cut;
    }
    const url = out.toDataURL('image/jpeg', 0.75);
    releaseCanvas(out);
    return url.startsWith('data:image') ? url : null;
  } catch {
    return null;
  } finally {
    if (raw) releaseCanvas(raw);
  }
}
