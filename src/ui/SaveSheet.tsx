import { useBackdropClose } from './backdrop';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { pageRangeExample, parsePageRange } from '../model/pageRange';
import { SHEET_TOOLS, useAppStore } from './store';
import { CUSTOM_MB_DEFAULT, CUSTOM_MB_MAX, CUSTOM_MB_MIN } from '../export/options';
import { formatSize } from '../i18n';
import { strings } from './strings';
import { WatermarkPanel, loadWatermarkLook, saveWatermarkLook } from './WatermarkPanel';
import type { WatermarkOptions } from '../export/watermark';
import { storageKey } from '../config';
import { IconEye, IconEyeOff } from './icons';
import { SaveThumb } from './SaveThumb';

function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange(v: boolean): void }) {
  return (
    <label className="sheet-option">
      <span className="sheet-option-text">
        <span className="sheet-option-label">{label}</span>
        <span className="sheet-option-hint">{hint}</span>
      </span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)} />
    </label>
  );
}

const MORE_KEY = storageKey('duckfix-save-more');
function loadMore(): boolean {
  try {
    return localStorage.getItem(MORE_KEY) === '1';
  } catch {
    return false;
  }
}
function rememberMore(open: boolean): void {
  try {
    localStorage.setItem(MORE_KEY, open ? '1' : '0');
  } catch {
    /* private mode */
  }
}

/**
 * Bottom sheet opened by "Zapisz PDF": smaller file / searchable text, then save. A PDF tool
 * (Kompresuj, Zaszyfruj, Podziel, Konwertuj) shows only its part of it, with its own title and button.
 */
