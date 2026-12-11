import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { ExportOptions } from '../export/options';
import { strings } from './strings';

type Size = ExportOptions['size'];

/** How sharp each size stays, out of four: the bars under its name ("Własny limit" has none, it depends). */
const SHARP: Record<Size, number> = { best: 4, mail: 3, office: 2, custom: 0 };

/**
 * "Rozmiar pliku": four tiles, the chosen one on a white card that slides to the next choice,
 * with bars saying how sharp the file stays.
 */
export function SizeOptions({ size, customMb, onPick }: { size: Size; customMb: number; onPick(size: Size): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<CSSProperties | null>(null);
  const [moving, setMoving] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>('button[aria-pressed="true"]');
      if (!on) return setPill(null);
      setPill({ width: on.offsetWidth, height: on.offsetHeight, transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)` });
    };
    place();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [size, customMb]);
  // the first place is taken at once; only a new choice slides
  useLayoutEffect(() => {
    if (!pill || moving) return;
    const t = requestAnimationFrame(() => setMoving(true));
    return () => cancelAnimationFrame(t);
  }, [pill, moving]);

  const tiles: [Size, string, string][] = [
    ['best', strings.sizeBest, ''],
    ['mail', strings.sizeMail, strings.sizeMailHint],
    ['office', strings.sizeOffice, strings.sizeOfficeHint],
    ['custom', strings.sizeCustom, size === 'custom' ? `${customMb} MB` : strings.sizeCustomPick],
  ];
  return (
    <div ref={box} className={pill ? 'size-options has-pill' : 'size-options'} role="group" aria-label={strings.fileSize}>
      {pill && <span className={moving ? 'size-pill moving' : 'size-pill'} style={pill} aria-hidden="true" />}
      {tiles.map(([v, label, hint]) => (
        <button key={v} type="button" aria-pressed={size === v} onClick={() => onPick(v)}>
          <strong>{label}</strong>
          {hint && <span>{hint}</span>}
          {SHARP[v] > 0 && (
            <i className="size-sharp" aria-hidden="true">
              {[0, 1, 2, 3].map((k) => (
                <b key={k} className={k < SHARP[v] ? 'on' : undefined} />
              ))}
            </i>
          )}
        </button>
      ))}
    </div>
  );
}
