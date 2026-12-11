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
