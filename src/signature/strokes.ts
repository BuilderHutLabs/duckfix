/** A point on the drawing pad (pad pixels). */
export interface PadPoint {
  x: number;
  y: number;
}

/**
 * Draws a hand-drawn signature: each stroke is where the finger went from touching to lifting.
 * A tap (one point) is a dot, as in "A.J."; a longer stroke goes softly through the middles of its
 * moves (a small, even rounding), so quick turns are not cornered, while the shape stays the
 * writer's own: the line keeps one width, nothing is guessed or evened out.
 */
export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: PadPoint[][], color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    if (s.length === 0) continue;
    ctx.beginPath();
    if (s.length === 1) {
      // a dot a little bolder than the line, as a pen pressed down for a moment
      ctx.arc(s[0].x, s[0].y, width * 0.75, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    const mid = (a: PadPoint, b: PadPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    ctx.moveTo(s[0].x, s[0].y);
    const first = mid(s[0], s[1]);
    ctx.lineTo(first.x, first.y);
    for (let i = 1; i < s.length - 1; i++) {
      const m = mid(s[i], s[i + 1]);
      ctx.quadraticCurveTo(s[i].x, s[i].y, m.x, m.y);
    }
    const end = s[s.length - 1];
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  }
}

/** "Wygładź": each point is evened with its neighbours up to this far away (pad px). */
const REACH = 34;

/**
 * "Wygładź": a steadier line, for a shaky finger. Each point is averaged with the points just before
 * and after it that lie within REACH of it (nearer ones count more), as many on each side, so small
 * trembling goes while the turns of the writing stay (REACH is far less than a letter). Distance is
 * measured straight, not along the line, so a trembling line is not counted longer than it is, and
 * a loop's other side is never mixed in (only the points next to it in the stroke). It starts and
 * ends where the finger did.
 */
export function steady(points: PadPoint[]): PadPoint[] {
  // twice: what one pass leaves of a tremble (a ripple near the ends of its reach) goes in the second
  return evenOnce(evenOnce(points));
}

function evenOnce(points: PadPoint[]): PadPoint[] {
  if (points.length < 3) return points;
  const n = points.length;
  const near = (i: number, j: number) => Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y) <= REACH;
  return points.map((p, i) => {
    if (i === 0 || i === n - 1) return p;
    let back = 0;
    while (i - back - 1 >= 0 && near(i, i - back - 1)) back++;
    let ahead = 0;
    while (i + ahead + 1 < n && near(i, i + ahead + 1)) ahead++;
    const r = Math.min(back, ahead);
    if (r === 0) return p;
    let x = 0;
    let y = 0;
    let w = 0;
    for (let k = -r; k <= r; k++) {
      const wk = r + 1 - Math.abs(k);
      x += points[i + k].x * wk;
      y += points[i + k].y * wk;
      w += wk;
    }
    return { x: x / w, y: y / w };
  });
}
