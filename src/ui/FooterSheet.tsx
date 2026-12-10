import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_FOOTER,
  FOOTER_INK,
  FOOTER_SLOTS,
  FOOTER_STYLES,
  codePrefix,
  footerMarks,
  footerPlace,
  footerStyle,
  itemText,
  type Footer,
  type FooterItem,
  type FooterSlot,
  type FooterStyle,
  type NumberFormat,
} from '../edit/footer';
import { TEXT_FONTS, todayText } from '../edit/text';
import { currentLanguage } from '../i18n';
import { releaseCanvas, renderPage } from '../imaging/render';
import { effectiveRotation } from '../model/document';
import { useBackdropClose } from './backdrop';
import { Marks } from './edit/MarksSvg';
import { footerWords, useAppStore } from './store';
import { strings } from './strings';

type Tab = 'style' | 'number' | 'texts' | 'pages';
const TABS: readonly Tab[] = ['style', 'number', 'texts', 'pages'];
const FORMATS: readonly NumberFormat[] = ['n', 'nt', 'nOfT', 'page', 'pageOfT', 'dash', 'short', 'code'];
/** Longest side of the page picture at the top. */
const PREVIEW_SIDE = 420;

const numberSlot = (f: Footer): FooterSlot | null => FOOTER_SLOTS.find((s) => f.items[s]?.kind === 'number') ?? null;

/** The part of a page picture kept by "Kadruj" (fractions of the page as seen). */
export function cropped(c: HTMLCanvasElement, crop: { x: number; y: number; w: number; h: number }): HTMLCanvasElement {
  const d = document.createElement('canvas');
  d.width = Math.max(1, Math.round(c.width * crop.w));
  d.height = Math.max(1, Math.round(c.height * crop.h));
  d.getContext('2d')?.drawImage(c, c.width * crop.x, c.height * crop.y, c.width * crop.w, c.height * crop.h, 0, 0, d.width, d.height);
  return d;
}

