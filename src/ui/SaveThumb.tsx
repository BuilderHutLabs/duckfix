import { useEffect, useState, type ReactNode } from 'react';
import { effectiveRotation, type Page } from '../model/document';
import { createThumbnailCache } from './thumbnails';
import { useThumb } from './useThumb';
import { useAppStore } from './store';

/**
 * The first page being saved, small, as a sheet of paper: at the top of "Zapisz PDF" and on "Zapisano".
 * `count` puts the number of pages in the corner; `children` lays something over it (the ✓).
 */
export function SaveThumb({ page, count, big, children }: { page: Page; count?: number; big?: boolean; children?: ReactNode }) {
  const s = useAppStore();
  const [cache] = useState(() => createThumbnailCache());
  useEffect(() => () => cache.clear(), [cache]);
  const thumb = useThumb(cache, page, s.sources.get(page.source.fileId));
  return (
    <span className={big ? 'save-thumb big' : 'save-thumb'} aria-hidden="true">
      {thumb?.status === 'ready' ? (
        <img src={thumb.url} alt="" draggable={false} style={{ transform: `rotate(${effectiveRotation(page)}deg)` }} />
      ) : (
        <span className="save-thumb-pending" />
      )}
      {count !== undefined && count > 1 && <span className="save-thumb-count">{count}</span>}
      {children}
    </span>
  );
}
