import { useEffect, useMemo, useState } from 'react';
import type { PersonalKind } from '../edit/personal';
import type { Page } from '../model/document';
import { useBackdropClose } from './backdrop';
import { motionOk } from './motion';
import { RedactHelp } from './RedactHelp';
import { SaveThumb } from './SaveThumb';
import { useAppStore, type FoundPersonal } from './store';
import { strings } from './strings';

const ORDER: PersonalKind[] = ['pesel', 'maybePesel', 'id', 'nip', 'account', 'card', 'phone', 'email'];
/** The page being read, large; the pages with something found, small (CSS px). */
const SCAN_BOX = { w: 170, h: 240 };
const THUMB_BOX = { w: 96, h: 136 };
/** At most this many pages are shown in the result (the list names them all). */
const THUMBS = 3;
/**
 * A PDF with its own text is read in a blink: the look over its pages is still shown, this long a
 * page (shorter for many pages, never more than MAX_SWEEP_MS in all), so it is seen what was done.
 */
const PER_PAGE_MS = 650;
const MAX_SWEEP_MS = 2600;

/** The places found on one page, framed (yellow; black once covered). */
function Boxes({ hits, black }: { hits: FoundPersonal[]; black?: boolean }) {
  return (
    <>
      {hits.map((h, i) => (
        <span
          key={i}
          className={black ? 'redact-box black' : 'redact-box'}
          style={{ left: `${h.box.x * 100}%`, top: `${h.box.y * 100}%`, width: `${h.box.w * 100}%`, height: `${h.box.h * 100}%` }}
        />
      ))}
    </>
  );
}

/**
 * "Zamaż dane osobowe": personal data is looked for on every page (PESEL, ID number, account number,
 * phone, e-mail). While it looks, the page being read is shown with a light going down it, and what is
 * found lights up on it and joins the list at once. Then the pages with something found, framed where,
 * and the list by kind to choose from; "Zamaż" blacks it out (for good, in the saved file), shown on
 * the same pages, with "Cofnij" to take it back. Nothing found: black out by hand in Edytuj → Zakryj.
 * With less motion asked for: no light, no waiting, the count of pages as before.
 */
