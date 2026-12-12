import { useState, type ReactNode } from 'react';
import { stampWhat, type HighlightColor, type InkColor, type Mark, type Stamp } from '../../model/document';
import { HIGHLIGHT, lineLevel } from '../../edit/draw';
import { INK, TICK_FRAC, type MarkSize } from '../../edit/text';
import { NUM_FRAC } from '../../edit/shapes';
import { strings } from '../strings';
import { SizePicker, Swatches } from './EditTools';
import { HL_SET, INK_SET, InkPalette, InkRow, LineSample, LineSlider, type ColorSet } from './InkPicker';
import { Icon, type IconName } from './icons';

const COVER_PAINT = { black: '#000000', white: '#ffffff' } as const;
const COVER_LABEL = (c: 'black' | 'white') => (c === 'black' ? strings.coverBlack : strings.coverWhite);

/** The size step whose width is nearest `w`. */
function nearest(frac: Record<MarkSize, number>, w: number): MarkSize {
  const sizes = [1, 2, 3] as const;
  return sizes.reduce((best, s) => (Math.abs(frac[s] - w) < Math.abs(frac[best] - w) ? s : best), 2 as MarkSize);
}

/** Size step of a tick / cross from its width. */
function tickSize(w: number): MarkSize {
  const sizes = [1, 2, 3] as const;
  return sizes.reduce((best, s) => (Math.abs(TICK_FRAC[s] - w) < Math.abs(TICK_FRAC[best] - w) ? s : best), 2 as MarkSize);
}

/** One round button of the bubble. */
export function BubbleButton({
  icon,
  label,
  danger,
  pressed,
  onClick,
  children,
}: {
  icon?: IconName;
  label: string;
  danger?: boolean;
  pressed?: boolean;
  onClick(): void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={danger ? 'mark-bubble-btn danger' : 'mark-bubble-btn'}
      aria-label={label}
      title={label}
      aria-expanded={pressed}
      onClick={onClick}
    >
      {icon ? <Icon name={icon} size={19} /> : children}
    </button>
  );
}

/**
 * Small dark bar over the selected item: its colour and size (each opens a row of choices),
 * change text, duplicate, remove, and ⋯ for the rarer "Na wszystkie strony".
 */
