import { useSyncExternalStore } from 'react';

/**
 * A window with room beside the page: a tablet on its side, a computer. There the tools stand at the
 * sides and the page takes the whole height. Held upright (or a phone, also on its side) the page
 * needs the width, so the panels stay at the bottom.
 */
export const WIDE = '(min-width: 900px) and (min-height: 500px) and (orientation: landscape)';

const query = () => (typeof matchMedia === 'function' ? matchMedia(WIDE) : null);

export function useWide(): boolean {
  return useSyncExternalStore(
    (heard) => {
      const q = query();
      q?.addEventListener?.('change', heard);
      return () => q?.removeEventListener?.('change', heard);
    },
    () => query()?.matches ?? false,
  );
}