export function RedactSheet() {
  const s = useAppStore();
  const close = () => s.endTool();
  const backdrop = useBackdropClose(close);
  const [anim] = useState(motionOk);
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  const [at, setAt] = useState({ done: 0, total: s.doc.pages.length });
  const [live, setLive] = useState<FoundPersonal[]>([]);
  const [found, setFound] = useState<FoundPersonal[] | null>(null);
  const [off, setOff] = useState<Set<PersonalKind>>(new Set());
  /** Blacked out: what was covered (the result step shows it done, with Cofnij). */
  const [covered, setCovered] = useState<FoundPersonal[] | null>(null);
  /** "Co znajduje skaner?" open over the sheet. */
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    s.findPersonalAll((done, total, so) => {
      setAt({ done, total });
      setLive(so);
    }, ctrl.signal).then(setFound, () => !ctrl.signal.aborted && setFound([]));
    return () => ctrl.abort();
    // looked for once, when the tool opens
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (help) return; // Escape closes the note first
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const pages = s.doc.pages;
  const total = Math.max(1, at.total);
  const perPage = Math.min(PER_PAGE_MS, MAX_SWEEP_MS / total);
  const elapsed = now - started;
  const looking = found === null || (anim && elapsed < perPage * total);
  // the light moves on as time goes (a quick read is still shown page by page), never past what is read
  const view = Math.min(at.done, total - 1, anim ? Math.floor(elapsed / perPage) : at.done);
  useEffect(() => {
    if (!anim || !looking) return;
    const t = window.setInterval(() => setNow(Date.now()), 40);
    return () => window.clearInterval(t);
  }, [anim, looking]);

  const number = useMemo(() => new Map(pages.map((p, i) => [p.id, i + 1])), [pages]);
  const all = found ?? live;
  const viewPage: Page | undefined = pages[view];
  // the page on screen was read already: the light goes down it in its time, each place lights up as it passes
  const read = view < at.done;
  const beam = anim && read ? Math.min(1, (elapsed - view * perPage) / perPage) : null;
  const seen = all.filter((h) => {
    const i = (number.get(h.pageId) ?? 0) - 1;
    return i < view || (i === view && read && (beam === null || h.box.y <= beam));
  });
  const shown = looking ? seen : all;
  const kinds = ORDER.map((k) => ({ k, hits: shown.filter((h) => h.kind === k) })).filter((g) => g.hits.length);
  const newest = seen.length ? seen[seen.length - 1].kind : null;
  const chosen = (found ?? []).filter((h) => !off.has(h.kind));
  const withHits = [...new Set((covered ?? all).map((h) => h.pageId))]
    .map((id) => pages.find((p) => p.id === id))
    .filter((p): p is Page => !!p);
  const toggle = (k: PersonalKind) =>
    setOff((o) => {
      const n = new Set(o);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const go = () => {
    s.coverPersonal(chosen);
    setCovered(chosen);
  };
  const undo = () => {
    s.undo();
    setCovered(null);
  };
  const manual = () => {
    s.endTool();
    s.openPreviewWith(pages[0].id, 'cover');
  };

  const thumbs = (hitsOf: (p: Page) => FoundPersonal[], black?: boolean) => (
    <div className="redact-thumbs" aria-hidden="true">
      {withHits.slice(0, THUMBS).map((p) => (
        <span key={p.id} className="redact-thumb">
          <SaveThumb page={p} size={THUMB_BOX} over={<Boxes hits={hitsOf(p)} black={black} />} />
          <span className="redact-thumb-no">{number.get(p.id)}</span>
        </span>
      ))}
      {withHits.length > THUMBS && <span className="redact-more">+{withHits.length - THUMBS}</span>}
    </div>
  );

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet redact-sheet" role="dialog" aria-modal="true" aria-label={strings.redactTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{covered ? strings.redactDoneTitle : strings.redactTitle}</h2>
        {looking ? (
          <>
            {viewPage && (
              <div className="redact-scan" aria-hidden="true">
                <SaveThumb
                  key={viewPage.id}
                  page={viewPage}
                  size={SCAN_BOX}
                  over={
                    <>
                      <Boxes hits={seen.filter((h) => h.pageId === viewPage.id)} />
                      {anim && (
                        <span
                          className={beam === null ? 'redact-beam loop' : 'redact-beam'}
                          style={beam === null ? undefined : { top: `${beam * 100}%` }}
                        />
                      )}
                    </>
                  }
                />
              </div>
            )}
            <div className="redact-busy" role="status">
              <p>{strings.redactLooking(view + 1, total)}</p>
              <div className="doc-text-bar" aria-hidden="true">
                <span style={{ width: `${(100 * (view + (beam ?? 0))) / total}%` }} />
              </div>
            </div>
            {kinds.length > 0 && (
              <div className="redact-list">
                {kinds.map(({ k, hits }) => (
                  <div key={k} className={k === newest ? 'redact-row fresh' : 'redact-row'}>
                    <span className="redact-dot" aria-hidden="true" />
                    <span className="redact-text">
                      <strong>
                        {strings.redactKinds[k]} <span className="redact-count">{hits.length}</span>
                      </strong>
                      <span>{strings.redactPages([...new Set(hits.map((h) => number.get(h.pageId)))].join(', '))}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : covered ? (
          <>
            {thumbs((p) => covered.filter((h) => h.pageId === p.id), true)}
            <p className="redact-summary">
              <span aria-hidden="true">✓ </span>
              <span>{strings.redactDone(covered.length)}</span>
            </p>
            <p className="settings-hint redact-center">{strings.redactDoneHint}</p>
          </>
        ) : kinds.length === 0 ? (
          <p className="sheet-sub">{strings.redactNone}</p>
        ) : (
          <>
            {thumbs((p) => all.filter((h) => h.pageId === p.id && !off.has(h.kind)))}
            <p className="redact-summary">{strings.redactFound(all.length, withHits.length)}</p>
            <div className="redact-list">
              {kinds.map(({ k, hits }) => {
                const on = [...new Set(hits.map((h) => number.get(h.pageId)))].join(', ');
                return (
                  <label key={k} className="redact-row">
                    <input type="checkbox" checked={!off.has(k)} onChange={() => toggle(k)} />
                    <span className="redact-text">
                      <strong>
                        {strings.redactKinds[k]} <span className="redact-count">{hits.length}</span>
                      </strong>
                      <span>{strings.redactPages(on)}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="settings-hint">{strings.redactHint}</p>
          </>
        )}
        {!looking && (
          <button type="button" className="signature-valid-ask redact-help-ask" onClick={() => setHelp(true)}>
            {strings.redactHelpAsk}
          </button>
        )}
        {help && <RedactHelp onClose={() => setHelp(false)} />}
        <div className="sheet-actions">
          {covered ? (
            <>
              <button type="button" className="btn" onClick={undo}>
                {strings.undo}
              </button>
              <button type="button" className="btn btn-primary" onClick={close}>
                {strings.savedDone}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn" onClick={!looking && kinds.length === 0 ? manual : close}>
                {!looking && kinds.length === 0 ? strings.redactManual : strings.cancel}
              </button>
              {!looking && kinds.length > 0 && (
                <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={go}>
                  {strings.redactGo(chosen.length)}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