export function MarkBubble({
  mark,
  onInk,
  row,
  onPaletteInk,
  hlRow,
  onPaletteHighlight,
  onLine,
  onHighlight,
  onCover,
  onSize,
  onNum,
  onFilled,
  onEditText,
  onDuplicate,
  onAllPages,
  onSomePages,
  onTextStyle,
  onRemove,
  onLayer,
  onLock,
}: {
  mark: Mark;
  onInk(c: InkColor): void;
  /** The six inks of the row. */
  row: InkColor[];
  /** A colour from "Więcej kolorów": it takes the place of the mark's colour in the row. */
  onPaletteInk(c: InkColor): void;
  /** The same for a highlighter stroke. */
  hlRow: HighlightColor[];
  onPaletteHighlight(c: HighlightColor): void;
  /** "Grubość" of a line, arrow or shape: 1–12. */
  onLine(level: number): void;
  onHighlight(c: HighlightColor): void;
  onCover(c: 'black' | 'white'): void;
  onSize(s: MarkSize): void;
  /** "Numerek": another number. */
  onNum?(n: number): void;
  /** "Wypełnienie" of a Prostokąt or Kółko, on or off. */
  onFilled?(filled: boolean): void;
  onEditText(): void;
  onDuplicate(): void;
  /** Missing when the document has one page. */
  onAllPages?(): void;
  /** "Na wybrane strony…" (missing with one page). */
  onSomePages?(): void;
  /** Bold / white background / handwriting of a text. */
  onTextStyle?(patch: { bold?: boolean; bg?: boolean; font?: 'hand' | undefined }): void;
  onRemove(): void;
  /** "Na wierzch" / "Pod spód". */
  onLayer(to: 'front' | 'back'): void;
  /** "Zablokuj" / "Odblokuj". */
  onLock(locked: boolean): void;
}) {
  const [open, setOpen] = useState<'color' | 'size' | 'line' | 'style' | 'more' | null>(null);
  if (mark.locked) return <LockedBubble onUnlock={() => onLock(false)} />;
  const toggle = (row: 'color' | 'size' | 'line' | 'style' | 'more') => setOpen(open === row ? null : row);
  const sized = mark.kind === 'text' || mark.kind === 'check' || mark.kind === 'cross' || mark.kind === 'num';
  const lined =
    mark.kind === 'pen' ||
    mark.kind === 'rect' ||
    mark.kind === 'ellipse' ||
    mark.kind === 'arrow' ||
    mark.kind === 'line' ||
    mark.kind === 'callout';
  const size =
    mark.kind === 'text' ? (mark.size as MarkSize) : mark.kind === 'num' ? nearest(NUM_FRAC, mark.w) : sized ? tickSize(mark.w) : undefined;
  const level = lined ? lineLevel(mark) : 0;
  const paint =
    mark.kind === 'cover' ? COVER_PAINT[mark.color] : mark.kind === 'highlight' ? HIGHLIGHT[mark.color] : INK[mark.color as InkColor];

  return (
    <div className="mark-bubble" role="group" aria-label={strings.selectedItem} onPointerDown={(e) => e.stopPropagation()}>
      {open && (
        <div className="mark-bubble-row mark-bubble-extra">
          {open === 'color' &&
            (mark.kind === 'cover' ? (
              <Swatches colors={['black', 'white'] as const} value={mark.color} paint={COVER_PAINT} label={COVER_LABEL} onPick={onCover} />
            ) : mark.kind === 'highlight' ? (
              <BubbleColors set={HL_SET} value={mark.color} row={hlRow} onPick={onHighlight} onPalettePick={onPaletteHighlight} />
            ) : (
              <BubbleColors set={INK_SET} value={mark.color as InkColor} row={row} onPick={onInk} onPalettePick={onPaletteInk} />
            ))}
          {open === 'size' && <SizePicker value={size} onPick={onSize} />}
          {open === 'line' && lined && <LineSlider level={level} ink={mark.color as InkColor} onPick={onLine} preview={false} />}
          {open === 'style' && mark.kind === 'text' && onTextStyle && (
            <div className="text-style" role="group" aria-label={strings.textStyle}>
              <StyleToggle icon="bold" label={strings.textBold} on={!!mark.bold} onClick={() => onTextStyle({ bold: !mark.bold })} />
              <StyleToggle icon="textBg" label={strings.textBg} on={!!mark.bg} onClick={() => onTextStyle({ bg: !mark.bg })} />
              <StyleToggle
                icon="hand"
                label={strings.textHand}
                on={mark.font === 'hand'}
                onClick={() => onTextStyle({ font: mark.font === 'hand' ? undefined : 'hand' })}
              />
            </div>
          )}
          {open === 'more' && (
            <MoreButtons onLayer={onLayer} onLock={() => onLock(true)} onAllPages={onAllPages} onSomePages={onSomePages} />
          )}
        </div>
      )}
      <div className="mark-bubble-row">
        <BubbleButton label={strings.changeColor} pressed={open === 'color'} onClick={() => toggle('color')}>
          <span className="mark-bubble-dot" style={{ background: paint }} aria-hidden="true" />
        </BubbleButton>
        {sized && (
          <BubbleButton label={strings.changeSize} pressed={open === 'size'} onClick={() => toggle('size')}>
            <span className="mark-bubble-size" aria-hidden="true">
              {size === 1 ? 'S' : size === 3 ? 'L' : 'M'}
            </span>
          </BubbleButton>
        )}
        {lined && (
          <BubbleButton label={strings.lineWidth} pressed={open === 'line'} onClick={() => toggle('line')}>
            <LineSample level={level} width={22} />
          </BubbleButton>
        )}
        <span className="mark-bubble-sep" aria-hidden="true" />
        {mark.kind === 'text' && onTextStyle && (
          <BubbleButton label={strings.textStyle} pressed={open === 'style'} onClick={() => toggle('style')}>
            <span className="mark-bubble-size" aria-hidden="true">
              Aa
            </span>
          </BubbleButton>
        )}
        {mark.kind === 'num' && onNum && (
          <span className="num-steps" role="group" aria-label={strings.toolNum}>
            <BubbleButton label={strings.numLess} onClick={() => onNum(Math.max(1, mark.n - 1))}>
              <span className="mark-bubble-size" aria-hidden="true">
                −
              </span>
            </BubbleButton>
            <span className="num-value">{mark.n}</span>
            <BubbleButton label={strings.numMore} onClick={() => onNum(Math.min(999, mark.n + 1))}>
              <span className="mark-bubble-size" aria-hidden="true">
                +
              </span>
            </BubbleButton>
          </span>
        )}
        {(mark.kind === 'rect' || mark.kind === 'ellipse') && onFilled && (
          <BubbleButton icon="fillShape" label={strings.shapeFilled} pressed={!!mark.filled} onClick={() => onFilled(!mark.filled)} />
        )}
        {(mark.kind === 'text' || mark.kind === 'callout') && <BubbleButton icon="edit" label={strings.changeText} onClick={onEditText} />}
        <BubbleButton icon="copy" label={strings.duplicate} onClick={onDuplicate} />
        <BubbleButton icon="trash" label={strings.removeMark} danger onClick={onRemove} />
        <span className="mark-bubble-sep" aria-hidden="true" />
        <BubbleButton icon="more" label={strings.moreOptions} pressed={open === 'more'} onClick={() => toggle('more')} />
      </div>
    </div>
  );
}

