import { useEffect, useState } from 'react';

/**
 * The height the screen really shows, as `--app-h` on <html>. On Android, an installed app reloaded
 * may count 100dvh with the system bars, so a page of exactly that height scrolled a little; the
 * window's own inner height does not.
 */
export function syncAppHeight(win: Window = window): void {
  const set = () => win.document.documentElement.style.setProperty('--app-h', `${win.innerHeight}px`);
  set();
  win.addEventListener('resize', set);
  win.addEventListener('orientationchange', set);
  win.visualViewport?.addEventListener('resize', set);
}

/**
 * How much of the bottom of the screen the on-screen keyboard covers. On Android the keyboard only
 * shrinks the visible part of the page, so a sheet pinned to the bottom stays under it unless it is
 * lifted by this much.
 */
export function useKeyboardInset(win: Window = window): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = win.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, Math.round(win.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [win]);
  return inset;
}
