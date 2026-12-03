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
