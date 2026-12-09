import { useEffect, useMemo, useState } from 'react';
import type { PersonalKind } from '../edit/personal';
import { useBackdropClose } from './backdrop';
import { useAppStore, type FoundPersonal } from './store';
import { strings } from './strings';

const ORDER: PersonalKind[] = ['pesel', 'id', 'account', 'phone', 'email'];

/**
 * "Zamaż dane": personal data is looked for on every page (PESEL, ID number, account number, phone,
 * e-mail); what is found is listed by kind with its pages, all chosen, and "Zamaż" blacks it out
 * (for good, in the saved file). Nothing found: black out by hand in Edytuj → Zakryj.
 */
export function RedactSheet() {
  const s = useAppStore();
  const close = () => s.endTool();
  const backdrop = useBackdropClose(close);
  const [at, setAt] = useState({ done: 0, total: s.doc.pages.length });
  const [found, setFound] = useState<FoundPersonal[] | null>(null);
  const [off, setOff] = useState<Set<PersonalKind>>(new Set());

  useEffect(() => {
    const ctrl = new AbortController();
    s.findPersonalAll((done, total) => setAt({ done, total }), ctrl.signal).then(setFound, () => !ctrl.signal.aborted && setFound([]));
    return () => ctrl.abort();
    // looked for once, when the tool opens
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const number = useMemo(() => new Map(s.doc.pages.map((p, i) => [p.id, i + 1])), [s.doc.pages]);
  const kinds = ORDER.map((k) => ({ k, hits: (found ?? []).filter((h) => h.kind === k) })).filter((g) => g.hits.length);
  const chosen = (found ?? []).filter((h) => !off.has(h.kind));
  const toggle = (k: PersonalKind) =>
    setOff((o) => {
      const n = new Set(o);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const go = () => {
    s.coverPersonal(chosen);
    s.endTool();
    s.showNotice(strings.redactDone(chosen.length));
  };
  const manual = () => {
    s.endTool();
    s.openPreviewWith(s.doc.pages[0].id, 'cover');
  };

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet redact-sheet" role="dialog" aria-modal="true" aria-label={strings.redactTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.redactTitle}</h2>
        {found === null ? (
          <div className="redact-busy" role="status">
            <p>{strings.redactLooking(Math.min(at.done + 1, at.total), at.total)}</p>
            <div className="doc-text-bar" aria-hidden="true">
              <span style={{ width: `${at.total ? (100 * at.done) / at.total : 0}%` }} />
            </div>
          </div>
        ) : kinds.length === 0 ? (
          <p className="sheet-sub">{strings.redactNone}</p>
        ) : (
          <>
            <div className="redact-list">
              {kinds.map(({ k, hits }) => {
                const pages = [...new Set(hits.map((h) => number.get(h.pageId)))].join(', ');
                return (
                  <label key={k} className="redact-row">
                    <input type="checkbox" checked={!off.has(k)} onChange={() => toggle(k)} />
                    <span className="redact-text">
                      <strong>
                        {strings.redactKinds[k]} <span className="redact-count">{hits.length}</span>
                      </strong>
                      <span>{strings.redactPages(pages)}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="settings-hint">{strings.redactHint}</p>
          </>
        )}
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={found !== null && kinds.length === 0 ? manual : close}>
            {found !== null && kinds.length === 0 ? strings.redactManual : strings.cancel}
          </button>
          {found !== null && kinds.length > 0 && (
            <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={go}>
              {strings.redactGo(chosen.length)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
