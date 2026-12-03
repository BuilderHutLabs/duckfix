export interface History<T> {
  readonly present: T;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** How many steps back the present is from the first state (to come back to it later). */
  readonly position: number;
  push(next: T): void;
  undo(): void;
  redo(): void;
  /**
   * Rewrites every stored state (past, present and future) without adding an entry.
   * For changes that are not user actions (e.g. analysis results), so undo/redo keep them.
   */
  mapAll(fn: (state: T) => T): void;
}

export function createHistory<T>(initial: T): History<T> {
  const states: T[] = [initial];
  let index = 0;
  return {
    get present() {
      return states[index];
    },
    get canUndo() {
      return index > 0;
    },
    get canRedo() {
      return index < states.length - 1;
    },
    get position() {
      return index;
    },
    push(next) {
      states.length = index + 1;
      states.push(next);
      index++;
    },
    undo() {
      if (index > 0) index--;
    },
    redo() {
      if (index < states.length - 1) index++;
    },
    mapAll(fn) {
      for (let i = 0; i < states.length; i++) states[i] = fn(states[i]);
    },
  };
}
