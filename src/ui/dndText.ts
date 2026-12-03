import type { Announcements, ScreenReaderInstructions } from '@dnd-kit/core';
import { strings } from './strings';

/**
 * What a screen reader says while something is moved by drag and drop, in the app's language
 * (dnd-kit's own words are English). `name` says what an item is, `position` where it is (1-based).
 */
export function dndText(
  name: (id: string) => string,
  position: (id: string) => number,
): { announcements: Announcements; screenReaderInstructions: ScreenReaderInstructions } {
  const at = (id: string | number | undefined) => (id === undefined ? 0 : position(String(id)));
  return {
    screenReaderInstructions: { draggable: strings.dndInstructions },
    announcements: {
      onDragStart: ({ active }) => strings.dndPickUp(name(String(active.id))),
      onDragOver: ({ active, over }) => (over ? strings.dndOver(name(String(active.id)), at(over.id)) : undefined),
      onDragEnd: ({ active, over }) => strings.dndDrop(name(String(active.id)), at(over?.id ?? active.id)),
      onDragCancel: ({ active }) => strings.dndCancel(name(String(active.id))),
    },
  };
}