/** The page shown at the top (the 2nd, so the numbers read as numbers), drawn upright and cut as saved. */
function usePagePicture(index: number): { url: string; aspect: number } | null {
  const s = useAppStore();
  const page = s.doc.pages[index];
  const [pic, setPic] = useState<{ url: string; aspect: number } | null>(null);
  useEffect(() => {
    if (!page) return;
    let live = true;
    void (async () => {
      try {
        const source = s.getSource(page.source.fileId);
        if (!source) return;
        const raw = await renderPage(source, page.source, PREVIEW_SIDE);
        const turn = effectiveRotation(page) % 360;
        const sideways = turn === 90 || turn === 270;
        const c = document.createElement('canvas');
        c.width = sideways ? raw.height : raw.width;
        c.height = sideways ? raw.width : raw.height;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.translate(c.width / 2, c.height / 2);
          ctx.rotate((turn * Math.PI) / 180);
          ctx.drawImage(raw, -raw.width / 2, -raw.height / 2);
        }
        releaseCanvas(raw);
        // cut as it will be saved ("Kadruj"): the footer is placed on what stays, in its shape
        const shown = page.crop ? cropped(c, page.crop) : c;
        const url = shown.toDataURL('image/jpeg', 0.85);
        const aspect = shown.width / shown.height;
        releaseCanvas(c);
        if (shown !== c) releaseCanvas(shown);
        if (live) setPic({ url, aspect });
      } catch {
        /* no picture: a blank page stands in */
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.id, page?.rotation, page?.crop?.x, page?.crop?.y, page?.crop?.w, page?.crop?.h]);
  return pic;
}

/**
 * "Numeracja i stopka": the page at the top with its six places to tap, and below four tabs: ready
 * styles (with colour, font, size), the number, the texts and which pages. One sheet, no modes.
 */
export function FooterSheet({ onClose }: { onClose(): void }) {
  const s = useAppStore();
  const backdrop = useBackdropClose(onClose);
  const had = s.doc.footer;
  const [draft, setDraft] = useState<Footer>(() => had ?? DEFAULT_FOOTER);
  const [tab, setTab] = useState<Tab>('style');
  const [slot, setSlot] = useState<FooterSlot>(() => numberSlot(had ?? DEFAULT_FOOTER) ?? 'bc');
  const words = useMemo(footerWords, []);
  const name = s.defaultFileName(true);
  const ctx = useMemo(() => ({ date: todayText(currentLanguage()), name, words }), [name, words]);
  const ids = s.doc.pages.map((p) => p.id);
  // the page shown at the top: the 2nd numbered one (so the numbers read as numbers)
  const numberedIds = draft.pages ? ids.filter((id) => draft.pages!.includes(id)) : ids;
  /** The pages that will really show it: "Bez numeru na pierwszej stronie" leaves the first one out. */
  const getting = draft.pages ? numberedIds.length : Math.max(0, ids.length - (draft.skipFirst ? 1 : 0));
  const shownId = numberedIds[1] ?? numberedIds[0] ?? ids[0];
  const place = footerPlace(draft, ids, shownId);
  const shownIndex = place?.index ?? 0;
  const numbered = place?.total ?? numberedIds.length;
  const pic = usePagePicture(Math.max(0, ids.indexOf(shownId)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  /** A change by hand: the ready style it came from is no longer what it is. */
  const edit = (patch: Partial<Footer>, keepStyle = false) => setDraft((d) => ({ ...d, ...patch, style: keepStyle ? d.style : undefined }));
  const setItem = (at: FooterSlot, item: FooterItem | undefined) => {
    const items = { ...draft.items };
    if (item) items[at] = item;
    else delete items[at];
    edit({ items });
  };
  const pickStyle = (id: FooterStyle) => {
    const items = footerStyle(id, ctx);
    setDraft((d) => ({ ...d, items, style: id }));
    setSlot(numberSlot({ ...draft, items }) ?? 'bc');
  };
  const numAt = numberSlot(draft);
  const num = numAt ? (draft.items[numAt] as Extract<FooterItem, { kind: 'number' }>) : null;
  /** The number to another place; what was there goes where the number was. */
  const moveNumber = (to: FooterSlot) => {
    if (!numAt || to === numAt) return;
    const items = { ...draft.items };
    const there = items[to];
    items[to] = items[numAt];
    if (there) items[numAt] = there;
    else delete items[numAt];
    edit({ items });
    setSlot(to);
  };
  const putNumberHere = () => {
    const items = { ...draft.items };
    const item = numAt ? items[numAt]! : ({ kind: 'number', format: 'n' } as const);
    if (numAt) delete items[numAt];
    items[slot] = item;
    edit({ items });
  };
  const tapPlace = (at: FooterSlot) => {
    setSlot(at);
    setTab(draft.items[at]?.kind === 'number' ? 'number' : 'texts');
  };
  const empty = !FOOTER_SLOTS.some((at) => {
    const item = draft.items[at];
    return item && (item.kind === 'number' || item.text.trim());
  });
  const done = () => {
    s.setFooter(draft);
    onClose();
  };
  const remove = () => {
    s.setFooter(undefined);
    onClose();
  };

  const marks = place ? footerMarks(draft, place.index, place.total, words) : [];
  const aspect = pic?.aspect ?? Math.SQRT1_2;
  const pageH = Math.round(Math.min(200, Math.max(150, window.innerHeight * 0.22)));
  const pageW = Math.round(pageH * aspect);
  const here = draft.items[slot];

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet footer-sheet" role="dialog" aria-modal="true" aria-label={strings.footerTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="footer-head">
          <h2 className="sheet-title">{strings.footerTitle}</h2>
          <button type="button" className="footer-x" aria-label={strings.close} title={strings.close} onClick={onClose}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="footer-stage">
          <div className="footer-page" style={{ width: pageW, height: pageH }}>
            {pic ? <img src={pic.url} alt="" /> : null}
            <div className="footer-marks">
              <Marks marks={marks} pageW={pageW} pageH={pageH} />
            </div>
            {FOOTER_SLOTS.map((at) => {
              const item = draft.items[at];
              const filled = !!item && (item.kind === 'number' || !!item.text.trim());
              const label = filled
                ? `${strings.footerSlots[at]}: ${itemText(item!, shownIndex, numbered, draft.start, words)}`
                : strings.footerSlotEmpty(strings.footerSlots[at]);
              return (
                <button
                  key={at}
                  type="button"
                  className={`footer-zone ${at}${filled ? ' filled' : ''}${slot === at && tab !== 'style' && tab !== 'pages' ? ' on' : ''}`}
                  aria-label={label}
                  title={label}
                  onClick={() => tapPlace(at)}
                >
                  {filled ? null : '+'}
                </button>
              );
            })}
          </div>
        </div>
        <p className="footer-hint">{strings.footerTapHint}</p>
        <div className="footer-tabs" role="tablist" aria-label={strings.footerTitle}>
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {strings.footerTabs[t]}
            </button>
          ))}
        </div>
        <div className="footer-panel" role="tabpanel" aria-label={strings.footerTabs[tab]}>
          {tab === 'style' && (
            <>
              <Label>{strings.footerReady}</Label>
              <div className="footer-styles">
                {FOOTER_STYLES.map((id) => {
                  const items = footerStyle(id, ctx);
                  const at = (p: FooterSlot) => (items[p] ? itemText(items[p]!, shownIndex, numbered, draft.start, words) : '');
                  const [title, sub] = strings.footerStyleNames[id];
                  return (
                    <button key={id} type="button" className="footer-style" aria-pressed={draft.style === id} onClick={() => pickStyle(id)}>
                      <span className="footer-style-page" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                        <span className="footer-style-foot">
                          <span>{at('bl')}</span>
                          <b>{at('bc')}</b>
                          <span>{at('br')}</span>
                        </span>
                      </span>
                      <span className="footer-style-name">
                        {title}
                        <small>{sub}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
              <Label>{strings.footerLook}</Label>
              <div className="footer-look">
                <div className="footer-swatches" role="group" aria-label={strings.footerLook}>
                  {(['gray', 'black', 'blue'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="footer-swatch"
                      style={{ background: FOOTER_INK[c] }}
                      aria-label={strings.footerColors[c]}
                      title={strings.footerColors[c]}
                      aria-pressed={draft.color === c}
                      onClick={() => edit({ color: c }, true)}
                    />
                  ))}
                </div>
                <div className="segmented footer-fonts" role="group" aria-label={strings.footerLook}>
                  {(['sans', 'serif', 'mono'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      style={{ fontFamily: f === 'sans' ? undefined : TEXT_FONTS[f] }}
                      aria-label={strings.footerFonts[f]}
                      title={strings.footerFonts[f]}
                      aria-pressed={draft.font === f}
                      onClick={() => edit({ font: f }, true)}
                    >
                      Aa
                    </button>
                  ))}
                </div>
              </div>
              <Label>{strings.footerSize}</Label>
              <div className="segmented" role="group" aria-label={strings.footerSize}>
                {([1, 2, 3] as const).map((z) => (
                  <button key={z} type="button" aria-pressed={draft.size === z} onClick={() => edit({ size: z }, true)}>
                    {strings.footerSizes[z]}
                  </button>
                ))}
              </div>
            </>
          )}
          {tab === 'number' && (
            <>
              <Label>{strings.footerNumberLook}</Label>
              <div className="footer-chips" role="group" aria-label={strings.footerNumberLook}>
                {FORMATS.map((f) => {
                  const item = { kind: 'number', format: f, prefix: f === 'code' ? (num?.prefix ?? codePrefix(name)) : undefined } as const;
                  return (
                    <button
                      key={f}
                      type="button"
                      className="footer-chip"
                      aria-pressed={num?.format === f}
                      onClick={() => (numAt ? setItem(numAt, item) : setItem(slot, item))}
                    >
                      {itemText(item, shownIndex, numbered, draft.start, words)}
                    </button>
                  );
                })}
              </div>
              {num?.format === 'code' && numAt && (
                <>
                  <Label>{strings.footerPrefix}</Label>
                  <input
                    className="footer-input"
                    aria-label={strings.footerPrefix}
                    value={num.prefix ?? ''}
                    maxLength={12}
                    onChange={(e) => setItem(numAt, { ...num, prefix: e.target.value })}
                  />
                </>
              )}
              <Label>{strings.footerNumberWhere}</Label>
              <div className="footer-places" role="group" aria-label={strings.footerNumberWhere}>
                {(['t', 'b'] as const).map((row) => (
                  <div key={row} className="footer-places-row">
                    <span>{strings.footerRows[row]}</span>
                    {(['l', 'c', 'r'] as const).map((col) => {
                      const at = `${row}${col}` as FooterSlot;
                      return (
                        <button
                          key={at}
                          type="button"
                          aria-label={strings.footerSlots[at]}
                          aria-pressed={numAt === at}
                          onClick={() => (numAt ? moveNumber(at) : setItem(at, { kind: 'number', format: 'n' }))}
                        >
                          {strings.footerCols[col]}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          )}
          {tab === 'texts' && (
            <>
              <Label>{strings.footerSlots[slot]}</Label>
              {here?.kind === 'number' ? (
                <p className="footer-note">{strings.footerNumberIsHere}</p>
              ) : (
                <input
                  className="footer-input"
                  aria-label={strings.footerSlots[slot]}
                  placeholder={strings.footerTextPlaceholder}
                  value={here?.kind === 'text' ? here.text : ''}
                  maxLength={80}
                  onChange={(e) => setItem(slot, e.target.value ? { kind: 'text', text: e.target.value } : undefined)}
                />
              )}
              <Label>{strings.footerQuick}</Label>
              <div className="footer-chips">
                <button type="button" className="footer-chip" onClick={() => setItem(slot, { kind: 'text', text: ctx.date })}>
                  <ChipIcon d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />
                  {strings.footerDate}
                </button>
                <button type="button" className="footer-chip" onClick={() => setItem(slot, { kind: 'text', text: name })}>
                  <ChipIcon d="M6 3h8l4 4v14H6zM9 12h6M9 16h6" />
                  {strings.footerName}
                </button>
                {here?.kind !== 'number' && (
                  <button type="button" className="footer-chip" onClick={putNumberHere}>
                    <ChipIcon d="M9 4L7 20M17 4l-2 16M4 9h16M3 15h16" />
                    {strings.footerNumberHere}
                  </button>
                )}
                {here && (
                  <button type="button" className="footer-chip" onClick={() => setItem(slot, undefined)}>
                    <ChipIcon d="M6 6l12 12M18 6L6 18" />
                    {strings.footerClear}
                  </button>
                )}
              </div>
            </>
          )}
          {tab === 'pages' && (
            <div className="footer-card">
              <div className="footer-row">
                <span>{strings.footerStart}</span>
                <span className="footer-stepper">
                  <button
                    type="button"
                    aria-label={strings.footerLess}
                    disabled={draft.start <= 1}
                    onClick={() => edit({ start: Math.max(1, draft.start - 1) }, true)}
                  >
                    −
                  </button>
                  <b aria-live="polite">{draft.start}</b>
                  <button
                    type="button"
                    aria-label={strings.footerMore}
                    onClick={() => edit({ start: Math.min(9999, draft.start + 1) }, true)}
                  >
                    +
                  </button>
                </span>
              </div>
              <label className="switch-row footer-row">
                <input
                  type="checkbox"
                  checked={!!draft.pages}
                  onChange={(e) => edit(e.target.checked ? { pages: [...ids], skipFirst: false } : { pages: undefined }, true)}
                />
                <span>{strings.footerOnlySome}</span>
              </label>
              {draft.pages ? (
                <>
                  <div className="footer-pages" role="group" aria-label={strings.footerOnlySome}>
                    {ids.map((id, i) => {
                      const on = draft.pages!.includes(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          className="footer-page-chip"
                          aria-label={strings.page(i + 1)}
                          aria-pressed={on}
                          onClick={() =>
                            edit(
                              {
                                pages: on ? draft.pages!.filter((p) => p !== id) : ids.filter((p) => p === id || draft.pages!.includes(p)),
                              },
                              true,
                            )
                          }
                        >
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>
                  <p className="footer-note">{strings.footerOnlySomeHint}</p>
                </>
              ) : (
                <>
                  <label className="switch-row footer-row">
                    <input type="checkbox" checked={draft.skipFirst} onChange={(e) => edit({ skipFirst: e.target.checked }, true)} />
                    <span>{strings.footerSkipFirst}</span>
                  </label>
                  <p className="footer-note">{strings.footerSkipHint}</p>
                </>
              )}
            </div>
          )}
        </div>
        {/* nothing would get it (one page, and its number is skipped): said why, not just a grey button */}
        {getting === 0 && !draft.pages && draft.skipFirst && <p className="footer-note footer-none">{strings.footerNoneSkipped}</p>}
        <div className="sheet-actions footer-actions">
          {had && (
            <button type="button" className="btn" onClick={remove}>
              {strings.footerRemove}
            </button>
          )}
          <button type="button" className="btn btn-primary" disabled={empty || getting === 0} onClick={done}>
            {had ? strings.footerSave : strings.footerAdd(getting)}
          </button>
        </div>
      </div>
    </div>
  );
}

const Label = ({ children }: { children: ReactNode }) => <p className="footer-label">{children}</p>;

const ChipIcon = ({ d }: { d: string }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);
