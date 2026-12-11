import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { LANGS, LANG_NAMES, useLanguage } from '../i18n';
import { useBackdropClose } from './backdrop';
import { openTour } from './DuckTour';
import { OfflineOcrRow } from './OfflineOcrRow';
import { SignatureHelp } from './SignatureHelp';
import { Check, Chevron, RowIcon, SettingsGroup, privacyHref, type Glyph } from './SettingsRows';
import { revealChange } from './motion';
import { useAppStore } from './store';
import { strings } from './strings';
import {
  gridSize,
  motionPref,
  textSize,
  usePalette,
  useTheme,
  type GridSize,
  type PaletteChoice,
  type TextSize,
  type ThemeChoice,
} from './theme';

/** A row that opens something: picture, name, the current value in grey and ›. */
function NavRow({ glyph, label, value, onClick }: { glyph: Glyph; label: string; value?: ReactNode; onClick(): void }) {
  return (
    <button type="button" className="ios-row" onClick={onClick}>
      <RowIcon glyph={glyph} />
      <span className="ios-label">{label}</span>
      {value !== undefined && <span className="ios-value">{value}</span>}
      <Chevron />
    </button>
  );
}

/** A row with an on/off switch (a real checkbox underneath), and a line saying what it does. */
function SwitchRow({
  glyph,
  label,
  hint,
  checked,
  onChange,
}: {
  glyph: Glyph;
  label: string;
  hint?: string;
  checked: boolean;
  onChange(v: boolean): void;
}) {
  return (
    <label className={hint ? 'ios-row ios-row-two' : 'ios-row'}>
      <RowIcon glyph={glyph} />
      <span className="ios-label">
        {label}
        {hint && <span className="ios-sub">{hint}</span>}
      </span>
      <input type="checkbox" className="ios-switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

// functions, not constants: the labels must follow a language change
const themeOptions = (): [ThemeChoice, string][] => [
  ['auto', strings.themeAuto],
  ['light', strings.themeLight],
  ['dark', strings.themeDark],
];
const paletteOptions = (): [PaletteChoice, string][] => [
  ['warm', strings.paletteWarm],
  ['blue', strings.paletteBlue],
  ['mint', strings.paletteMint],
  ['lavender', strings.paletteLavender],
];
const textSizeOptions = (): [TextSize, string][] => [
  ['small', strings.textSmall],
  ['normal', strings.textNormal],
  ['large', strings.textLarge],
];
const gridOptions = (): [GridSize, string, string][] => [
  ['2', strings.gridLarge, strings.gridPerRow(2)],
  ['3', strings.gridMedium, strings.gridPerRow(3)],
  ['4', strings.gridSmall, strings.gridPerRow(4)],
];

/** Where a tap was (a keyboard press has no place: the middle of the button). */
const pointOf = (e: MouseEvent<HTMLElement>) => {
  if (e.clientX || e.clientY) return { x: e.clientX, y: e.clientY };
  const r = e.currentTarget.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

type Page = 'main' | 'theme' | 'palette' | 'textSize' | 'grid' | 'language';

/** One of the choices (Motyw, Kolor, Język): a list with a ✓ by the chosen one, ‹ back to the rest. */
function ChoicePage({ page, onBack }: { page: Exclude<Page, 'main'>; onBack(): void }) {
  const [theme, setTheme] = useTheme();
  const [palette, setPalette] = usePalette();
  const [lang, setLang] = useLanguage();
  const [size, setSize] = textSize.use();
  const [grid, setGrid] = gridSize.use();
  const title = {
    theme: strings.themeRow,
    palette: strings.palette,
    textSize: strings.textSize,
    grid: strings.gridRow,
    language: strings.language,
  }[page];
  return (
    <div className="ios-settings ios-sub">
      <div className="ios-sub-head">
        <button type="button" className="ios-back" aria-label={strings.back} title={strings.back} onClick={onBack}>
          <svg width="11" height="18" viewBox="0 0 11 18" aria-hidden="true">
            <path d="M9 2L2 9l7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {strings.settings}
        </button>
        <h3>{title}</h3>
      </div>
      <SettingsGroup label={title}>
        {page === 'theme' &&
          themeOptions().map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="ios-row ios-choice"
              aria-pressed={theme === value}
              onClick={(e) => revealChange(() => flushSync(() => setTheme(value)), pointOf(e))}
            >
              <span className="ios-label">{label}</span>
              {theme === value && <Check />}
            </button>
          ))}
        {page === 'palette' &&
          paletteOptions().map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="ios-row ios-choice"
              aria-pressed={palette === value}
              onClick={(e) => revealChange(() => flushSync(() => setPalette(value)), pointOf(e))}
            >
              <span className={`ios-dot swatch-${value}`} aria-hidden="true" />
              <span className="ios-label">{label}</span>
              {palette === value && <Check />}
            </button>
          ))}
        {page === 'textSize' &&
          textSizeOptions().map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="ios-row ios-choice"
              aria-pressed={size === value}
              onClick={(e) => revealChange(() => flushSync(() => setSize(value)), pointOf(e))}
            >
              {/* each name in its own size: how the app will read */}
              <span className={`ios-label text-sample-${value}`}>{label}</span>
              {size === value && <Check />}
            </button>
          ))}
        {page === 'grid' &&
          gridOptions().map(([value, label, hint]) => (
            <button
              key={value}
              type="button"
              className="ios-row ios-choice ios-row-two"
              aria-pressed={grid === value}
              onClick={() => setGrid(value)}
            >
              <span className={`grid-sample cols-${value}`} aria-hidden="true">
                {Array.from({ length: Number(value) * 2 }, (_, i) => (
                  <i key={i} />
                ))}
              </span>
              <span className="ios-label">
                {label}
                <span className="ios-sub">{hint}</span>
              </span>
              {grid === value && <Check />}
            </button>
          ))}
        {page === 'language' &&
          LANGS.map((l) => (
            <button key={l} type="button" lang={l} className="ios-row ios-choice" aria-pressed={lang === l} onClick={() => setLang(l)}>
              <span className="ios-label">{LANG_NAMES[l]}</span>
              {lang === l && <Check />}
            </button>
          ))}
      </SettingsGroup>
    </div>
  );
}

