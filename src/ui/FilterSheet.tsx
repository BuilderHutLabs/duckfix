import { useBackdropClose } from './backdrop';
import { useEffect, useState } from 'react';
import type { ScanFilter } from '../scan/enhance';
import { applyCanvasFilter } from '../imaging/filter';
import { releaseCanvas, renderPage } from '../imaging/render';
import { effectiveRotation } from '../model/document';
import { useAppStore } from './store';
import { strings } from './strings';

const LOOKS: readonly ScanFilter[] = ['whiten', 'bw', 'color'];
/** Size of the small pictures of each look (longest side, px). */
const PREVIEW_SIDE = 160;

/** The first chosen page in each look, as small pictures (none until they are drawn). */
function useLookPreviews(pageId: string | undefined): Partial<Record<ScanFilter, string>> {
  const s = useAppStore();
  const page = s.doc.pages.find((p) => p.id === pageId);
  const [urls, setUrls] = useState<Partial<Record<ScanFilter, string>>>({});
  useEffect(() => {
    if (!page) return;
    let live = true;
    void (async () => {
      try {
        const source = s.getSource(page.source.fileId);
        if (!source) return;
        const base = await renderPage(source, page.source, PREVIEW_SIDE);
        const out: Partial<Record<ScanFilter, string>> = {};
        for (const f of LOOKS) {
          const c = document.createElement('canvas');
          c.width = base.width;
          c.height = base.height;
          c.getContext('2d')?.drawImage(base, 0, 0);
          applyCanvasFilter(c, f);
          out[f] = c.toDataURL('image/jpeg', 0.8);
          releaseCanvas(c);
        }
        releaseCanvas(base);
        if (live) setUrls(out);
      } catch {
        /* no pictures: the names and hints are enough */
      }
    })();
    return () => {
      live = false;
    };
    // drawn once per sheet, for the first chosen page
  }, [pageId]); // eslint-disable-line react-hooks/exhaustive-deps
  return urls;
}

/** "Filtr": Wybielony / Czarno-biały / Kolor for the chosen pages, with small pictures and the current look marked. */
export function FilterSheet({ ids }: { ids: string[] }) {
  const backdrop = useBackdropClose(() => s.closeFilterSheet());
  const s = useAppStore();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && s.closeFilterSheet();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s]);
  const chosen = s.doc.pages.filter((p) => ids.includes(p.id));
  const looksNow = new Set(chosen.map((p) => p.filter ?? 'color'));
  const current = looksNow.size === 1 ? [...looksNow][0] : null;
  const previews = useLookPreviews(chosen[0]?.id);
  const turn = chosen[0] ? effectiveRotation(chosen[0]) : 0;
  const options: [ScanFilter, string, string][] = [
    ['whiten', strings.filterWhiten, strings.filterWhitenHint],
    ['bw', strings.filterBw, strings.filterBwHint],
    ['color', strings.filterColor, strings.filterColorHint],
  ];
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={strings.pageLook}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.pageLook}</h2>
        <p className="sheet-sub">{strings.pageLookCount(ids.length)}</p>
        {options.map(([f, label, hint]) => (
          <button
            key={f}
            type="button"
            className={current === f ? 'sheet-choice look-choice on' : 'sheet-choice look-choice'}
            aria-label={label}
            aria-pressed={current === f}
            onClick={() => s.setFilter(ids, f)}
          >
            <span className="look-pic" aria-hidden="true">
              {previews[f] && <img src={previews[f]} alt="" style={{ transform: `rotate(${turn}deg)` }} />}
            </span>
            <span className="look-text">
              <span className="sheet-option-label">{label}</span>
              <span className="sheet-option-hint">{hint}</span>
            </span>
            <span className="look-check" aria-hidden="true">
              {current === f ? '✓' : ''}
            </span>
          </button>
        ))}
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={() => s.closeFilterSheet()}>
            {strings.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}