export function SaveSheet() {
  const backdrop = useBackdropClose(() => s.closeSaveSheet());
  const s = useAppStore();
  const tool = s.tool && SHEET_TOOLS.includes(s.tool) ? s.tool : null;
  /** "Więcej opcji" unfolded: remembered, and always when something inside is on (the searchable text). */
  const [more, setMore] = useState(() => loadMore() || (s.exportOptions.ocr && s.exportOptions.format === 'pdf'));
  const [opts, setOpts] = useState(() => {
    const o = { ...s.exportOptions, customMb: s.exportOptions.customMb ?? CUSTOM_MB_DEFAULT };
    // "Konwertuj": a PDF becomes pictures, pictures become a PDF; the other tools make a PDF
    if (tool === 'convert')
      return { ...o, format: [...s.sources.values()].every((f) => f.type === 'pdf') ? ('jpg' as const) : ('pdf' as const) };
    // "Kompresuj" never starts with no compressing
    if (tool === 'compress' && o.size === 'best') return { ...o, format: 'pdf' as const, size: 'mail' as const };
    // "Zapisz PDF" starts as a PDF every time: pictures (JPG) are chosen for that one save
    return { ...o, format: 'pdf' as const };
  });
  // "Podziel": the parts are "Nazwa 1.pdf", "Nazwa 2.pdf"…, so the name has no "(poprawiony)"
  const [name, setName] = useState(() => s.defaultFileName(tool === 'split'));
  const parts = tool === 'split' ? s.splitParts : null;
  /** "1–2", "3–5", "6" for the summary of the parts. */
  const partRanges = (parts ?? []).map((ids) => {
    const at = ids.map((id) => s.doc.pages.findIndex((p) => p.id === id) + 1);
    const lo = Math.min(...at);
    const hi = Math.max(...at);
    return lo === hi ? String(lo) : `${lo}–${hi}`;
  });
  const ids = s.saveSheetIds;
  const all = s.doc.pages;
  // "Strony" (whole document only; in select mode the chosen pages are saved):
  // all of them, a range "od – do", or typed numbers ("2-4, 7")
  const [pagesMode, setPagesMode] = useState<'all' | 'range' | 'type'>('all');
  const [range, setRange] = useState('');
  const [from, setFrom] = useState('1');
  const [to, setTo] = useState(() => String(all.length));
  const fromN = Number(from);
  const toN = Number(to);
  const spanOk = Number.isInteger(fromN) && Number.isInteger(toN) && fromN >= 1 && toN <= all.length && fromN <= toN;
  const picked: number[] | null = ids
    ? null
    : pagesMode === 'type'
      ? parsePageRange(range, all.length)
      : pagesMode === 'range'
        ? spanOk
          ? Array.from({ length: toN - fromN + 1 }, (_, i) => fromN - 1 + i)
          : null
        : [];
  const rangeBad = !ids && picked === null;
  /** "Więcej opcji" shown: also while the pages typed there block saving, so the reason stays in sight. */
  const moreShown = more || (rangeBad && pagesMode !== 'all');
  const some = !ids && pagesMode !== 'all' && !!picked?.length;
  const count = ids ? ids.length : some ? picked!.length : all.length;
  const [split, setSplit] = useState(false);
  const [locked, setLocked] = useState(tool === 'encrypt');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [marked, setMarked] = useState(false);
  const [wm, setWm] = useState<WatermarkOptions>(() => ({ text: '', ...loadWatermarkLook() }));
  const markText = wm.text;
  const pdf = opts.format === 'pdf';
  const blocked = rangeBad || (pdf && locked && !password) || (marked && !markText.trim());

  const go = (send: boolean) => {
    if (blocked) return;
    if (marked) saveWatermarkLook(wm);
    const chosen = ids ?? (some ? picked!.map((i) => all[i].id) : null);
    void s.export(opts, {
      name,
      ids: chosen,
      split: pdf && tool !== 'split' && split,
      parts: parts ?? undefined,
      password: pdf && locked ? password : undefined,
      watermark: marked ? wm : undefined,
      send,
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && s.closeSaveSheet();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s]);

  /** "Konwertuj" of a PDF (as "Zapisz jako JPG" in the ⋯ menu): only pictures make sense, no PDF / JPG choice. */
  const jpgOnly = tool === 'convert' && [...s.sources.values()].every((f) => f.type === 'pdf');
  const title = jpgOnly
    ? strings.toolToJpg
    : tool
      ? { compress: strings.compressTitle, encrypt: strings.encryptTitle, split: strings.splitTitle, convert: strings.convertTitle }[
          tool as 'compress'
        ]
      : strings.saveOptions;
  const goLabel =
    jpgOnly && !some
      ? strings.toJpgGo
      : tool && !some
        ? { compress: strings.compressGo, encrypt: strings.encryptGo, split: strings.splitGo, convert: strings.convertGo }[
            tool as 'compress'
          ]
        : null;
  /** The document's size now (its files as they came), for "Kompresuj". */
  const sizeNow = [...s.sources.values()].reduce((n, f) => n + f.blob.size, 0);

  const pagesBlock = (
    <>
      {pagesMode === 'range' && (
        <div className="pages-span">
          <label>
            <span>{strings.pagesFrom}</span>
            <input
              type="number"
              className="sheet-input"
              aria-label={strings.pagesFrom}
              aria-invalid={rangeBad}
              min={1}
              max={all.length}
              inputMode="numeric"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            <span>{strings.pagesTo}</span>
            <input
              type="number"
              className="sheet-input"
              aria-label={strings.pagesTo}
              aria-invalid={rangeBad}
              min={1}
              max={all.length}
              inputMode="numeric"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
      )}
      {pagesMode === 'range' && rangeBad && <span className="sheet-error">{strings.pagesRangeInvalid(all.length)}</span>}
      {pagesMode === 'type' && (
        <input
          type="text"
          className="sheet-input pages-typed"
          aria-label={strings.pagesField}
          aria-invalid={rangeBad}
          placeholder={strings.pagesTypePlaceholder(pageRangeExample(all.length))}
          value={range}
          onChange={(e) => setRange(e.target.value)}
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          autoFocus
        />
      )}
      {pagesMode === 'type' && rangeBad && (
        <span className="sheet-error">{strings.pagesInvalid(all.length, pageRangeExample(all.length))}</span>
      )}
    </>
  );

  const passwordField = (
    <span className="sheet-name sheet-password">
      <input
        type={showPassword ? 'text' : 'password'}
        aria-label={strings.passwordField}
        placeholder={strings.passwordField}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="new-password"
        enterKeyHint="done"
        autoFocus
      />
      <button
        type="button"
        className="sheet-eye"
        aria-label={showPassword ? strings.passwordHide : strings.passwordShow}
        aria-pressed={showPassword}
        onClick={() => setShowPassword(!showPassword)}
      >
        {showPassword ? <IconEyeOff size={20} /> : <IconEye size={20} />}
      </button>
    </span>
  );

  /** What is on inside the folded "Więcej opcji", said on it ("Strony 3–5 · Znak wodny"), so nothing is forgotten. */
  const onInside = [
    some ? `${strings.pagesField} ${pagesMode === 'range' ? `${fromN}–${toN}` : range.trim()}` : '',
    pdf && opts.ocr ? strings.searchableText : '',
    pdf && split && count > 1 ? strings.splitPages : '',
    marked ? strings.watermarkSwitch : '',
    pdf && locked ? strings.passwordSwitch : '',
  ].filter(Boolean);
  const firstPage = (ids ? all.find((p) => p.id === ids[0]) : some ? all[picked![0]] : all[0]) ?? all[0];

  // the buttons stay at the bottom; a shadow over them only while there is more to scroll to
  const sheetRef = useRef<HTMLDivElement>(null);
  const [under, setUnder] = useState(false);
  const measure = () => {
    const el = sheetRef.current;
    if (el) setUnder(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
  };
  useLayoutEffect(measure);

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div ref={sheetRef} className="sheet save-sheet" role="dialog" aria-modal="true" aria-label={title} onScroll={measure}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="save-head">
          {firstPage && <SaveThumb page={firstPage} count={count} />}
          <div className="save-head-text">
            <h2 className="sheet-title">{title}</h2>
            <p className="sheet-sub">{ids ? strings.pageLookCount(ids.length) : strings.pagesN(count)}</p>
          </div>
        </div>
        <label className="sheet-field">
          <span className="sheet-option-hint">{strings.fileName}</span>
          <span className="sheet-name">
            <input
              type="text"
              aria-label={strings.fileName}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
              enterKeyHint="done"
            />
            <span className="sheet-ext" aria-hidden="true">
              .{opts.format}
            </span>
          </span>
        </label>
        {tool === 'convert' && jpgOnly && (
          <div className="sheet-field">
            <span className="sheet-option-hint">{strings.convertJpgHint}</span>
          </div>
        )}
        {tool === 'convert' && !jpgOnly && (
          <div className="sheet-field">
            <div className="segmented sheet-format" role="group" aria-label={strings.convertTitle}>
              {(
                [
                  ['jpg', strings.convertToJpg],
                  ['pdf', strings.convertToPdf],
                ] as const
              ).map(([f, label]) => (
                <button key={f} type="button" aria-pressed={opts.format === f} onClick={() => setOpts((o) => ({ ...o, format: f }))}>
                  {label}
                </button>
              ))}
            </div>
            <span className="sheet-option-hint">{opts.format === 'jpg' ? strings.convertJpgHint : strings.convertPdfHint}</span>
          </div>
        )}
        {tool === 'encrypt' && (
          <div className="sheet-field">
            <span className="sheet-option-hint">{strings.passwordSwitchHint}</span>
            {passwordField}
          </div>
        )}
        {tool === 'split' && partRanges.length > 1 && (
          <p className="sheet-sub split-summary">{strings.splitSummary(partRanges.length, partRanges.join(', '))}</p>
        )}
        {!tool && (
          <div className="segmented sheet-format" role="group" aria-label={strings.format}>
            {(['pdf', 'jpg'] as const).map((f) => (
              <button key={f} type="button" aria-pressed={opts.format === f} onClick={() => setOpts((o) => ({ ...o, format: f }))}>
                {f.toUpperCase()}
              </button>
            ))}
          </div>
        )}
        {(!tool || tool === 'compress') && (
          <div className="sheet-field">
            <span className="sheet-option-hint">{tool === 'compress' ? strings.compressNow(formatSize(sizeNow)) : strings.fileSize}</span>
            <div className="size-options" role="group" aria-label={strings.fileSize}>
              {(
                [
                  ['best', strings.sizeBest, ''],
                  ['mail', strings.sizeMail, strings.sizeMailHint],
                  ['office', strings.sizeOffice, strings.sizeOfficeHint],
                  ['custom', strings.sizeCustom, opts.size === 'custom' ? `${opts.customMb} MB` : strings.sizeCustomPick],
                ] as const
              ).map(([v, label, hint]) => (
                <button key={v} type="button" aria-pressed={opts.size === v} onClick={() => setOpts((o) => ({ ...o, size: v }))}>
                  <strong>{label}</strong>
                  {hint && <span>{hint}</span>}
                </button>
              ))}
            </div>
            {opts.size === 'custom' && (
              <label className="pages-span size-custom">
                <span>{strings.sizeCustomField}</span>
                <input
                  type="number"
                  className="sheet-input"
                  aria-label={strings.sizeCustomField}
                  min={CUSTOM_MB_MIN}
                  max={CUSTOM_MB_MAX}
                  step={0.5}
                  inputMode="decimal"
                  value={opts.customMb}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0)
                      setOpts((o) => ({ ...o, customMb: Math.min(CUSTOM_MB_MAX, Math.max(CUSTOM_MB_MIN, v)) }));
                  }}
                />
              </label>
            )}
            {opts.size !== 'best' && <span className="sheet-option-hint size-hint">{strings.sizeHint}</span>}
          </div>
        )}
        {!tool && (
          <button
            type="button"
            className={!moreShown && onInside.length ? 'save-more has-on' : 'save-more'}
            aria-expanded={moreShown}
            onClick={() => {
              setMore(!more);
              rememberMore(!more);
            }}
          >
            <span className="save-more-text">
              <span>{strings.moreSaveOptions}</span>
              {!moreShown && onInside.length > 0 && <small className="save-more-on">{onInside.join(' · ')}</small>}
            </span>
            <span className="save-more-chev" aria-hidden="true">
              ▾
            </span>
          </button>
        )}
        {!tool && moreShown && (
          <div className="save-more-body">
            {!ids && all.length > 1 && (
              <div className="sheet-field">
                <span className="sheet-option-hint">{strings.pagesField}</span>
                <div className="segmented" role="group" aria-label={strings.pagesField}>
                  {(
                    [
                      ['all', strings.pagesAll],
                      ['range', strings.pagesRange],
                      ['type', strings.pagesType],
                    ] as const
                  ).map(([v, label]) => (
                    <button key={v} type="button" aria-pressed={pagesMode === v} onClick={() => setPagesMode(v)}>
                      {label}
                    </button>
                  ))}
                </div>
                {pagesBlock}
              </div>
            )}
            {pdf && (
              <Switch
                label={strings.searchableText}
                hint={strings.searchableTextHint}
                on={opts.ocr}
                onChange={(ocr) => setOpts((o) => ({ ...o, ocr }))}
              />
            )}
            {pdf && count > 1 && <Switch label={strings.splitPages} hint={strings.splitPagesHint} on={split} onChange={setSplit} />}
            {<Switch label={strings.watermarkSwitch} hint={strings.watermarkHint} on={marked} onChange={setMarked} />}
            {marked && <WatermarkPanel o={wm} onChange={setWm} />}
            {pdf && <Switch label={strings.passwordSwitch} hint={strings.passwordSwitchHint} on={locked} onChange={setLocked} />}
            {pdf && locked && passwordField}
          </div>
        )}
        <div className={under ? 'sheet-actions save-actions under' : 'sheet-actions save-actions'}>
          <button type="button" className="btn" onClick={() => s.closeSaveSheet()}>
            {strings.cancel}
          </button>
          {s.canShareFiles && (
            <button type="button" className="btn" disabled={blocked} onClick={() => go(true)}>
              {strings.sendConfirm}
            </button>
          )}
          <button type="button" className="btn btn-primary" disabled={blocked} onClick={() => go(false)}>
            {goLabel ?? (some ? strings.saveCount(count) : strings.saveConfirm)}
          </button>
        </div>
      </div>
    </div>
  );
}
