import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { LANGS, LANG_NAMES, useLanguage } from '../i18n';
import { useBackdropClose } from './backdrop';
import { openTour } from './DuckTour';
import { OfflineOcrRow } from './OfflineOcrRow';
import { Check, Chevron, RowIcon, SettingsGroup, type Glyph } from './SettingsRows';
import { revealChange } from './motion';
import { useAppStore } from './store';
import { strings } from './strings';
import { usePalette, useTheme, type PaletteChoice, type ThemeChoice } from './theme';

/** A row that opens something: picture, name, the current value in grey and ›. */
function NavRow({
  glyph,
  color,
  label,
  value,
  onClick,
}: {
  glyph: Glyph;
  color: string;
  label: string;
  value?: ReactNode;
  onClick(): void;
}) {
  return (
    <button type="button" className="ios-row" onClick={onClick}>
      <RowIcon glyph={glyph} color={color} />
      <span className="ios-label">{label}</span>
      {value !== undefined && <span className="ios-value">{value}</span>}
      <Chevron />
    </button>
  );
}

/** A row with an on/off switch (a real checkbox underneath). */
function SwitchRow({
  glyph,
  color,
  label,
  checked,
  onChange,
}: {
  glyph: Glyph;
  color: string;
  label: string;
  checked: boolean;
  onChange(v: boolean): void;
}) {
  return (
    <label className="ios-row">
      <RowIcon glyph={glyph} color={color} />
      <span className="ios-label">{label}</span>
      <input type="checkbox" className="ios-switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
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

/** Where a tap was (a keyboard press has no place: the middle of the button). */
const pointOf = (e: MouseEvent<HTMLElement>) => {
  if (e.clientX || e.clientY) return { x: e.clientX, y: e.clientY };
  const r = e.currentTarget.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

type Page = 'main' | 'theme' | 'palette' | 'language';

/** One of the choices (Motyw, Kolor, Język): a list with a ✓ by the chosen one, ‹ back to the rest. */
function ChoicePage({ page, onBack }: { page: Exclude<Page, 'main'>; onBack(): void }) {
  const [theme, setTheme] = useTheme();
  const [palette, setPalette] = usePalette();
  const [lang, setLang] = useLanguage();
  const title = page === 'theme' ? strings.themeRow : page === 'palette' ? strings.palette : strings.language;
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
 * out like the iPhone's Settings: Wygląd (motyw, kolor, język: each opens its list), Skanowanie (the
 * two switches for opening files), Rozpoznawanie tekstu (offline download) and Pomoc.
 */
export function SettingsBody({ onDone }: { onDone(): void }) {
  const { deskew, setDeskew, autoRotate, setAutoRotate, openDiagnostics } = useAppStore();
  const [theme] = useTheme();
  const [palette] = usePalette();
  const [lang] = useLanguage();
  const [page, setPage] = useState<Page>('main');
  if (page !== 'main') return <ChoicePage page={page} onBack={() => setPage('main')} />;

  const themeName = themeOptions().find(([v]) => v === theme)?.[1];
  const paletteName = paletteOptions().find(([v]) => v === palette)?.[1];
  return (
    <div className="ios-settings">
      <SettingsGroup title={strings.theme}>
        <NavRow glyph="theme" color="#ff9500" label={strings.themeRow} value={themeName} onClick={() => setPage('theme')} />
        <NavRow
          glyph="palette"
          color="#af52de"
          label={strings.palette}
          value={
            <>
              <span className={`ios-dot small swatch-${palette}`} aria-hidden="true" />
              {paletteName}
            </>
          }
          onClick={() => setPage('palette')}
        />
        <NavRow glyph="globe" color="#007aff" label={strings.language} value={LANG_NAMES[lang]} onClick={() => setPage('language')} />
      </SettingsGroup>
      <SettingsGroup title={strings.settingsScan} note={strings.deskewHint}>
        <SwitchRow glyph="straighten" color="#34c759" label={strings.deskew} checked={deskew} onChange={setDeskew} />
        <SwitchRow glyph="rotate" color="#30b0c7" label={strings.autoRotate} checked={autoRotate} onChange={setAutoRotate} />
      </SettingsGroup>
      <OfflineOcrRow />
      <SettingsGroup title={strings.settingsHelp}>
        <NavRow
          glyph="help"
          color="#ff9500"
          label={strings.tourAgain}
          onClick={() => {
            onDone();
            openTour();
          }}
        />
        <NavRow
          glyph="pulse"
          color="#8e8e93"
          label={strings.diagnostics}
          onClick={() => {
            onDone();
            openDiagnostics();
          }}
        />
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
        <SettingsBody onDone={onClose} />
      </div>
    </div>,
    document.body,
  );
}
