import { storageKey } from '../config';
import { currentLanguage } from '../i18n';
import {
  WM_DEFAULTS,
  WM_INK,
  WM_OPACITY,
  watermarkLine,
  watermarkSpots,
  type WatermarkColor,
  type WatermarkOptions,
  type WatermarkStrength,
  type WatermarkStyle,
} from '../export/watermark';
import { strings } from './strings';

const KEY = storageKey('duckfix-watermark');
/** The look chosen last time (not the text: that is for one document). */
export function loadWatermarkLook(): Omit<WatermarkOptions, 'text'> {
  try {
    return { ...WM_DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<WatermarkOptions>) };
  } catch {
    return { ...WM_DEFAULTS };
  }
}
export function saveWatermarkLook(o: WatermarkOptions) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ style: o.style, color: o.color, strength: o.strength, date: o.date }));
  } catch {
    // private mode
  }
}

const STYLES: WatermarkStyle[] = ['diagonal', 'tiled', 'single'];
const COLORS: WatermarkColor[] = ['gray', 'red', 'blue'];
const STRENGTHS: WatermarkStrength[] = [1, 2, 3];

/** A small page with the watermark as it will lie on it. */
function WatermarkPreview({ o }: { o: WatermarkOptions }) {
  const W = 120;
  const H = 170;
  const diag = Math.hypot(W, H);
  const { length, spots } = watermarkSpots(o.style);
  const line = watermarkLine(o.text || strings.watermarkPlaceholder, currentLanguage(), new Date(), o.date);
  // the text is fitted to its share of the diagonal (about 0.55 em per letter)
  const font = Math.min(40, (diag * length) / Math.max(4, line.length * 0.56));
  const angle = (-Math.atan2(H, W) * 180) / Math.PI;
  const side = Math.min(W, H);
  return (
    <svg className="wm-preview" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
      <rect width={W} height={H} rx="3" fill="#fff" />
      {[22, 30, 38, 46, 54, 70, 78, 86, 94, 102, 118, 126, 134].map((y, i) => (
        <rect key={y} x="14" y={y} width={i % 4 === 3 ? 52 : 92} height="2.2" rx="1" fill="#e5e5ea" />
      ))}
      <g transform={`translate(${W / 2} ${H / 2}) rotate(${angle})`} opacity={WM_OPACITY[o.strength] * 1.6}>
        {spots.map(([across, along], i) => (
          <text
            key={i}
            x={along * side}
            y={across * side}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={font}
            fontWeight="700"
            fontFamily="system-ui, sans-serif"
            fill={WM_INK[o.color]}
          >
            {line}
          </text>
        ))}
      </g>
    </svg>
  );
}

/**
 * "Znak wodny" when saving: the text (ready ones to tap), how it lies (ukośnie / kafelki / jeden duży),
 * its colour and strength, with or without today's date, and a small page showing it.
 */
export function WatermarkPanel({ o, onChange }: { o: WatermarkOptions; onChange(o: WatermarkOptions): void }) {
  const set = (patch: Partial<WatermarkOptions>) => onChange({ ...o, ...patch });
  const styleName: Record<WatermarkStyle, string> = {
    diagonal: strings.wmDiagonal,
    tiled: strings.wmTiled,
    single: strings.wmSingle,
  };
  const colorName: Record<WatermarkColor, string> = { gray: strings.wmGray, red: strings.wmRed, blue: strings.wmBlue };
  return (
    <div className="wm-panel">
      <div className="wm-top">
        <WatermarkPreview o={o} />
        <div className="wm-fields">
          <input
            type="text"
            className="sheet-input sheet-mark"
            aria-label={strings.watermarkField}
            placeholder={strings.watermarkPlaceholder}
            value={o.text}
            onChange={(e) => set({ text: e.target.value })}
            autoComplete="off"
            enterKeyHint="done"
          />
          <div className="wm-chips">
            {strings.wmReady.map((r) => (
              <button key={r} type="button" className={o.text === r ? 'on' : undefined} onClick={() => set({ text: r })}>
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="segmented wm-styles" role="group" aria-label={strings.wmStyle}>
        {STYLES.map((s) => (
          <button key={s} type="button" aria-pressed={o.style === s} onClick={() => set({ style: s })}>
            {styleName[s]}
          </button>
        ))}
      </div>
      <div className="wm-row">
        <div className="wm-colors" role="group" aria-label={strings.wmColor}>
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className="wm-color"
              aria-label={colorName[c]}
              aria-pressed={o.color === c}
              style={{ background: WM_INK[c] }}
              onClick={() => set({ color: c })}
            />
          ))}
        </div>
        <div className="segmented wm-strength" role="group" aria-label={strings.wmStrength}>
          {STRENGTHS.map((s) => (
            <button key={s} type="button" aria-pressed={o.strength === s} onClick={() => set({ strength: s })}>
              {strings.wmStrengths[s]}
            </button>
          ))}
        </div>
      </div>
      <label className="wm-date">
        <input type="checkbox" className="ios-switch" checked={o.date} onChange={(e) => set({ date: e.target.checked })} />
        <span>{strings.wmDate}</span>
      </label>
    </div>
  );
}
