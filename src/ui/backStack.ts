import { useEffect, useRef } from 'react';

/**
 * The phone's Back (Android button or gesture, Safari's edge swipe) closes what is open on top —
 * a sheet, then the page preview, then the document — instead of leaving the app. Each open layer
 * adds one step to the browser history; Back takes it off and the layer closes. A layer closed by
 * hand takes its own step away, so Back never has to be pressed twice. (An app on the iPhone home
 * screen has no Back: nothing changes there.)
 */
interface Layer {
  /** Closes the layer; false when it stays open (e.g. "Odrzucić zdjęcia?" answered no). */
  close(): boolean | void;
}

const stack: Layer[] = [];
/** Steps taken off by the app itself (a layer closed by hand): their "popstate" is not a Back. */
let ignore = 0;
/**
 * Steps asked for while the app's own steps back are still under way (a wrong password: its window
 * closes and opens again at once). The browser goes back a moment later, so a step added before that
 * would be gone back over and the app would lose count, until a Back left the app itself. They are
 * added once the browser is done.
 */
let queued = 0;
let installed = false;

function pushStep() {
  if (ignore > 0) {
    queued++;
    return;
  }
  try {
    window.history.pushState({ duckfix: stack.length }, '');
  } catch {
    /* history unavailable: Back simply does not reach the layer */
  }
}

function onPop() {
  if (ignore > 0) {
    ignore--;
    // the app's own steps back are done: now the steps asked for meanwhile
    while (ignore === 0 && queued > 0) {
      queued--;
      pushStep();
    }
    return;
  }
  const top = stack.pop();
  if (!top) return;
  if (top.close() === false) {
    // still open: it keeps its step
    stack.push(top);
    pushStep();
  }
}

function install() {
  if (installed) return;
  installed = true;
  window.addEventListener('popstate', onPop);
}

/** For tests: forget every layer. */
export function resetBackStack(): void {
  stack.length = 0;
  ignore = 0;
  queued = 0;
}

/**
 * While `active`, Back calls `close` (when this is the top layer). Taking the step away is put off
 * a moment, so a layer mounted again at once (React's StrictMode, a quick re-render) keeps its step
 * instead of losing one and adding another.
 */
export function useBackLayer(active: boolean, close: () => boolean | void): void {
  const latest = useRef(close);
  latest.current = close;
  const layer = useRef<Layer | null>(null);
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!active) return;
    if (leaving.current !== null && layer.current && stack.includes(layer.current)) {
      clearTimeout(leaving.current); // back at once: the same step stays
      leaving.current = null;
    } else {
      install();
      layer.current = { close: () => latest.current() };
      stack.push(layer.current);
      pushStep();
    }
    const mine = layer.current;
    return () => {
      leaving.current = setTimeout(() => {
        leaving.current = null;
        const i = stack.indexOf(mine!);
        if (i === -1) return; // closed by Back: its step is already gone
        stack.splice(i, 1);
        // its step was not added yet (still waiting): it is simply not added
        if (queued > 0) {
          queued--;
          return;
        }
        ignore++;
        try {
          window.history.back();
        } catch {
          ignore--;
        }
      }, 0);
    };
  }, [active]);
}

/**
 * Esc on a computer: the same as the phone's Back, the layer on top closes (a tool, "Więcej", Edytuj,
 * then the preview), one step at a time. True when there was a layer.
 */
export function stepBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  // closed: its useBackLayer turns inactive and takes its history step away itself
  top.close();
  return true;
}
