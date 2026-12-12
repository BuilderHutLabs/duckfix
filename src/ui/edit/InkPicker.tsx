import type { HighlightColor, InkColor } from '../../model/document';
import { HIGHLIGHT, LINE_MAX, levelFrac, PEN_FRAC } from '../../edit/draw';
import { INK } from '../../edit/text';
import { strings } from '../strings';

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

/** "Zakreślacz": its light colours, by hue. */
export const HL_PALETTE: readonly HighlightColor[] = [
  'yellow',
  'lemon',
  'lime',
  'mint',
  'green',
  'turquoise',
  'sky',
  'blue',
  'lavender',
  'violet',
  'pink',
  'raspberry',
  'peach',
  'orange',
  'gray',
];

export const HL_LABEL = (c: HighlightColor): string =>
  ({
    yellow: strings.hlYellow,
    green: strings.hlGreen,
    pink: strings.hlPink,
    blue: strings.hlBlue,
    orange: strings.hlOrange,
    lemon: strings.hlLemon,
    lime: strings.hlLime,
    mint: strings.hlMint,
    turquoise: strings.hlTurquoise,
    sky: strings.hlSky,
    lavender: strings.hlLavender,
    violet: strings.hlViolet,
    raspberry: strings.hlRaspberry,
    peach: strings.hlPeach,
    gray: strings.hlGray,
  })[c];

/** A set of colours the row and "Więcej kolorów" pick from: inks or highlighter colours. */
export interface ColorSet<C extends string> {
  palette: readonly C[];
  paint(c: C): string;
  label(c: C): string;
}
export const INK_SET: ColorSet<InkColor> = { palette: PALETTE, paint: (c) => INK[c], label: INK_LABEL };
export const HL_SET: ColorSet<HighlightColor> = { palette: HL_PALETTE, paint: (c) => HIGHLIGHT[c], label: HL_LABEL };

function Dot<C extends string>({ set, c, on, onPick }: { set: ColorSet<C>; c: C; on: boolean; onPick(c: C): void }) {
  return (
    <button
      type="button"
      className="ink-swatch"
      aria-pressed={on}
      aria-label={set.label(c)}
      style={{ background: set.paint(c) }}
      onClick={() => onPick(c)}
    />
  );
}

/** The colours of the row and a rainbow "+" that opens the rest. */
export function InkRow<C extends string>({
  set,
  value,
  row,
  onPick,
  paletteOpen,
  onPalette,
}: {
  set: ColorSet<C>;
  value: C;
  row: C[];
  onPick(c: C): void;
  paletteOpen: boolean;
  onPalette(): void;
}) {
  return (
    <>
      {row.map((c) => (
        <Dot key={c} set={set} c={c} on={value === c} onPick={onPick} />
      ))}
      <button type="button" className="ink-more" aria-label={strings.moreColors} aria-expanded={paletteOpen} onClick={onPalette}>
        <span aria-hidden="true">+</span>
      </button>
    </>
  );
}

/** The colours not in the row (the row shows `shown`), five to a line. */
export function InkPalette<C extends string>({
  set,
  value,
  shown,
  onPick,
}: {
  set: ColorSet<C>;
  value: C;
  shown: C[];
  onPick(c: C): void;
}) {
  return (
    <div className="ink-palette">
      {set.palette
        .filter((c) => !shown.includes(c))
        .map((c) => (
          <Dot key={c} set={set} c={c} on={value === c} onPick={onPick} />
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

/** "Grubość" in the panel: the line as it is now, in the chosen ink; a tap opens the slider. */
export function LineButton({ level, ink, open, onClick }: { level: number; ink: InkColor; open: boolean; onClick(): void }) {
  // white ink on the light button: a soft grey line, so it still shows
  return (
    <button type="button" className="line-button" aria-label={strings.lineWidth} aria-expanded={open} onClick={onClick}>
      <LineSample level={level} width={24} color={ink === 'white' ? '#c9bca8' : INK[ink]} />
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
