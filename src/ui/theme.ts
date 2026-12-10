import { useState } from 'react';
import { storageKey } from '../config';

export type ThemeChoice = 'auto' | 'light' | 'dark';

export const THEME_KEY = storageKey('wduck-theme');
const BAR_COLOR = { light: '#f7f1e6', dark: '#15110c' } as const;

export function loadTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

function systemDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Sets `data-theme` on <html> (none = follow the system) and the browser bar colour; optionally remembers it. */
export function applyTheme(choice: ThemeChoice, save = false): void {
  const root = document.documentElement;
  if (choice === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  const dark = choice === 'dark' || (choice === 'auto' && systemDark());
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? BAR_COLOR.dark : BAR_COLOR.light);
  if (!save) return;
  try {
    if (choice === 'auto') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // private mode: the choice lasts for this visit only
  }
}

export function useTheme(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [theme, setTheme] = useState(loadTheme);
  return [
    theme,
    (c) => {
      applyTheme(c, true);
      setTheme(c);
    },
  ];
}

/** Applies the saved choice at start-up and keeps the bar colour in step with the system in auto mode. */
export function initTheme(): void {
  applySavedLook();
  if (typeof matchMedia !== 'function') return;
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(loadTheme()));
}

/** The look as saved (theme, colour, text size, thumbnails, motion): at start-up and after a backup is loaded. */
export function applySavedLook(): void {
  applyTheme(loadTheme());
  applyPalette(loadPalette());
  textSize.apply(textSize.load());
  gridSize.apply(gridSize.load());
  motionPref.apply(motionPref.load());
}

/* ---------- colour set ("Kolor"): accent, main buttons and the home glow ---------- */

export type PaletteChoice = 'warm' | 'blue' | 'mint' | 'lavender';

export const PALETTE_KEY = storageKey('duckfix-palette');
const PALETTES: PaletteChoice[] = ['warm', 'blue', 'mint', 'lavender'];

export function loadPalette(): PaletteChoice {
  try {
    const v = localStorage.getItem(PALETTE_KEY) as PaletteChoice | null;
    return v && PALETTES.includes(v) ? v : 'warm';
  } catch {
    return 'warm';
  }
}

/** Sets `data-palette` on <html> (none = Ciepły, the default); optionally remembers it. */
export function applyPalette(choice: PaletteChoice, save = false): void {
  const root = document.documentElement;
  if (choice === 'warm') root.removeAttribute('data-palette');
  else root.setAttribute('data-palette', choice);
  if (!save) return;
  try {
    if (choice === 'warm') localStorage.removeItem(PALETTE_KEY);
    else localStorage.setItem(PALETTE_KEY, choice);
  } catch {
    // private mode: the choice lasts for this visit only
  }
}

export function usePalette(): [PaletteChoice, (c: PaletteChoice) => void] {
  const [palette, setPalette] = useState(loadPalette);
  return [
    palette,
    (c) => {
      applyPalette(c, true);
      setPalette(c);
    },
  ];
}

/* ---------- Rozmiar tekstu, Miniatury stron, Ogranicz animacje: one attribute on <html> each ---------- */

/**
 * A choice kept on this phone and shown as `attr` on <html> (none for the default, so the page looks
 * exactly as before until something else is picked).
 */
function htmlChoice<T extends string>(name: string, attr: string, values: readonly T[], def: T) {
  const key = storageKey(name);
  const load = (): T => {
    try {
      const v = localStorage.getItem(key) as T | null;
      return v && values.includes(v) ? v : def;
    } catch {
      return def;
    }
  };
  const apply = (choice: T, save = false): void => {
    const root = document.documentElement;
    if (choice === def) root.removeAttribute(attr);
    else root.setAttribute(attr, choice);
    if (!save) return;
    try {
      if (choice === def) localStorage.removeItem(key);
      else localStorage.setItem(key, choice);
    } catch {
      // private mode: the choice lasts for this visit only
    }
  };
  const use = (): [T, (c: T) => void] => {
    const [v, setV] = useState(load);
    return [
      v,
      (c) => {
        apply(c, true);
        setV(c);
      },
    ];
  };
  return { key, load, apply, use };
}

export type TextSize = 'small' | 'normal' | 'large';
/** "Rozmiar tekstu": every font size in the app is multiplied (Mały 0.92, Duży 1.12). */
export const textSize = htmlChoice<TextSize>('duckfix-text-size', 'data-text', ['small', 'normal', 'large'], 'normal');

export type GridSize = '2' | '3' | '4';
/** "Miniatury stron": how many pages in a row on a phone (bigger or smaller thumbnails elsewhere). */
export const gridSize = htmlChoice<GridSize>('duckfix-grid', 'data-grid', ['2', '3', '4'], '3');

export type MotionChoice = 'auto' | 'reduced';
/** "Ogranicz animacje": nothing slides or springs, whatever the phone says (auto = as the phone asks). */
export const motionPref = htmlChoice<MotionChoice>('duckfix-motion', 'data-motion', ['auto', 'reduced'], 'auto');
