import type { PointerEvent as ReactPointerEvent } from 'react';

/**
 * A floating card ("Szybko wstaw", "Więcej") is pulled down from anywhere on it and follows the
 * finger. Let go far enough (or flicked down) it slides away and `onClose` runs; let go early it
 * springs back. A tap on a tile still taps; the click after a pull does not.
 */
export function pullDownToClose(el: HTMLElement | null, e: ReactPointerEvent<HTMLElement>, onClose: () => void): void {
  if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const y0 = e.clientY;
  const t0 = performance.now();
  let dy = 0;
  let dragging = false;
  const move = (ev: PointerEvent) => {
    dy = ev.clientY - y0;
    if (!dragging) {
      if (dy < 8) return;
      dragging = true;
      el.style.transition = 'none';
    }
    // upwards it barely gives; downwards it follows the finger
    el.style.transform = `translateY(${dy > 0 ? dy : dy / 4}px)`;
  };
  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
    if (!dragging) return;
    // the click that follows the finger must not tap a tile
    const swallow = (ev: Event) => ev.stopPropagation();
    el.addEventListener('click', swallow, { capture: true, once: true });
    window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 400);
    const speed = dy / Math.max(1, performance.now() - t0);
    const far = dy > Math.max(48, Math.min(90, el.offsetHeight * 0.3)) || (dy > 24 && speed > 0.6);
    if (far) {
      el.style.transition = 'transform 0.18s ease-in';
      el.style.transform = `translateY(${el.offsetHeight + 60}px)`;
      window.setTimeout(onClose, 180);
    } else {
      el.style.transition = 'transform 0.22s cubic-bezier(0.3, 1.3, 0.5, 1)';
      el.style.transform = '';
      window.setTimeout(() => (el.style.transition = ''), 240);
    }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}
