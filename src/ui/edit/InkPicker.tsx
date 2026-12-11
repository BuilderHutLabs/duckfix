import type { InkColor } from '../../model/document';
import { LINE_MAX, levelFrac, PEN_FRAC } from '../../edit/draw';
import { INK } from '../../edit/text';
import { strings } from '../strings';
import { FIXED_INKS } from './style';

/** "Więcej kolorów": the whole palette, by hue (greys, blues and greens, warm, then the rest). */
export const PALETTE: readonly InkColor[] = [
  'black',
  'graphite',
  'gray',
  'white',
  'navy',
  'blue',
  'sky',
  'teal',
  'darkGreen',
  'green',
  'lime',
  'yellow',
  'orange',
  'red',
  'maroon',
  'pink',
  'purple',
  'lavender',
  'brown',
  'gold',
];

export const INK_LABEL = (c: InkColor): string =>
  ({
    black: strings.inkBlack,
    blue: strings.inkBlue,
    red: strings.inkRed,
    green: strings.inkGreen,
    orange: strings.inkOrange,
    purple: strings.inkPurple,
    white: strings.inkWhite,
    graphite: strings.inkGraphite,
    gray: strings.inkGray,
    navy: strings.inkNavy,
    sky: strings.inkSky,
    teal: strings.inkTeal,
    darkGreen: strings.inkDarkGreen,
    lime: strings.inkLime,
    yellow: strings.inkYellow,
    maroon: strings.inkMaroon,
    pink: strings.inkPink,
    lavender: strings.inkLavender,
    brown: strings.inkBrown,
    gold: strings.inkGold,
  })[c];

/** The inks in the row: black, blue, red, the two used last (the chosen one among them), white. */
export function rowInks(value: InkColor, recent: InkColor[]): InkColor[] {
  const own = [...FIXED_INKS, 'white'].includes(value) || recent.includes(value) ? recent : [value, ...recent];
  return [...FIXED_INKS, ...own.slice(0, 2), 'white'];
}

function Dot({ c, on, onPick }: { c: InkColor; on: boolean; onPick(c: InkColor): void }) {
  return (
    <button
      type="button"
      className="ink-swatch"
      aria-pressed={on}
      aria-label={INK_LABEL(c)}
      style={{ background: INK[c] }}
      onClick={() => onPick(c)}
    />
  );
}

/** Seven dots and a rainbow "+" that opens the whole palette. */
export function InkRow({
  value,
  recent,
  onPick,
  paletteOpen,
  onPalette,
}: {
  value: InkColor;
  recent: InkColor[];
  onPick(c: InkColor): void;
  paletteOpen: boolean;
  onPalette(): void;
}) {
  return (
    <>
      {rowInks(value, recent).map((c) => (
        <Dot key={c} c={c} on={value === c} onPick={onPick} />
      ))}
      <button type="button" className="ink-more" aria-label={strings.moreColors} aria-expanded={paletteOpen} onClick={onPalette}>
        <span aria-hidden="true">+</span>
      </button>
    </>
  );
}

/** The inks not in the row (the row shows `shown`), five to a line. */
export function InkPalette({ value, shown, onPick }: { value: InkColor; shown: InkColor[]; onPick(c: InkColor): void }) {
  return (
    <div className="ink-palette">
      {PALETTE.filter((c) => !shown.includes(c)).map((c) => (
        <Dot key={c} c={c} on={value === c} onPick={onPick} />
      ))}
    </div>
  );
}

/** A short line as thick as the level (on the button and at the ends of the slider). */
export function LineSample({ level, color = 'currentColor', width = 28 }: { level: number; color?: string; width?: number }) {
  // drawn at the size it has on a phone-wide page (about 360 px), at least a hair
  const px = Math.max(1, (levelFrac(level) / PEN_FRAC) * 1.6);
  return (
    <svg width={width} height={16} viewBox={`0 0 ${width} 16`} aria-hidden="true">
      <line x1={3} y1={8} x2={width - 3} y2={8} stroke={color} strokeWidth={px} strokeLinecap="round" />
    </svg>
  );
}

/** "Grubość" in the panel: the line as it is now; a tap opens the slider. */
export function LineButton({ level, open, onClick }: { level: number; open: boolean; onClick(): void }) {
  return (
    <button type="button" className="line-button" aria-label={strings.lineWidth} aria-expanded={open} onClick={onClick}>
      <LineSample level={level} width={24} />
      <span aria-hidden="true">{level}</span>
    </button>
  );
}

/** The thickness slider, with a stroke drawn in the chosen ink to show it. */
export function LineSlider({
  level,
  ink,
  onPick,
  preview = true,
}: {
  level: number;
  ink: InkColor;
  onPick(l: number): void;
  preview?: boolean;
}) {
  const px = Math.max(1, (levelFrac(level) / PEN_FRAC) * 1.6);
  return (
    <div className="line-slider">
      {preview && (
        <div className="line-preview" aria-hidden="true">
          <svg viewBox="0 0 220 30" width="220" height="30">
            <path d="M6 18 C 44 2, 77 30, 110 15 S 176 4, 214 14" fill="none" stroke={INK[ink]} strokeWidth={px} strokeLinecap="round" />
          </svg>
        </div>
      )}
      <div className="line-range">
        <LineSample level={1} />
        <input
          type="range"
          min={1}
          max={LINE_MAX}
          step={1}
          value={level}
          aria-label={strings.lineWidth}
          aria-valuetext={strings.lineWidthValue(level, LINE_MAX)}
          onChange={(e) => onPick(Number(e.target.value))}
          style={{ ['--fill' as string]: `${((level - 1) / (LINE_MAX - 1)) * 100}%` }}
        />
        <LineSample level={LINE_MAX} />
      </div>
    </div>
  );
}
