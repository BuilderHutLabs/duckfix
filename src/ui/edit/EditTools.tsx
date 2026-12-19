import { useEffect, useRef, useState, type ReactNode } from 'react';
import { pullDownToClose } from './pullDown';
import { useBackLayer } from '../backStack';
import type { HighlightColor, InkColor } from '../../model/document';
import type { MarkSize } from '../../edit/text';
import { LINE_MAX } from '../../edit/draw';
import { strings } from '../strings';
import { Icon, type IconName } from './icons';
import { HL_SET, INK_SET, InkPalette, InkRow, LineButton, LineSlider } from './InkPicker';
import { PLACE_TOOLS, LINE_TOOLS, type CoverColor, type EditTool, type PlaceTool } from './MarkLayer';

export { HL_LABEL, INK_LABEL } from './InkPicker';
export const SIZE_LABEL = (s: MarkSize) => (s === 1 ? strings.sizeSmall : s === 2 ? strings.sizeMedium : strings.sizeLarge);
const COVER_PAINT = { black: '#000000', white: '#ffffff' } as const;
const COVER_LABEL = (c: CoverColor) => (c === 'black' ? strings.coverBlack : strings.coverWhite);

type Tool = Exclude<EditTool, null>;
const HINT: Record<Tool, () => string> = {
  write: () => strings.writeHint,
  fixText: () => strings.fixTextHint,
  tick: () => strings.tickHint,
  cross: () => strings.tickHint,
  date: () => strings.dateHint,
  wordStrike: () => strings.wordStrikeHint,
  wordCircle: () => strings.wordCircleHint,
  zline: () => strings.zlineHint,
  pen: () => strings.penHint,
  highlight: () => strings.highlightHint,
  textHighlight: () => strings.textMarkHint,
  textUnderline: () => strings.textMarkHint,
  textStrike: () => strings.textMarkHint,
  eraser: () => strings.eraserHint,
  arrow: () => strings.arrowHint,
  line: () => strings.lineHint,
  num: () => strings.numHint(1),
  callout: () => strings.calloutHint,
  rect: () => strings.shapeHint,
  ellipse: () => strings.shapeHint,
  cover: () => strings.coverHint,
  crop: () => strings.pageCropHint,
};

/** The buttons of the tool row; a group with several tools shows them as a choice above. */
export type ToolGroup = 'text' | 'marks' | 'draw' | 'highlight' | 'shapes' | 'hide';
const GROUPS: Array<{ id: ToolGroup; icon: IconName; label: () => string; tools: Tool[] }> = [
  { id: 'text', icon: 'text', label: () => strings.toolWrite, tools: ['write', 'fixText'] },
  { id: 'marks', icon: 'marks', label: () => strings.toolMarks, tools: ['tick', 'cross', 'wordStrike', 'wordCircle', 'zline', 'date'] },
  { id: 'draw', icon: 'draw', label: () => strings.groupDraw, tools: ['pen', 'eraser'] },
  {
    id: 'highlight',
    icon: 'highlight',
    label: () => strings.toolHighlight,
    tools: ['textHighlight', 'textUnderline', 'textStrike', 'highlight'],
  },
  { id: 'shapes', icon: 'shapes', label: () => strings.toolShapes, tools: ['arrow', 'line', 'rect', 'ellipse', 'num', 'callout'] },
  { id: 'hide', icon: 'hide', label: () => strings.groupHide, tools: ['cover', 'crop'] },
];
/** Where a swipe on the tool panel never starts: colours, sizes and kinds are tapped. */
// "Szybko wstaw" has its own pull: a finger on it never moves the tool row
const SWIPE_NO = '.ink-swatch, .size-steps, .edit-kinds, .quick-host, .more-host, input, textarea, [role="slider"]';
const SWIPE_SLOP = 10;
/** Groups under "Więcej" (tiles), so the row keeps five roomy buttons. */
const MORE: ToolGroup[] = ['highlight', 'shapes', 'hide'];
const SUB: Partial<Record<Tool, [IconName, () => string]>> = {
  write: ['text', () => strings.writeNew],
  fixText: ['fixText', () => strings.fixText],
  tick: ['tick', () => strings.toolTick],
  cross: ['cross', () => strings.toolCross],
  wordStrike: ['strike', () => strings.toolWordStrike],
  wordCircle: ['ellipse', () => strings.toolWordCircle],
  zline: ['zline', () => strings.toolZline],
  date: ['date', () => strings.toolDate],
  pen: ['pen', () => strings.toolPen],
  eraser: ['eraser', () => strings.toolEraser],
  arrow: ['arrow', () => strings.toolArrow],
  rect: ['rect', () => strings.toolRect],
  ellipse: ['ellipse', () => strings.toolEllipse],
  line: ['line', () => strings.toolLine],
  num: ['num', () => strings.toolNum],
  callout: ['callout', () => strings.toolCallout],
  cover: ['cover', () => strings.cover],
  highlight: ['highlight', () => strings.toolHlFree],
  textHighlight: ['hlText', () => strings.toolHlText],
  textUnderline: ['underline', () => strings.toolUnderline],
  textStrike: ['strike', () => strings.toolStrike],
  crop: ['crop', () => strings.pageCrop],
};
/** The group a tool belongs to. */
export const groupOf = (t: Tool): ToolGroup => GROUPS.find((g) => g.tools.includes(t))!.id;

