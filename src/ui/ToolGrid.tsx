import type { ReactNode } from 'react';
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
};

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
      {tools.map((t) => {
        const name = names[t] ?? toolName(t);
        return (
          <button key={t} type="button" className="tool-tile" aria-label={name} disabled={disabled} onClick={() => onPick(t)}>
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
