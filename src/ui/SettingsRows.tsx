import type { ReactNode } from 'react';

/** The small pictures in the squares in front of the rows (24×24, stroked). */
const GLYPH = {
  theme:
    'M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  palette: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z',
  straighten: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 9l1 2 2 1-2 1-1 2-1-2-2-1 2-1z',
  rotate: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  text: 'M5 6h14M5 10h14M5 14h10M5 18h7',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01',
  pulse: 'M3 12h4l2-6 4 12 2-6h6',
  sign: 'M3 16c2.5-5 4.5-7 5.5-5.5S7 16 9 16s2.5-4.5 4.5-4.5 1 3.5 3 3.5 2.5-1.5 4.5-2.5M3 20h18',
  blank: 'M7 3h7l4 4v14H7zM14 3v4h4',
  shield: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z',
  save: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  load: 'M12 15V4M7 9l5-5 5 5M5 20h14',
  textSize: 'M3 19l5-13 5 13M4.8 15h6.4M14 19l3.5-9 3.5 9M15.2 16h4.6',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  motion: 'M4 12h3M10 7c3 0 4 10 7 10h3M10 17c1.5 0 2.3-2 3-4',
} as const;
export type Glyph = keyof typeof GLYPH;

/** The small square in front of a row: one warm colour for all, like the tool icons (not a rainbow). */
export function RowIcon({ glyph }: { glyph: Glyph }) {
  return (
    <span className="ios-icon" aria-hidden="true">
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={GLYPH[glyph]} />
      </svg>
    </span>
  );
}

export const Chevron = () => (
  <svg className="ios-chev" width="8" height="13" viewBox="0 0 8 13" aria-hidden="true">
    <path d="M1.5 1.5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Check = () => (
  <svg className="ios-check" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** A group: a small grey heading, the rows in one rounded block, and a grey note under it. */
export function SettingsGroup({ title, note, label, children }: { title?: string; note?: ReactNode; label?: string; children: ReactNode }) {
  return (
    <section className="ios-group" role={label ? 'group' : undefined} aria-label={label}>
      {title && <h3 className="ios-group-title">{title}</h3>}
      <div className="ios-rows">{children}</div>
      {note && <div className="ios-note">{note}</div>}
    </section>
  );
}

/** The privacy policy page in the app's language (Polish, otherwise English). */
export function privacyHref(lang: string): string {
  return `${import.meta.env.BASE_URL}${lang === 'pl' ? 'prywatnosc/' : 'privacy/'}`;
}
