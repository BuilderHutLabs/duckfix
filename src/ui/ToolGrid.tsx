import type { CSSProperties, ReactNode } from 'react';
import type { Tool } from './store';
import { strings } from './strings';
import { IconCompress, IconConvert, IconFix, IconLock, IconMerge, IconOrder, IconSplit, IconTrash, IconUnlock } from './icons';

/** Each tool's picture and colour (the same on the start screen and under ⋯ in the editor). */
const LOOK: Record<Tool, { icon: ReactNode; tint: number }> = {
  fix: { icon: <IconFix size={19} />, tint: 0 },
  compress: { icon: <IconCompress size={19} />, tint: 1 },
  encrypt: { icon: <IconLock size={19} />, tint: 2 },
  merge: { icon: <IconMerge size={19} />, tint: 3 },
  split: { icon: <IconSplit size={19} />, tint: 4 },
  delete: { icon: <IconTrash size={19} />, tint: 5 },
  reorder: { icon: <IconOrder size={19} />, tint: 6 },
  convert: { icon: <IconConvert size={19} />, tint: 7 },
  unlock: { icon: <IconUnlock size={19} />, tint: 8 },
  number: { icon: <Line d="M5 3h14v18H5zM9 17h6M11 13l1-1v5" />, tint: 2 },
  text: { icon: <Line d="M4 6h16M4 10h16M4 14h10M4 18h13" />, tint: 5 },
  idcopy: { icon: <Line d="M3 6h18v12H3zM7 10h4v4H7zM14 10h3M14 13h3" />, tint: 3 },
  create: { icon: <Line d="M6 3h8l4 4v14H6zM12 10v6M9 13h6" />, tint: 1 },
  fixtext: { icon: <Line d="M3 8h10v6H3zM15 16h6M18 8v12M16 8h4" />, tint: 7 },
  redact: { icon: <Line d="M3 9h18v6H3zM12 3l8 3v1M4 6l8-3" />, tint: 5 },
  sign: { icon: <Line d="M3 17c3-6 5-9 6-7s-2 7 0 7 3-5 5-5 1 4 3 4 3-2 4-2M3 21h18" />, tint: 0 },
};

/** A plain line icon in the tiles' size. */
function Line({ d }: { d: string }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/** The tools' names on the start screen. */
export const toolName = (t: Tool): string =>
  ({
    fix: strings.toolFix,
    compress: strings.toolCompress,
    encrypt: strings.toolEncrypt,
    merge: strings.toolMerge,
    split: strings.toolSplit,
    delete: strings.toolDelete,
    reorder: strings.toolReorder,
    convert: strings.toolConvert,
    unlock: strings.toolUnlock,
    number: strings.toolNumber,
    text: strings.toolText,
    create: strings.toolCreate,
    idcopy: strings.toolIdCopy,
    fixtext: strings.toolFixText,
    redact: strings.toolRedact,
    sign: strings.toolSign,
  })[t];

/**
 * "Narzędzia PDF": tiles in a grid, four in a row, or (`row`) in one row that scrolls sideways.
 * `names` may rename a tile (in the editor).
 */
export function ToolGrid({
  tools,
  onPick,
  names = {},
  disabled = false,
  row = false,
}: {
  tools: readonly Tool[];
  onPick(tool: Tool): void;
  names?: Partial<Record<Tool, string>>;
  disabled?: boolean;
  row?: boolean;
}) {
  return (
    <div className={row ? 'tool-row' : 'tool-grid'}>
      {tools.map((t, i) => {
        const name = names[t] ?? toolName(t);
        return (
          <button
            key={t}
            type="button"
            className="tool-tile"
            // the tiles come in one after another (app.css tile-in)
            style={{ '--i': i } as CSSProperties}
            aria-label={name}
            disabled={disabled}
            onClick={() => onPick(t)}
          >
            <span className={`tool-icon tint-${LOOK[t].tint}`} aria-hidden="true">
              {LOOK[t].icon}
            </span>
            <span className="tool-name">{name}</span>
          </button>
        );
      })}
    </div>
  );
}
