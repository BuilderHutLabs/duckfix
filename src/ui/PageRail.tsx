import { useEffect, useRef } from 'react';
import { footerPlace } from '../edit/footer';
import type { Doc } from '../model/document';
import type { SourceFile } from '../import/importFiles';
import { PageFace } from './PageThumb';
import type { ThumbnailCache } from './thumbnails';
import { strings } from './strings';

/**
 * Beside the preview in a wide window: the pages in a column. The shown one is marked and kept in
 * sight; a click goes straight to any other.
 */
export function PageRail({
  doc,
  pageIds,
  shown,
  cache,
  sourceOf,
  onGo,
}: {
  doc: Doc;
  /** The pages of the preview, in order (only the ones to check, while these are shown). */
  pageIds: string[];
  shown: string;
  cache: ThumbnailCache;
  sourceOf(fileId: string): SourceFile | undefined;
  onGo(id: string): void;
}) {
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest' });
  }, [shown]);
  const all = doc.pages.map((p) => p.id);
  return (
    <nav ref={list} className="page-rail" aria-label={strings.sidePages}>
      {pageIds.map((id) => {
        const index = all.indexOf(id);
        const page = doc.pages[index];
        if (!page) return null;
        const place = doc.footer ? footerPlace(doc.footer, all, id) : null;
        return (
          <button
            key={id}
            type="button"
            className="thumb rail-page"
            aria-label={strings.page(index + 1)}
            aria-current={id === shown ? 'page' : undefined}
            onClick={() => id !== shown && onGo(id)}
          >
            <PageFace
              page={page}
              source={sourceOf(page.source.fileId)}
              cache={cache}
              footer={doc.footer}
              footerIndex={place?.index ?? -1}
              footerTotal={place?.total ?? 1}
            />
            <span className="thumb-number" aria-hidden="true">
              {index + 1}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
