import { useEffect, useState, type ReactNode } from 'react';
import { effectiveRotation, type Page } from '../model/document';
import { Marks } from './edit/MarksSvg';
import { createThumbnailCache } from './thumbnails';
import { useThumb } from './useThumb';
import { useAppStore } from './store';

/** The thumbnail boxes (CSS pixels): small at the top of "Zapisz PDF", big on "Zapisano". */
const BOX = { small: { w: 50, h: 68 }, big: { w: 84, h: 116 } };

/**
 * The first page being saved, small, as a sheet of paper: at the top of "Zapisz PDF" and on "Zapisano".
 * What is written and put on it (a template's text, signatures, stamps) is drawn over the picture, as on
 * the page grid: a letter made from a template is a blank page with its text on top.
 * `count` puts the number of pages in the corner; `children` lays something over it (the ✓).
 */
export function SaveThumb({
  page,
  count,
  big,
  size,
  over,
  children,
}: {
  page: Page;
  count?: number;
  big?: boolean;
  /** Another box than small / big (CSS px): "Zamaż dane" shows the page being read large. */
  size?: { w: number; h: number };
  /** Drawn over the page itself, placed in fractions of it ("Zamaż dane": the places found). */
  over?: ReactNode;
  children?: ReactNode;
}) {
  const s = useAppStore();
  // sharp on the screen it is shown on: the box's longer side in the screen's own pixels
  const [cache] = useState(() => {
    const b = size ?? (big ? BOX.big : BOX.small);
    const side = Math.max(b.w, b.h) * (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    return createThumbnailCache(undefined, Math.min(900, Math.max(200, Math.ceil(side))));
  });
  useEffect(() => () => cache.clear(), [cache]);
  const thumb = useThumb(cache, page, s.sources.get(page.source.fileId));
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const rot = effectiveRotation(page);
  const box = size ?? (big ? BOX.big : BOX.small);
  // the page as saved: the picture turned by its rotation, fitted into the box
  const turned = natural && rot % 180 !== 0 ? { w: natural.h, h: natural.w } : natural;
  const fit = turned ? Math.min(box.w / turned.w, box.h / turned.h) : 0;
  const pw = turned ? turned.w * fit : box.w;
  const ph = turned ? turned.h * fit : box.h;
  const showOver = !!natural && ((page.marks?.length ?? 0) > 0 || (page.stamps?.length ?? 0) > 0);
  return (
    <span className={big ? 'save-thumb big' : 'save-thumb'} aria-hidden="true" style={size ? { width: size.w, height: size.h } : undefined}>
      {thumb?.status === 'ready' ? (
        <span className="save-thumb-page" style={{ width: pw, height: ph }}>
          <img
            src={thumb.url}
            alt=""
            draggable={false}
            onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            style={
              natural && rot % 180 !== 0
                ? { width: ph, height: pw, transform: `translate(-50%, -50%) rotate(${rot}deg)` }
                : { width: pw, height: ph, transform: rot ? `translate(-50%, -50%) rotate(${rot}deg)` : 'translate(-50%, -50%)' }
            }
          />
          {showOver && (
            <span className="save-thumb-over">
              <Marks marks={page.marks} pageW={pw} pageH={ph} />
              {page.stamps?.map((st) => (
                <img
                  key={st.id}
                  src={st.src}
                  alt=""
                  draggable={false}
                  style={{
                    left: `${st.x * 100}%`,
                    top: `${st.y * 100}%`,
                    width: `${st.w * 100}%`,
                    height: `${st.h * 100}%`,
                    transform: st.rot ? `rotate(${st.rot}deg)` : undefined,
                    opacity: st.opacity,
                  }}
                />
              ))}
            </span>
          )}
          {over && <span className="save-thumb-over">{over}</span>}
        </span>
      ) : (
        <span className="save-thumb-pending">{over && <span className="save-thumb-over">{over}</span>}</span>
      )}
      {count !== undefined && count > 1 && <span className="save-thumb-count">{count}</span>}
      {children}
    </span>
  );
}
