import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useBackdropClose } from '../backdrop';
import { strings } from '../strings';
import { TEXT_FONTS } from '../../edit/text';
import type { FixLine, FixWord } from '../../edit/fixText';
import type { Box } from '../../model/document';

export type FixScope = 'word' | 'line';
export type FixFont = 'sans' | 'serif' | 'hand';

/** What a replacement looks like on the page: the cover and the new text, as boxes (fractions). */
export type FixPlan = (target: Box, text: string, font: FixFont) => { cover: Box; text: Box };

/**
 * "Popraw tekst": the old word (or its whole line) in the field, ready to change, a "Przed / Po" view
 * of that part of the page, and the typeface. Colour, size and background come from the original.
 */
export function FixTextSheet({
  word,
  line,
  colors,
  aspect,
  crop,
  plan,
  onDone,
  onClose,
}: {
  word: FixWord;
  line: FixLine;
  colors: { paper: string; ink: string };
  /** Page height / width on the screen. */
  aspect: number;
  /** A part of the page as a picture (null: no "Przed / Po"). */
  crop(box: Box): string | null;
  plan: FixPlan;
  onDone(fix: { scope: FixScope; text: string; font: FixFont }): void;
  onClose(): void;
}) {
  const backdrop = useBackdropClose(() => onClose());
  const [scope, setScope] = useState<FixScope>('word');
  const [text, setText] = useState(word.text);
  const [font, setFont] = useState<FixFont>('sans');
  const field = useRef<HTMLInputElement>(null);
  const target: Box = scope === 'word' ? word : line.box;

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // the part of the page shown: the line around the word, a little wider and taller
  const region = useMemo(() => {
    const padY = target.h * 0.9;
    const wide = Math.min(1, Math.max(target.w + 0.12, scope === 'word' ? 0.42 : 0));
    const cx = target.x + target.w / 2;
    const x = Math.max(0, Math.min(1 - wide, cx - wide / 2));
    return { x, y: Math.max(0, target.y - padY), w: wide, h: Math.min(1, target.h + 2 * padY) };
  }, [target, scope]);
  const url = useMemo(() => crop(region), [crop, region]);

  const pick = (s: FixScope) => {
    setScope(s);
    setText(s === 'word' ? word.text : line.text);
  };
  const done = () => {
    const t = text.trim();
    if (!t) return onClose();
    onDone({ scope, text: t, font });
  };

  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const at = (b: Box): CSSProperties => ({
    left: pct(b.x - region.x, region.w),
    top: pct(b.y - region.y, region.h),
    width: pct(b.w, region.w),
    height: pct(b.h, region.h),
  });
  const after = plan(target, text.trim() || ' ', font);
  // the letters in container width units: font height (page fraction) × aspect / shown width
  const em = after.text.h / 1.25;
  const view = { aspectRatio: `${region.w} / ${region.h * aspect}` };

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet write-sheet fix-sheet" role="dialog" aria-modal="true" aria-label={strings.fixText}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.fixText}</h2>
        {url && (
          <div className="fix-views">
            <span className="fix-label">{strings.fixBefore}</span>
            <div className="fix-view" style={view}>
              <img src={url} alt="" />
              <span className="fix-old" style={at(target)} />
            </div>
            <span className="fix-label">{strings.fixAfter}</span>
            <div className="fix-view" data-testid="fix-after" style={view}>
              <img src={url} alt="" />
              <span className="fix-cover" style={{ ...at(after.cover), background: colors.paper }} />
              <span
                className="fix-new"
                style={{
                  left: pct(after.text.x - region.x, region.w),
                  top: pct(after.text.y - region.y, region.h),
                  color: colors.ink,
                  fontFamily: TEXT_FONTS[font],
                  fontSize: `${((em * aspect) / region.w) * 100}cqw`,
                }}
              >
                {text}
              </span>
            </div>
          </div>
        )}
        <div className="segmented" role="group" aria-label={strings.fixText}>
          <button type="button" aria-pressed={scope === 'word'} onClick={() => pick('word')}>
            {strings.fixWord}
          </button>
          <button type="button" aria-pressed={scope === 'line'} disabled={line.words.length < 2} onClick={() => pick('line')}>
            {strings.fixLine}
          </button>
        </div>
        <input
          ref={field}
          className="write-box fix-field"
          aria-label={strings.fixText}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && done()}
        />
        <div className="fix-matched">
          <span className="fix-ink" style={{ background: colors.ink }} aria-hidden="true" />
          <span>{strings.fixMatched}</span>
        </div>
        <div className="segmented fix-fonts" role="group" aria-label={strings.fixFont}>
          {(['sans', 'serif', 'hand'] as const).map((f) => (
            <button
              key={f}
              type="button"
              style={{ fontFamily: TEXT_FONTS[f] }}
              aria-label={f === 'sans' ? strings.fontSans : f === 'serif' ? strings.fontSerif : strings.fontHand}
              aria-pressed={font === f}
              onClick={() => setFont(f)}
            >
              Aa
            </button>
          ))}
        </div>
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={onClose}>
            {strings.cancel}
          </button>
          <button type="button" className="btn btn-primary" onClick={done}>
            {strings.fixReplace}
          </button>
        </div>
      </div>
    </div>
  );
}