/**
 * The app settings, the same from the start screen (⚙) and from the editor (⋯ → Ustawienia), laid
 * out like the iPhone's Settings: Wygląd (motyw, kolor, język: each opens its list), Po otwarciu pliku
 * (three switches, each with a line of what it does), Rozpoznawanie tekstu (offline download) and Pomoc.
 */
export function SettingsBody({ onDone }: { onDone(): void }) {
  const {
    deskew,
    setDeskew,
    autoRotate,
    setAutoRotate,
    detectBlank,
    setDetectBlank,
    openDiagnostics,
    saveBackup,
    loadBackup,
    busy,
    backupNote,
    saveBackupFile,
  } = useAppStore();
  const [theme] = useTheme();
  const [palette] = usePalette();
  const [lang] = useLanguage();
  const [size] = textSize.use();
  const [grid] = gridSize.use();
  const [motion, setMotion] = motionPref.use();
  const [page, setPage] = useState<Page>('main');
  /** "Podpisy w DuckFix" open over the settings. */
  const [signHelp, setSignHelp] = useState(false);
  if (page !== 'main') return <ChoicePage page={page} onBack={() => setPage('main')} />;

  const themeName = themeOptions().find(([v]) => v === theme)?.[1];
  const paletteName = paletteOptions().find(([v]) => v === palette)?.[1];
  return (
    <div className="ios-settings">
      <SettingsGroup title={strings.theme}>
        <NavRow glyph="theme" label={strings.themeRow} value={themeName} onClick={() => setPage('theme')} />
        <NavRow
          glyph="palette"
          label={strings.palette}
          value={
            <>
              <span className={`ios-dot small swatch-${palette}`} aria-hidden="true" />
              {paletteName}
            </>
          }
          onClick={() => setPage('palette')}
        />
        <NavRow
          glyph="textSize"
          label={strings.textSize}
          value={textSizeOptions().find(([v]) => v === size)?.[1]}
          onClick={() => setPage('textSize')}
        />
        <NavRow glyph="grid" label={strings.gridRow} value={gridOptions().find(([v]) => v === grid)?.[1]} onClick={() => setPage('grid')} />
        <SwitchRow
          glyph="motion"
          label={strings.reduceMotion}
          hint={strings.reduceMotionHint}
          checked={motion === 'reduced'}
          onChange={(on) => setMotion(on ? 'reduced' : 'auto')}
        />
        <NavRow glyph="globe" label={strings.language} value={LANG_NAMES[lang]} onClick={() => setPage('language')} />
      </SettingsGroup>
      {/* each says what it does; with all three off the pages are not looked at and a file opens at once */}
      <SettingsGroup title={strings.afterOpening} note={strings.deskewHint}>
        <SwitchRow glyph="rotate" label={strings.autoRotate} hint={strings.autoRotateHint} checked={autoRotate} onChange={setAutoRotate} />
        <SwitchRow glyph="straighten" label={strings.deskew} hint={strings.deskewOnHint} checked={deskew} onChange={setDeskew} />
        <SwitchRow
          glyph="blank"
          label={strings.detectBlank}
          hint={strings.detectBlankHint}
          checked={detectBlank}
          onChange={setDetectBlank}
        />
      </SettingsGroup>
      {/* everything kept on this phone in one file, to move to another phone or keep safe */}
      <SettingsGroup
        title={strings.backupTitle}
        note={
          <>
            {backupNote && (
              <div className={`backup-result ${backupNote.kind}`} role="status" aria-label={strings.backupTitle}>
                <strong>{backupNote.title}</strong>
                {backupNote.detail && <span>{backupNote.detail}</span>}
                {backupNote.kind === 'ready' && backupNote.file && (
                  <button type="button" className="btn btn-primary backup-share" onClick={() => void saveBackupFile(backupNote.file!)}>
                    {strings.backupSaveFile}
                  </button>
                )}
              </div>
            )}
            {strings.backupNote}
          </>
        }
      >
        <button type="button" className="ios-row" disabled={busy !== null} onClick={() => void saveBackup()}>
          <RowIcon glyph="save" />
          <span className="ios-label">{busy === 'backup' ? strings.backupBusy : strings.backupSave}</span>
        </button>
        <label className={busy !== null ? 'ios-row disabled' : 'ios-row'}>
          <RowIcon glyph="load" />
          <span className="ios-label">{strings.backupLoad}</span>
          <input
            type="file"
            className="visually-hidden"
            aria-label={strings.backupLoad}
            disabled={busy !== null}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void loadBackup(f);
            }}
          />
        </label>
      </SettingsGroup>
      <OfflineOcrRow />
      <SettingsGroup title={strings.settingsHelp}>
        <NavRow
          glyph="help"
          label={strings.tourAgain}
          onClick={() => {
            onDone();
            openTour();
          }}
        />
        <NavRow
          glyph="pulse"
          label={strings.diagnostics}
          onClick={() => {
            onDone();
            openDiagnostics();
          }}
        />
        <NavRow glyph="sign" label={strings.signatureHelpTitle} onClick={() => setSignHelp(true)} />
        {signHelp && <SignatureHelp onClose={() => setSignHelp(false)} />}
        <a className="ios-row" href={privacyHref(lang)} target="_blank" rel="noopener">
          <RowIcon glyph="shield" />
          <span className="ios-label">{strings.privacyPolicy}</span>
          <Chevron />
        </a>
      </SettingsGroup>
      <p className="ios-foot">
        {strings.appName} · {strings.settingsFooter}
      </p>
    </div>
  );
}

/**
 * "Ustawienia" as a sheet from below, with "Gotowe" at the top right. On <body>: a backdrop-filter of
 * a bar would otherwise pin the fixed sheet to the bar.
 */
export function SettingsSheet({ onClose }: { onClose(): void }) {
  const backdrop = useBackdropClose(onClose);
  // a backup loaded new settings: the rows read them anew
  const { settingsEpoch } = useAppStore();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet settings-sheet" role="dialog" aria-modal="true" aria-label={strings.settings}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="settings-sheet-head sheet-title">
          <h2>{strings.settings}</h2>
          <button type="button" className="settings-done" onClick={onClose}>
            {strings.settingsDone}
          </button>
        </div>
        <SettingsBody key={settingsEpoch} onDone={onClose} />
      </div>
    </div>,
    document.body,
  );
}