/** The bubble's row of colours with its "+", the rest of the palette opening under it. */
function BubbleColors<C extends string>({
  set,
  value,
  row,
  onPick,
  onPalettePick,
}: {
  set: ColorSet<C>;
  value: C;
  row: C[];
  onPick(c: C): void;
  onPalettePick(c: C): void;
}) {
  const [palette, setPalette] = useState(false);
  return (
    <div className="bubble-inks">
      <div className="bubble-ink-row">
        <InkRow set={set} value={value} row={row} onPick={onPick} paletteOpen={palette} onPalette={() => setPalette(!palette)} />
      </div>
      {palette && (
        <InkPalette
          set={set}
          value={value}
          shown={row}
          onPick={(c) => {
            onPalettePick(c);
            setPalette(false);
          }}
        />
      )}
    </div>
  );
}

/** A toggle of the text style row (pressed when on). */
function StyleToggle({ icon, label, on, onClick }: { icon: IconName; label: string; on: boolean; onClick(): void }) {
  return (
    <button type="button" className="text-style-btn" aria-label={label} title={label} aria-pressed={on} onClick={onClick}>
      <Icon name={icon} size={18} />
    </button>
  );
}

/** "Na wszystkie strony" and "Na wybrane strony…" under ⋯. */
function PagesButtons({ onAllPages, onSomePages }: { onAllPages(): void; onSomePages?(): void }) {
  return (
    <>
      <button type="button" className="mark-bubble-wide" aria-label={strings.onAllPages} onClick={onAllPages}>
        <Icon name="pages" size={18} />
        {onSomePages ? strings.pagesAllShort : strings.onAllPages}
      </button>
      {onSomePages && (
        <button type="button" className="mark-bubble-wide" aria-label={strings.onSomePages} onClick={onSomePages}>
          {strings.pagesSomeShort}
        </button>
      )}
    </>
  );
}

/** Under ⋯: "Na wierzch", "Pod spód", "Zablokuj", then "Na wszystkie strony" / "Na wybrane strony…". */
function MoreButtons({
  onLayer,
  onLock,
  onAllPages,
  onSomePages,
}: {
  onLayer(to: 'front' | 'back'): void;
  onLock(): void;
  onAllPages?(): void;
  onSomePages?(): void;
}) {
  return (
    <div className="mark-bubble-more">
      <div className="mark-bubble-layers">
        <button type="button" className="mark-bubble-wide" onClick={() => onLayer('front')}>
          <Icon name="front" size={18} />
          {strings.toFront}
        </button>
        <button type="button" className="mark-bubble-wide" onClick={() => onLayer('back')}>
          <Icon name="back" size={18} />
          {strings.toBack}
        </button>
        <button type="button" className="mark-bubble-wide mark-bubble-lock" onClick={onLock}>
          <Icon name="lock" size={18} />
          {strings.lockItem}
        </button>
      </div>
      {onAllPages && (
        <div className="mark-bubble-row">
          <PagesButtons onAllPages={onAllPages} onSomePages={onSomePages} />
        </div>
      )}
    </div>
  );
}

/** "Pisanie na kropkach": the text was put on the line; "Cofnij" puts it where the finger was. */
export function SnapNote({ label, onUndo }: { label: string; onUndo(): void }) {
  return (
    <div className="mark-bubble snap-note" role="status" aria-label={label} onPointerDown={(e) => e.stopPropagation()}>
      <div className="mark-bubble-row">
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        <span>{label}</span>
        <button type="button" className="mark-bubble-wide" onClick={onUndo}>
          {strings.undo}
        </button>
      </div>
    </div>
  );
}