/** Colour dots: ink, highlighter or cover colours. */
export function Swatches<C extends string>({
  colors,
  value,
  paint,
  label,
  onPick,
}: {
  colors: readonly C[];
  value: C | undefined;
  paint: Record<C, string>;
  label(c: C): string;
  onPick(c: C): void;
}) {
  return (
    <>
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          className="ink-swatch"
          aria-pressed={value === c}
          aria-label={label(c)}
          style={{ background: paint[c] }}
          onClick={() => onPick(c)}
        />
      ))}
    </>
  );
}

/** Size as three steps on a line (small, medium, large dot). */
export function SizePicker({ value, onPick }: { value: MarkSize | undefined; onPick(s: MarkSize): void }) {
  return (
    <div className="size-steps" role="group">
      {([1, 2, 3] as const).map((s) => (
        <button key={s} type="button" aria-pressed={value === s} aria-label={SIZE_LABEL(s)} onClick={() => onPick(s)}>
          <span style={{ width: 6 + s * 4, height: 6 + s * 4 }} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/**
 * Tool panel at the bottom of the preview in "Edytuj": one row of tools; above it the chosen tool's
 * kind (Ptaszek / Krzyżyk / Data…), a short hint, and its colour and size. It can fold away.
 */
export function EditTools({
  tool,
  onTool,
  group,
  onGroup,
  wide = false,
  folded: foldedNow,
  onFold,
  coverColor,
  onCoverColor,
  ink,
  onInk,
  row,
  onPaletteInk,
  hlRow,
  onPaletteHighlight,
  line,
  onLine,
  filled,
  onFilled,
  smooth,
  onSmooth,
  eraserSize,
  onEraserSize,
  nextNum,
  size,
  onSize,
  highlight,
  onHighlight,
  onSign,
  onStamp,
  onQr,
  onImage,
  onCropAll,
  onCropNone,
  onHidePersonal,
  fix,
  textStatus,
  quick,
}: {
  tool: EditTool;
  onTool(t: EditTool): void;
  group: ToolGroup;
  onGroup(g: ToolGroup): void;
  /** Room beside the page (a tablet on its side, a computer): the tools in a column, their settings in a side panel. */
  wide?: boolean;
  folded: boolean;
  onFold(folded: boolean): void;
  coverColor: CoverColor;
  onCoverColor(c: CoverColor): void;
  ink: InkColor;
  onInk(c: InkColor): void;
  /** The six inks of the row. */
  row: InkColor[];
  /** A colour from "Więcej kolorów": it takes the chosen one's place in the row. */
  onPaletteInk(c: InkColor): void;
  /** The five colours of the highlighter's row, and a palette colour taking the chosen one's place. */
  hlRow: HighlightColor[];
  onPaletteHighlight(c: HighlightColor): void;
  /** "Grubość" of new lines, 1–12. */
  line: number;
  onLine(level: number): void;
  /** "Obrys" / "Wypełnienie" of new Prostokąty and Kółka. */
  filled: boolean;
  onFilled(filled: boolean): void;
  /** "Wygładź" for Pióro. */
  smooth: boolean;
  onSmooth(smooth: boolean): void;
  /** The gumka's size (1 small, 2 medium, 3 large). */
  eraserSize: 1 | 2 | 3;
  onEraserSize(size: 1 | 2 | 3): void;
  /** The number the next Numerek gets (shown in the hint). */
  nextNum: number;
  size: MarkSize;
  onSize(s: MarkSize): void;
  highlight: HighlightColor;
  onHighlight(c: HighlightColor): void;
  onSign(): void;
  /** "Pieczątka": ready-made stamps. */
  onStamp(): void;
  /** "Kod QR": a link, a transfer or a business card as a code on the page. */
  onQr(): void;
  /** "Obrazek": a picture from the phone onto the page. */
  onImage(): void;
  onCropAll(): void;
  onCropNone(): void;
  /** "Ukryj dane osobowe": covers what it finds on the page; resolves to how many. */
  onHidePersonal?(): Promise<number>;
  /** "Popraw tekst": words found on the page (tap one), still looked for, none, or chosen by hand. */
  fix?: { status: 'busy' | 'ready' | 'none' | 'manual'; manual: boolean; onManual(manual: boolean): void };
  /** "Na tekście": the words of the page still looked for, found, or none there. */
  textStatus?: 'busy' | 'ready' | 'none';
  /** "Szybko wstaw": floats over the tool row while no tool is chosen. */
  quick?: ReactNode;
}) {
  // the side panels are always there: nothing to fold
  const folded = foldedNow && !wide;
  const [personal, setPersonal] = useState<'busy' | 'failed' | number | null>(null);
  /** The "Więcej" tiles are open. */
  const [moreOpen, setMoreOpen] = useState(false);
  // the phone's Back: first the tiles, then the chosen tool (then the preview, one layer below)
  useBackLayer(!!tool, () => onTool(null));
  useBackLayer(moreOpen, () => setMoreOpen(false));
  /** "Więcej kolorów" or "Grubość" floating over the panel. */
  const [card, setCard] = useState<'colors' | 'line' | null>(null);
  useBackLayer(!!card, () => setCard(null));
  const styleCard = useRef<HTMLDivElement>(null);
  // another tool, the panel folded or moved to the side: the card and the tiles go
  useEffect(() => setCard(null), [tool, folded, wide]);
  useEffect(() => setMoreOpen(false), [wide]);
  // a tap beside the card (on the page, on another button) puts it away; its own button toggles it
  useEffect(() => {
    if (!card) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t && (styleCard.current?.contains(t) || t.closest?.('.ink-more, .line-button'))) return;
      setCard(null);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [card]);
  const toggleCard = (c: 'colors' | 'line') => setCard((now) => (now === c ? null : c));
  const root = useRef<HTMLDivElement>(null);
  const moreCard = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  // a tap beside the floating "Więcej" card (on the page, elsewhere in the panel) puts it away
  useEffect(() => {
    if (!moreOpen) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (moreCard.current?.contains(t) || moreButton.current?.contains(t))) return;
      setMoreOpen(false);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [moreOpen]);
  /** Swipe down puts the top layer away (tiles → tool → the whole panel folds); swipe up unfolds. */
  const swipe = useRef({ down: () => {}, up: () => {} });
  swipe.current = {
    down: () => {
      if (moreOpen) setMoreOpen(false);
      else if (tool) onTool(null);
      else onFold(true);
    },
    up: () => onFold(false),
  };
  useEffect(() => {
    const el = root.current;
    if (!el || wide) return; // side panels are not pulled
    let start: { y: number; x: number; t: number } | null = null;
    let moving = false;
    let dy = 0;
    const settle = () => {
      el.style.transition = 'transform 0.18s ease';
      el.style.transform = '';
      window.setTimeout(() => (el.style.transition = ''), 200);
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      const target = e.target as Element | null;
      start = null;
      moving = false;
      // colours, sizes and kinds are tapped, never dragged
      if (!t || !target || target.closest(SWIPE_NO)) return;
      start = { y: t.clientY, x: t.clientX, t: Date.now() };
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!start || !t) return;
      dy = t.clientY - start.y;
      const dx = t.clientX - start.x;
      if (!moving) {
        if (Math.abs(dx) > SWIPE_SLOP && Math.abs(dx) >= Math.abs(dy)) return void (start = null);
        if (Math.abs(dy) <= SWIPE_SLOP) return;
        moving = true;
        el.style.transition = 'none';
      }
      e.preventDefault();
      if (dy > 0) el.style.transform = `translateY(${dy}px)`;
    };
    const onEnd = () => {
      const s = start;
      start = null;
      if (!s || !moving) return;
      moving = false;
      settle();
      const speed = Math.abs(dy) / Math.max(1, Date.now() - s.t);
      const far = Math.abs(dy) > Math.min(120, el.offsetHeight * 0.25) || speed > 0.6;
      if (!far) return;
      // the click that may follow the finger must not tap a tool
      const swallow = (ev: Event) => ev.stopPropagation();
      el.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 400);
      if (dy > 0) swipe.current.down();
      else swipe.current.up();
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [wide]);
  const hidePersonal = () => {
    if (!onHidePersonal || personal === 'busy') return;
    setPersonal('busy');
    onHidePersonal().then(setPersonal, () => setPersonal('failed'));
  };
  /** The tool last used in each group: tapping the group again brings it back. */
  const last = useRef<Partial<Record<ToolGroup, Tool>>>({});
  if (tool) last.current[groupOf(tool)] = tool;
  const active = tool ? GROUPS.find((g) => g.id === groupOf(tool))! : null;
  const placing = PLACE_TOOLS.includes(tool as PlaceTool);
  /** Zakreśl and Ręcznie: the highlighter's own colours. */
  const marking = tool === 'highlight' || tool === 'textHighlight';
  const lined = LINE_TOOLS.includes(tool as (typeof LINE_TOOLS)[number]);

  const pickGroup = (g: (typeof GROUPS)[number]) => {
    onFold(false);
    setMoreOpen(false);
    if (active?.id === g.id) return onTool(null); // tapping the chosen tool puts it away
    onGroup(g.id);
    onTool(last.current[g.id] ?? g.tools[0]);
  };

  /** Tools that open something of their own instead of staying on. */
  const EXTRA: Array<{ icon: IconName; label: () => string; run: () => void }> = [
    { icon: 'stamp', label: () => strings.stampTool, run: onStamp },
    { icon: 'qr', label: () => strings.qrTool, run: onQr },
    { icon: 'image', label: () => strings.toolImage, run: onImage },
  ];
  const groupButton = (g: (typeof GROUPS)[number]) => (
    <button
      key={g.id}
      type="button"
      className="edit-tool"
      aria-pressed={active?.id === g.id}
      aria-label={g.label()}
      data-group={g.id === group ? 'last' : undefined}
      onClick={() => pickGroup(g)}
    >
      <Icon name={g.icon} />
      <span aria-hidden="true">{g.label()}</span>
    </button>
  );
  /** A heading in the side panel, with the value now. */
  const heading = (title: string, value?: string) => (
    <p className="side-title">
      <b>{title}</b>
      {value && <span>{value}</span>}
    </p>
  );

  return (
    <div ref={root} className={folded ? 'edit-tools folded' : 'edit-tools'} role="toolbar" aria-label={strings.edit}>
      {quick && !tool && !moreOpen && <div className={wide ? 'edit-options edit-side' : 'quick-host'}>{quick}</div>}
      {!wide && (
        <button
          type="button"
          className="edit-grip"
          aria-expanded={!folded}
          aria-label={folded ? strings.toolsShow : strings.toolsHide}
          onClick={() => onFold(!folded)}
        >
          <span aria-hidden="true" />
        </button>
      )}
      {!folded && !wide && tool && card && (
        <div className="more-host">
          <div
            ref={styleCard}
            className="edit-more style-card"
            role="group"
            aria-label={card === 'colors' ? strings.moreColors : strings.lineWidth}
          >
            <p className="style-card-title">
              <b>{card === 'colors' ? strings.moreColors : strings.lineWidth}</b>
              <span>{card === 'colors' ? strings.moreColorsHint : strings.lineWidthValue(line, LINE_MAX)}</span>
            </p>
            {card === 'colors' ? (
              marking ? (
                <InkPalette
                  set={HL_SET}
                  value={highlight}
                  shown={hlRow}
                  onPick={(c) => {
                    onPaletteHighlight(c);
                    setCard(null);
                  }}
                />
              ) : (
                <InkPalette
                  set={INK_SET}
                  value={ink}
                  shown={row}
                  onPick={(c) => {
                    onPaletteInk(c);
                    setCard(null);
                  }}
                />
              )
            ) : (
              <>
                <LineSlider level={line} ink={ink} onPick={onLine} />
                <p className="line-ends" aria-hidden="true">
                  <span>{strings.lineThin}</span>
                  <span>{strings.lineThick}</span>
                </p>
              </>
            )}
          </div>
        </div>
      )}
      {!folded && !wide && moreOpen && (
        // floats over the page: the page and the panel under it keep their size and place
        <div className="more-host">
          <div
            ref={moreCard}
            className="edit-more"
            role="group"
            aria-label={strings.toolsMore}
            onPointerDown={(e) => pullDownToClose(moreCard.current, e, () => setMoreOpen(false))}
          >
            {GROUPS.filter((g) => MORE.includes(g.id)).map((g) => (
              <button
                key={g.id}
                type="button"
                className="edit-tile"
                aria-pressed={active?.id === g.id}
                aria-label={g.label()}
                onClick={() => pickGroup(g)}
              >
                <Icon name={g.icon} />
                <span aria-hidden="true">{g.label()}</span>
              </button>
            ))}
            {EXTRA.map((x) => (
              <button
                key={x.icon}
                type="button"
                className="edit-tile"
                aria-label={x.label()}
                onClick={() => {
                  setMoreOpen(false);
                  x.run();
                }}
              >
                <Icon name={x.icon} />
                <span aria-hidden="true">{x.label()}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {!folded && tool && active && (
        <div className="edit-options">
          {active.tools.length > 1 && (
            <div className="edit-kinds" role="group">
              {active.tools.map((t) => (
                <button key={t} type="button" aria-pressed={tool === t} aria-label={SUB[t]![1]()} onClick={() => onTool(t)}>
                  <Icon name={SUB[t]![0]} size={18} />
                  <span aria-hidden="true">{SUB[t]![1]()}</span>
                </button>
              ))}
            </div>
          )}
          {tool === 'fixText' && fix ? (
            <>
              <p className="edit-hint" role="status">
                {fix.status === 'busy'
                  ? strings.fixFinding
                  : fix.status === 'none'
                    ? strings.fixNone
                    : fix.status === 'manual'
                      ? strings.fixManualHint
                      : strings.fixTextHint}
              </p>
              <button type="button" className="edit-wide" onClick={() => fix.onManual(!fix.manual)}>
                <Icon name={fix.manual ? 'text' : 'rect'} size={18} />
                {fix.manual ? strings.fixAuto : strings.fixManual}
              </button>
            </>
          ) : textStatus && textStatus !== 'ready' ? (
            <p className="edit-hint" role="status">
              {textStatus === 'busy' ? strings.textMarkFinding : strings.textMarkNone}
            </p>
          ) : (
            <p className="edit-hint">{tool === 'num' ? strings.numHint(nextNum) : HINT[tool]()}</p>
          )}
          {tool === 'pen' && (
            <button type="button" className="edit-toggle" aria-pressed={smooth} onClick={() => onSmooth(!smooth)}>
              <Icon name="pen" size={16} />
              {strings.signatureSmooth}
            </button>
          )}
          {(tool === 'rect' || tool === 'ellipse') && (
            <div className="edit-kinds fill-kinds" role="group" aria-label={strings.shapeFill}>
              <button type="button" aria-pressed={!filled} onClick={() => onFilled(false)}>
                <Icon name="rect" size={16} />
                <span>{strings.shapeOutline}</span>
              </button>
              <button type="button" aria-pressed={filled} onClick={() => onFilled(true)}>
                <Icon name="fillShape" size={16} />
                <span>{strings.shapeFilled}</span>
              </button>
            </div>
          )}
          {tool === 'crop' ? (
            <div className="edit-buttons">
              <button type="button" className="btn" onClick={onCropAll}>
                {strings.pageCropAll}
              </button>
              <button type="button" className="btn" onClick={onCropNone}>
                {strings.pageCropNone}
              </button>
            </div>
          ) : tool === 'fixText' ? null : tool === 'eraser' ? (
            <div className="edit-style">
              <SizePicker value={eraserSize} onPick={onEraserSize} />
            </div>
          ) : wide && tool !== 'cover' ? (
            // room for everything at once: every colour, the size or the thickness, no cards to open
            <>
              {marking ? (
                <div>
                  {heading(strings.changeColor, HL_SET.label(highlight))}
                  <InkPalette
                    set={HL_SET}
                    value={highlight}
                    shown={[]}
                    onPick={(c) => (hlRow.includes(c) ? onHighlight(c) : onPaletteHighlight(c))}
                  />
                </div>
              ) : (
                <div>
                  {heading(strings.changeColor, INK_SET.label(ink))}
                  <InkPalette set={INK_SET} value={ink} shown={[]} onPick={(c) => (row.includes(c) ? onInk(c) : onPaletteInk(c))} />
                </div>
              )}
              {placing && (
                <div>
                  {heading(strings.changeSize, SIZE_LABEL(size))}
                  <SizePicker value={size} onPick={onSize} />
                </div>
              )}
              {lined && (
                <div>
                  {heading(strings.lineWidth, strings.lineWidthValue(line, LINE_MAX))}
                  <LineSlider level={line} ink={ink} onPick={onLine} />
                </div>
              )}
            </>
          ) : (
            <div className="edit-style">
              {tool === 'cover' ? (
                <Swatches
                  colors={['black', 'white'] as const}
                  value={coverColor}
                  paint={COVER_PAINT}
                  label={COVER_LABEL}
                  onPick={onCoverColor}
                />
              ) : tool === 'highlight' || tool === 'textHighlight' ? (
                <InkRow
                  set={HL_SET}
                  value={highlight}
                  row={hlRow}
                  onPick={onHighlight}
                  paletteOpen={card === 'colors'}
                  onPalette={() => toggleCard('colors')}
                />
              ) : (
                <InkRow
                  set={INK_SET}
                  value={ink}
                  row={row}
                  onPick={onInk}
                  paletteOpen={card === 'colors'}
                  onPalette={() => toggleCard('colors')}
                />
              )}
              {placing && (
                <>
                  <span className="edit-sep" aria-hidden="true" />
                  <SizePicker value={size} onPick={onSize} />
                </>
              )}
              {lined && (
                <>
                  <span className="edit-sep" aria-hidden="true" />
                  <LineButton level={line} ink={ink} open={card === 'line'} onClick={() => toggleCard('line')} />
                </>
              )}
            </div>
          )}
          {tool === 'cover' && onHidePersonal && (
            <>
              <button type="button" className="edit-wide" disabled={personal === 'busy'} onClick={hidePersonal}>
                <Icon name="shield" size={18} />
                {strings.hidePersonal}
              </button>
              {personal !== null && (
                <p className="edit-status" role="status">
                  {personal === 'busy'
                    ? strings.personalBusy
                    : personal === 'failed'
                      ? strings.personalFailed
                      : personal === 0
                        ? strings.personalNone
                        : strings.personalFound(personal)}
                </p>
              )}
            </>
          )}
        </div>
      )}
      <div className="edit-strip">
        {GROUPS.filter((g) => !MORE.includes(g.id)).map(groupButton)}
        <button type="button" className="edit-tool" aria-label={strings.sign} onClick={onSign}>
          <Icon name="sign" />
          <span aria-hidden="true">{strings.sign}</span>
        </button>
        {wide ? (
          <>
            {GROUPS.filter((g) => MORE.includes(g.id)).map(groupButton)}
            {EXTRA.map((x) => (
              <button key={x.icon} type="button" className="edit-tool" aria-label={x.label()} onClick={x.run}>
                <Icon name={x.icon} />
                <span aria-hidden="true">{x.label()}</span>
              </button>
            ))}
          </>
        ) : (
          <button
            type="button"
            ref={moreButton}
            className="edit-tool"
            aria-label={strings.toolsMore}
            aria-expanded={moreOpen}
            aria-pressed={moreOpen || (!!active && MORE.includes(active.id))}
            onClick={() => {
              onFold(false);
              setMoreOpen(!moreOpen);
            }}
          >
            <Icon name="grid" />
            <span aria-hidden="true">{strings.toolsMoreShort}</span>
          </button>
        )}
      </div>
    </div>
  );
}
