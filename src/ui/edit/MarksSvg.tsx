import { CALLOUT_PAD, CALLOUT_ROUND, FILL_ALPHA, calloutFont, calloutPath } from '../../edit/shapes';
import type { Box, Mark } from '../../model/document';
import { CROSS_PATH, INK, LINE_HEIGHT, TEXT_FONTS, TICK_PATH, fontFrac } from '../../edit/text';
import {
  HIGHLIGHT,
  HIGHLIGHT_ALPHA,
  HIGHLIGHT_FRAC,
  arrowHead,
  arrowShaftEnd,
  headFrac,
  lineFrac,
  sharpStroke,
  strokeOps,
} from '../../edit/draw';

const COVER_FILL = { black: '#000', white: '#fff' } as const;
type BoxMark = Extract<Mark, Box>;

/**
 * A box turned by `rot` degrees about its middle, as polygon points in page fractions. The corners are
 * worked out in screen pixels (the SVG is stretched to the page, so a plain rotate would skew it).
 */
export function turnedPoints(b: Box, rot: number, pageW: number, pageH: number, steps = 4): string {
  const cx = (b.x + b.w / 2) * pageW;
  const cy = (b.y + b.h / 2) * pageH;
  const rx = (Math.abs(b.w) * pageW) / 2;
  const ry = (Math.abs(b.h) * pageH) / 2;
  const a = (rot * Math.PI) / 180;
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    // corners for a box (4 steps); points around the ellipse otherwise
    const [ux, uy] =
      steps === 4
        ? [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ][i]
        : [Math.cos((2 * Math.PI * i) / steps), Math.sin((2 * Math.PI * i) / steps)];
    const x = ux * rx;
    const y = uy * ry;
    pts.push(`${(cx + x * Math.cos(a) - y * Math.sin(a)) / pageW},${(cy + x * Math.sin(a) + y * Math.cos(a)) / pageH}`);
  }
  return pts.join(' ');
}

/**
 * The marks of a page over its box (pageW × pageH screen pixels): covers as one SVG in page
 * fractions, text as real text (so it is not stretched), ticks and crosses as small SVGs.
 */
