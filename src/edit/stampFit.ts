/**
 * Size of a signature or stamp put on a page, as fractions of the page: `w` wide, as tall as its
 * picture's shape asks (`imgAspect` = width / height), at most `maxH` tall. When that is too tall
 * (a round stamp on a landscape page) it is made smaller as a whole, never stretched.
 */
export function fitStamp(w: number, pageAspect: number, imgAspect: number, maxH: number): { w: number; h: number } {
  const h = (w * pageAspect) / imgAspect;
  if (h <= maxH) return { w, h };
  return { w: (maxH * imgAspect) / pageAspect, h: maxH };
}