/** A locked item: only "Odblokuj". */
export function LockedBubble({ onUnlock }: { onUnlock(): void }) {
  return (
    <div className="mark-bubble" role="group" aria-label={strings.selectedItem} onPointerDown={(e) => e.stopPropagation()}>
      <div className="mark-bubble-row">
        <span className="mark-bubble-note">{strings.lockedItem}</span>
        <button type="button" className="mark-bubble-wide" onClick={onUnlock}>
          <Icon name="unlock" size={18} />
          {strings.unlockItem}
        </button>
      </div>
    </div>
  );
}

/** "Przezroczystość" of a signature, stamp or picture: 20 – 100 %. */
export const MIN_OPACITY = 0.2;

/**
 * The same bar for a signature: date (ready-made stamps), see-through level, duplicate, remove,
 * and ⋯ (over / under, lock, other pages).
 */
export function StampBubble({
  stamp,
  onChangeDate,
  onCaseNo,
  onOpacity,
  onDuplicate,
  onAllPages,
  onSomePages,
  onRemove,
  onLayer,
  onLock,
}: {
  stamp: Stamp;
  /** A ready-made stamp with a date: "Zmień datę". */
  onChangeDate?(): void;
  /** "Wpłynęło": "Nr sprawy" (the case number written on it). */
  onCaseNo?(): void;
  /** While the slider moves (`done` false: shown only) and when the finger lifts (`done`: kept, one undo step). */
  onOpacity(value: number, done: boolean): void;
  onDuplicate(): void;
  onAllPages?(): void;
  onSomePages?(): void;
  onRemove(): void;
  onLayer(to: 'front' | 'back'): void;
  onLock(locked: boolean): void;
}) {
  const [open, setOpen] = useState<'opacity' | 'more' | null>(null);
  const [value, setValue] = useState(Math.round((stamp.opacity ?? 1) * 100));
  if (stamp.locked) return <LockedBubble onUnlock={() => onLock(false)} />;
  const keep = () => onOpacity(value / 100, true);
  return (
    <div className="mark-bubble" role="group" aria-label={strings.selectedItem} onPointerDown={(e) => e.stopPropagation()}>
      {open === 'opacity' && (
        <div className="mark-bubble-row mark-bubble-extra mark-bubble-opacity">
          <span className="mark-bubble-note">{strings.opacity}</span>
          <div className="straighten-row">
            <input
              type="range"
              min={MIN_OPACITY * 100}
              max={100}
              step={5}
              value={value}
              aria-label={strings.opacity}
              aria-valuetext={`${value}%`}
              onChange={(e) => {
                const v = Number(e.target.value);
                setValue(v);
                onOpacity(v / 100, false);
              }}
              onPointerUp={keep}
              onKeyUp={keep}
              onBlur={keep}
            />
            <span className="straighten-value">{value}%</span>
          </div>
        </div>
      )}
      {open === 'more' && (
        <div className="mark-bubble-row mark-bubble-extra">
          <MoreButtons onLayer={onLayer} onLock={() => onLock(true)} onAllPages={onAllPages} onSomePages={onSomePages} />
        </div>
      )}
      <div className="mark-bubble-row">
        {onChangeDate && (
          <>
            <BubbleButton icon="date" label={strings.stampChangeDate} onClick={onChangeDate} />
            {onCaseNo && <BubbleButton icon="caseNo" label={strings.stampCaseTitle} onClick={onCaseNo} />}
            <span className="mark-bubble-sep" aria-hidden="true" />
          </>
        )}
        <BubbleButton
          icon="opacity"
          label={strings.opacity}
          pressed={open === 'opacity'}
          onClick={() => setOpen(open === 'opacity' ? null : 'opacity')}
        />
        <BubbleButton icon="copy" label={strings.duplicate} onClick={onDuplicate} />
        <BubbleButton
          icon="trash"
          label={{ qr: strings.removeQr, stamp: strings.removeStamp, signature: strings.removeSignature }[stampWhat(stamp)]}
          danger
          onClick={onRemove}
        />
        <span className="mark-bubble-sep" aria-hidden="true" />
        <BubbleButton
          icon="more"
          label={strings.moreOptions}
          pressed={open === 'more'}
          onClick={() => setOpen(open === 'more' ? null : 'more')}
        />
      </div>
    </div>
  );
}
