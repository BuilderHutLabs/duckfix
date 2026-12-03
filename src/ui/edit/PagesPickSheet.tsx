import { useEffect, useState } from 'react';
import { useBackdropClose } from '../backdrop';
import { strings } from '../strings';

/**
 * "Na wybrane strony…": the page numbers to tick (the page the item is on is not offered), and a
 * button that puts the item on the ticked ones.
 */
export function PagesPickSheet({
  pageIds,
  current,
  onPick,
  onClose,
}: {
  pageIds: string[];
  /** The page the item is on. */
  current: string;
  onPick(ids: string[]): void;
  onClose(): void;
}) {
  const backdrop = useBackdropClose(onClose);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const others = pageIds.filter((id) => id !== current);
  const all = others.length > 0 && others.every((id) => chosen.has(id));
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet pages-pick" role="dialog" aria-modal="true" aria-label={strings.pagesPickTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.pagesPickTitle}</h2>
        <div className="pages-pick-grid">
          {pageIds.map((id, i) =>
            id === current ? (
              <span key={id} className="pages-pick-chip here" aria-hidden="true">
                {i + 1}
              </span>
            ) : (
              <button
                key={id}
                type="button"
                className="pages-pick-chip"
                aria-label={strings.page(i + 1)}
                aria-pressed={chosen.has(id)}
                onClick={() => toggle(id)}
              >
                {i + 1}
              </button>
            ),
          )}
        </div>
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={() => setChosen(all ? new Set() : new Set(others))}>
            {all ? strings.selectNone : strings.selectAll}
          </button>
          <button type="button" className="btn btn-primary" disabled={chosen.size === 0} onClick={() => onPick([...chosen])}>
            {strings.pagesPickGo(chosen.size)}
          </button>
        </div>
      </div>
    </div>
  );
}
