// @vitest-environment node
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { drawStrokes } from '../../src/signature/strokes';

const W = 200;
const H = 100;

function draw(strokes: Array<Array<{ x: number; y: number }>>) {
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  drawStrokes(ctx as unknown as CanvasRenderingContext2D, strokes, '#1a2a6c', 7);
  const { data } = ctx.getImageData(0, 0, W, H);
  return (x: number, y: number) => data[(y * W + x) * 4 + 3];
}

describe('drawing a signature', () => {
  it('a short tap leaves a dot (the dots of "A.J.")', () => {
    const ink = draw([[{ x: 50, y: 50 }]]);
    expect(ink(50, 50)).toBeGreaterThan(200);
    expect(ink(52, 50)).toBeGreaterThan(100);
    expect(ink(60, 50)).toBe(0);
  });

  it('a line goes through softly: a sharp corner between two moves is rounded off', () => {
    // up to a peak and down again: straight lines would ink the peak; the softened line turns below it
    const ink = draw([
      [
        { x: 10, y: 80 },
        { x: 100, y: 10 },
        { x: 190, y: 80 },
      ],
    ]);
    expect(ink(100, 12)).toBe(0);
    expect(ink(100, 27)).toBeGreaterThan(100); // the line turns halfway between the corner and the straight way
    expect(ink(10, 80)).toBeGreaterThan(100); // starts where the finger went down
    expect(ink(190, 80)).toBeGreaterThan(100); // and ends where it was lifted
  });

  it('every stroke is drawn, each on its own', () => {
    const ink = draw([
      [
        { x: 20, y: 20 },
        { x: 60, y: 20 },
      ],
      [{ x: 150, y: 70 }],
    ]);
    expect(ink(40, 20)).toBeGreaterThan(100);
    expect(ink(150, 70)).toBeGreaterThan(100);
    expect(ink(100, 45)).toBe(0); // nothing joins them
  });
});
