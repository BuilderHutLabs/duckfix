/** Line icons of the editor (24 px grid, drawn with the text colour), one consistent set instead of emoji. */
const PATHS = {
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  marks: 'M3 13l4 4 7-8M14 15l6 6M20 15l-6 6',
  tick: 'M4 12l5 5L20 6',
  cross: 'M6 6l12 12M18 6L6 18',
  date: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3v3H8z',
  draw: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  eraser: 'M8 20h12M5 15l9-9 5 5-8 8H8z M10 10l5 5',
  highlight: 'M9 15l-3 3h5l1-1M14 4l6 6-8 8-6-6zM4 21h16',
  shapes: 'M3 5h10v10H3zM21 15a5 5 0 1 1-10 0 5 5 0 0 1 10 0z',
  arrow: 'M5 19L19 5M10 5h9v9',
  rect: 'M4 6h16v12H4z',
  ellipse: 'M21 12c0 4-4 7-9 7s-9-3-9-7 4-7 9-7 9 3 9 7z',
  zline: 'M5 6h14L5 18h14',
  line: 'M5 19L19 5',
  num: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM10.5 9l2-1.5v9',
  callout: 'M4 5h16v10h-9l-4 4v-4H4z',
  fillShape: 'M4 6h16v12H4zM4 10l4-4M4 15l9-9M7 18l12-12M12 18l8-8M17 18l3-3',
  hide: 'M3 9h18v6H3zM6 12h12',
  cover: 'M3 9h18v6H3zM6 12h12',
  crop: 'M6 2v16h16M2 6h16v16',
  sign: 'M3 17c3-6 5-9 6-7s-2 7 0 7 3-5 5-5 1 4 3 4 3-2 4-2M3 21h18',
  stamp: 'M9.5 3h5v5l-1 3h4.5a2 2 0 0 1 2 2v3H4v-3a2 2 0 0 1 2-2h4.5l-1-3zM4 20h16',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  caseNo: 'M10 4 8 20M16 4l-2 16M5 9h15M4 15h15',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  pages: 'M8 4h11v14H8zM5 7v13h11',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2h-2zM7 7h.01M17 7h.01M7 17h.01',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  fixText: 'M3 8h10v6H3zM15 16h6M18 8v12M16 8h4',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  bold: 'M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z',
  textBg: 'M3 5h18v14H3zM8 15l4-8 4 8M9.5 12h5',
  hand: 'M3 17c2-1 3-6 5-6s0 6 2 6 3-8 5-8-1 8 1 8 3-2 5-3',
  straighten: 'M4 20L20 4M4 12h16M12 4v16',
  opacity: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 3v18M12 7.5h6.5M12 12h9M12 16.5h6.5',
  front: 'M9 9h11v11H9zM6 15H4V4h11v2',
  back: 'M4 4h11v11H4zM18 9h2v11H9v-2',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.6-1.8',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  hlText: 'M3 9h18v6H3zM7 12h4M13 12h4',
  underline: 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14',
  strike: 'M4 12h16M16 6.5C15 5 13.6 4.5 12 4.5c-2.5 0-4 1.3-4 3 0 3.5 8 2.5 8 7 0 2-1.8 3.5-4.2 3.5-1.9 0-3.4-.8-4.3-2.2',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const fill = name === 'cover' || name === 'hide';
  return (
    <svg
      className="edit-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {fill ? <rect x="3" y="8" width="18" height="8" rx="1.5" fill="currentColor" stroke="none" /> : <path d={PATHS[name]} />}
    </svg>
  );
}
