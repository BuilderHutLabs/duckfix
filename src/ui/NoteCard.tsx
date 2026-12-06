import { useEffect, useRef, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react';
import { DuckArt } from './DuckLogo';
import { IconClose } from './icons';
import { strings } from './strings';
import { canAnimate } from './motion';

export type NoteKind = 'success' | 'info' | 'warn' | 'error';

/** A finger moving the note this far sideways throws it away (px). */
const THROW_PX = 80;

/**
 * A note over the top of the review screen (it does not push the pages down): the duck, a bold
 * title, a short line under it, one button, ✕. Its kind colours the edge. It may go by itself after
 * `autoMs`, and a finger throws it aside.
 */
export function NoteCard({
  kind,
  title,
  detail,
  children,
  action,
  onClose,
  autoMs,
  role = 'status',
}: {
  kind: NoteKind;
  title: string;
  detail?: string;
  /** More under the line (the size counting down after Kompresuj). */
  children?: ReactNode;
  action?: { label: string; run(): void; aria?: string };
  onClose(): void;
  autoMs?: number;
  role?: 'status' | 'alert';
}) {
  const el = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!autoMs) return;
    const t = window.setTimeout(() => close.current(), autoMs);
    return () => window.clearTimeout(t);
  }, [autoMs, title, detail]);

  const drag = useRef<{ id: number; x: number; moved: boolean } | null>(null);
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return;
    drag.current = { id: e.pointerId, x: e.clientX, moved: false };
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !el.current) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 8) return;
    d.moved = true;
    el.current.style.transition = 'none';
    el.current.style.transform = `translateX(${dx}px)`;
    el.current.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 260));
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    const card = el.current;
    if (!d || d.id !== e.pointerId || !card || !d.moved) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > THROW_PX) {
      if (canAnimate(card)) {
        card.animate([{ transform: `translateX(${dx}px)` }, { transform: `translateX(${Math.sign(dx) * 480}px)`, opacity: 0 }], {
          duration: 160,
          fill: 'forwards',
        });
        window.setTimeout(() => close.current(), 150);
      } else close.current();
    } else {
      card.style.transition = 'transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1), opacity 0.2s';
      card.style.transform = '';
      card.style.opacity = '';
    }
  };

  return (
    <div
      ref={el}
      className={`note-card notice-banner duck-note kind-${kind}`}
      role={role}
      aria-label={title}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <DuckArt key={title + (detail ?? '')} size={34} />
      <div className="note-text">
        <b className="note-title">{title}</b>
        {detail && <span className="note-detail">{detail}</span>}
        {children}
      </div>
      {action && (
        <button type="button" className="note-action" aria-label={action.aria ?? action.label} onClick={action.run}>
          {action.label}
        </button>
      )}
      <button type="button" className="note-close" aria-label={strings.close} title={strings.close} onClick={onClose}>
        <IconClose size={18} />
      </button>
    </div>
  );
}