export function Marks({ marks, pageW, pageH }: { marks: Mark[] | undefined; pageW: number; pageH: number }) {
  const boxOf = (m: BoxMark): Box => m;
  const pen = (m: Mark) => Math.max(1, lineFrac(m) * pageW);
  /** "Wypełnienie": a pale wash of the ink inside a Prostokąt or Kółko. */
  const wash = (m: Mark) =>
    (m.kind === 'rect' || m.kind === 'ellipse') && m.filled ? { fill: INK[m.color], fillOpacity: FILL_ALPHA } : {};
  const list = marks ?? [];
  const pct = (v: number) => `${v * 100}%`;
  // texts, ticks and the covers put on after the first of them are drawn in the order they were put on,
  // as the saved file paints them: Zamaż dane over a written PESEL hides it, Popraw tekst's new words lie
  // on their own cover; covers from before anything was written stay in the one picture underneath
  const firstWritten = list.findIndex((m) => m.kind === 'text' || m.kind === 'check' || m.kind === 'cross');
  const over = new Set(
    firstWritten < 0
      ? []
      : list
          .slice(firstWritten + 1)
          .filter((m) => m.kind === 'cover')
          .map((m) => m.id),
  );
  const coverShape = (m: Extract<Mark, { kind: 'cover' }>) => {
    const b = boxOf(m);
    // straightened with the page: the cover turns with what it hides
    if (m.rot)
      return <polygon key={m.id} data-kind="cover" points={turnedPoints(b, m.rot, pageW, pageH)} fill={m.fill ?? COVER_FILL[m.color]} />;
    return <rect key={m.id} data-kind="cover" x={b.x} y={b.y} width={b.w} height={b.h} fill={m.fill ?? COVER_FILL[m.color]} />;
  };
  return (
    <>
      <svg className="marks-svg" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        {list.map((m) => (m.kind === 'cover' && !over.has(m.id) ? coverShape(m) : null))}
        {list.map((m) => {
          const line = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' } as const;
          if (m.kind === 'pen' || m.kind === 'highlight') {
            const pts = m.points.length === 2 ? [...m.points, m.points[0] + 0.0001, m.points[1]] : m.points;
            // curves through the steps' middles: round stays round, at any zoom
            const d = strokeOps(pts, 1, 1, m.kind === 'pen' && sharpStroke(m))
              .map((o) => (o[0] === 'Q' ? `Q${o[1]} ${o[2]} ${o[3]} ${o[4]}` : `${o[0]}${o[1]} ${o[2]}`))
              .join(' ');
            return m.kind === 'pen' ? (
              <path key={m.id} data-kind="pen" d={d} stroke={INK[m.color]} strokeWidth={pen(m)} {...line} />
            ) : (
              <path
                key={m.id}
                data-kind="highlight"
                d={d}
                stroke={HIGHLIGHT[m.color]}
                strokeOpacity={HIGHLIGHT_ALPHA}
                strokeWidth={Math.max(2, (m.thick ?? HIGHLIGHT_FRAC) * pageW)}
                {...line}
                // a band over words has square ends, like a real marker drawn along a line
                {...(m.thick ? { strokeLinecap: 'butt' as const } : {})}
              />
            );
          }
          if ((m.kind === 'rect' || m.kind === 'ellipse') && m.rot) {
            return (
              <polygon
                key={m.id}
                data-kind={m.kind}
                points={turnedPoints(m, m.rot, pageW, pageH, m.kind === 'rect' ? 4 : 48)}
                stroke={INK[m.color]}
                strokeWidth={pen(m)}
                {...line}
                {...wash(m)}
              />
            );
          }
          if (m.kind === 'rect') {
            return (
              <rect
                key={m.id}
                data-kind="rect"
                x={m.x}
                y={m.y}
                width={m.w}
                height={m.h}
                stroke={INK[m.color]}
                strokeWidth={pen(m)}
                {...line}
                {...wash(m)}
              />
            );
          }
          if (m.kind === 'ellipse') {
            return (
              <ellipse
                key={m.id}
                data-kind="ellipse"
                cx={m.x + m.w / 2}
                cy={m.y + m.h / 2}
                rx={Math.abs(m.w) / 2}
                ry={Math.abs(m.h) / 2}
                stroke={INK[m.color]}
                strokeWidth={pen(m)}
                {...line}
                {...wash(m)}
              />
            );
          }
          if (m.kind === 'line') {
            return (
              <line
                key={m.id}
                data-kind="line"
                x1={m.x}
                y1={m.y}
                x2={m.x + m.w}
                y2={m.y + m.h}
                stroke={INK[m.color]}
                strokeWidth={pen(m)}
                {...line}
              />
            );
          }
          if (m.kind === 'callout') {
            // shaped in screen pixels, so the tail is not stretched by the page's proportions
            const px = calloutFont(m) * pageH;
            const fx = (x: number) => x / pageW;
            const fy = (y: number) => y / pageH;
            const d =
              calloutPath(
                { x: m.x * pageW, y: m.y * pageH, w: m.w * pageW, h: m.h * pageH },
                [m.tx * pageW, m.ty * pageH],
                px * CALLOUT_ROUND,
              )
                .map((o) => (o[0] === 'Q' ? `Q${fx(o[1])} ${fy(o[2])} ${fx(o[3])} ${fy(o[4])}` : `${o[0]}${fx(o[1])} ${fy(o[2])}`))
                .join(' ') + ' Z';
            return <path key={m.id} data-kind="callout" d={d} stroke={INK[m.color]} strokeWidth={pen(m)} {...line} fill="#ffffff" />;
          }
          if (m.kind === 'arrow') {
            // the head is shaped in screen pixels, so it is not stretched by the page's proportions
            const [x0, y0, x1, y1] = [m.x * pageW, m.y * pageH, (m.x + m.w) * pageW, (m.y + m.h) * pageH];
            const size = headFrac(m) * pageW;
            const head = arrowHead(x0, y0, x1, y1, size)
              .map(([x, y]) => `${x / pageW},${y / pageH}`)
              .join(' ');
            // the line stops inside the head: a thick one never shows past the tip
            const [ex, ey] = arrowShaftEnd(x0, y0, x1, y1, size, pen(m) / 2);
            return (
              <g key={m.id} data-kind="arrow">
                <line x1={m.x} y1={m.y} x2={ex / pageW} y2={ey / pageH} stroke={INK[m.color]} strokeWidth={pen(m)} {...line} />
                <polygon points={head} fill={INK[m.color]} />
              </g>
            );
          }
          return null;
        })}
      </svg>
      {list.map((m) => {
        // a cover put on after something written: in its own place in the order, over what came before it
        if (m.kind === 'cover' && over.has(m.id))
          return (
            <svg key={m.id} className="marks-svg" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
              {coverShape(m)}
            </svg>
          );
        if (m.kind === 'text') {
          const b = boxOf(m);
          return (
            <div
              key={m.id}
              className={`mark-text${m.font === 'hand' ? ' hand' : ''}${m.bg ? ' bg' : ''}`}
              style={{
                left: pct(b.x),
                top: pct(b.y),
                ...(m.bg ? { width: pct(b.w), height: pct(b.h) } : {}),
                ...(m.align ? { width: pct(b.w), textAlign: m.align } : {}),
                // turned with its page: its own box, turned around its middle
                ...(m.rot ? { width: pct(b.w), height: pct(b.h), transform: `rotate(${m.rot}deg)`, transformOrigin: 'center' } : {}),
                ...(m.font === 'serif' || m.font === 'mono' ? { fontFamily: TEXT_FONTS[m.font] } : {}),
                color: m.ink ?? INK[m.color],
                fontSize: fontFrac({ text: m.text, h: b.h }) * pageH,
                fontWeight: m.bold ? 700 : undefined,
                lineHeight: LINE_HEIGHT,
              }}
            >
              {m.text}
            </div>
          );
        }
        if (m.kind === 'num') {
          const b = boxOf(m);
          const d = Math.min(b.w * pageW, b.h * pageH);
          const white = m.color === 'white';
          return (
            <div
              key={m.id}
              data-kind="num"
              className="mark-num"
              style={{
                left: pct(b.x),
                top: pct(b.y),
                width: pct(b.w),
                height: pct(b.h),
                background: INK[m.color],
                color: white ? INK.black : '#ffffff',
                fontSize: (d / 2) * (String(m.n).length > 1 ? 1 : 1.15),
                ...(white ? { boxShadow: `inset 0 0 0 ${Math.max(1, d * 0.06)}px ${INK.black}` } : {}),
              }}
            >
              {m.n}
            </div>
          );
        }
        if (m.kind === 'callout') {
          const b = boxOf(m);
          const px = calloutFont(m) * pageH;
          return (
            <div
              key={m.id}
              className="mark-text callout-text"
              style={{
                left: pct(b.x),
                top: pct(b.y),
                padding: CALLOUT_PAD * px,
                color: INK[m.color],
                fontSize: px,
                lineHeight: LINE_HEIGHT,
              }}
            >
              {m.text}
            </div>
          );
        }
        if (m.kind === 'check' || m.kind === 'cross') {
          const b = boxOf(m);
          const stroke = Math.max(1, Math.min(b.w * pageW, b.h * pageH) * 0.12);
          return (
            <svg
              key={m.id}
              data-kind={m.kind}
              className="mark-tick"
              style={{
                left: pct(b.x),
                top: pct(b.y),
                width: pct(b.w),
                height: pct(b.h),
                ...(m.rot ? { transform: `rotate(${m.rot}deg)`, transformOrigin: 'center' } : {}),
              }}
              viewBox="0 0 1 1"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {(m.kind === 'check' ? TICK_PATH : CROSS_PATH).map((line, i) => (
                <polyline
                  key={i}
                  points={line.map(([x, y]) => `${x},${y}`).join(' ')}
                  fill="none"
                  stroke={INK[m.color]}
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
          );
        }
        return null;
      })}
    </>
  );
}

/** clip-path that shows only the crop of a page whose box sits at `r` in a container of cw×ch. */
export function cropClip(crop: Box, r: { left: number; top: number; width: number; height: number }, cw: number, ch: number): string {
  const px = (v: number) => `${Math.round(Math.max(0, v) * 10) / 10}px`;
  const top = r.top + crop.y * r.height;
  const left = r.left + crop.x * r.width;
  const right = cw - (r.left + (crop.x + crop.w) * r.width);
  const bottom = ch - (r.top + (crop.y + crop.h) * r.height);
  return `inset(${px(top)} ${px(right)} ${px(bottom)} ${px(left)})`;
}
