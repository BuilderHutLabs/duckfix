import { useEffect, useSyncExternalStore } from 'react';
import type { Page } from '../model/document';
import type { SourceFile } from '../import/importFiles';
import type { ThumbnailCache, ThumbState } from './thumbnails';

/** The miniature of a page from the cache (asked for once it is shown); undefined until asked. */
export function useThumb(cache: ThumbnailCache, page: Page, source: SourceFile | undefined): ThumbState | undefined {
  const thumb = useSyncExternalStore(
    (cb) => cache.subscribe(page.id, cb),
    () => cache.get(page.id),
  );
  useEffect(() => {
    if (source) cache.request(page.id, source, page.source, page.filter ?? 'color');
  }, [cache, page.id, page.source, page.filter, source]);
  return thumb;
}
