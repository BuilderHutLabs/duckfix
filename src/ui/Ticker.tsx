import { useState } from 'react';
import { motionOk } from './motion';

/** The first number in a text ("12 stron" → 12), to tell whether it went up or down. */
const firstNumber = (s: string) => Number(/\d+(?:[.,]\d+)?/.exec(s)?.[0].replace(',', '.') ?? NaN);

/**
 * A text with a number that changes ("4 dokumenty", "12 stron", "305 kB"): the old one rolls away
 * and the new one rolls in, up when it grew, down when it fell, like a counter.
 */
export function Ticker({ text, className }: { text: string; className?: string }) {
  const [s, setS] = useState({ now: text, was: null as string | null, dir: 1, n: 0 });
  if (text !== s.now) {
    const up = !(firstNumber(text) < firstNumber(s.now));
    setS({ now: text, was: motionOk() ? s.now : null, dir: up ? 1 : -1, n: s.n + 1 });
  }
  return (
    <span className={className ? `ticker ${className}` : 'ticker'} style={{ ['--d' as string]: s.dir }}>
      {s.was !== null && (
        <span key={`w${s.n}`} className="ticker-out" aria-hidden="true" onAnimationEnd={() => setS((v) => ({ ...v, was: null }))}>
          {s.was}
        </span>
      )}
      <span key={`n${s.n}`} className={s.n ? 'ticker-in' : undefined}>
        {s.now}
      </span>
    </span>
  );
}
