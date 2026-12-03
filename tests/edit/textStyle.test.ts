import { describe, expect, it } from 'vitest';
import { paintMarks } from '../../src/edit/paint';
import { textFont } from '../../src/edit/text';
import type { Mark } from '../../src/model/document';

/** A canvas context that records what is drawn. */
function recorder() {
  const calls: string[] = [];
  const ctx = {
    font: '',
    fillStyle: '',
    textBaseline: '',
    fillRect: (x: number, y: number, w: number, h: number) => calls.push(`rect ${ctx.fillStyle} ${x},${y},${w},${h}`),
    fillText: (t: string) => calls.push(`text ${ctx.font} ${ctx.fillStyle} ${t}`),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe('text style in the saved page', () => {
  const base: Mark = { id: 't', kind: 'text', text: 'Jan', color: 'black', size: 2, x: 0.1, y: 0.2, w: 0.3, h: 0.025 };

  it('plain text: sans-serif, no box behind', () => {
    const { ctx, calls } = recorder();
    paintMarks(ctx, [base], 1000, 1000);
    expect(calls).toEqual(['text 20px sans-serif #111111 Jan']);
  });

  it('bold, white background and handwriting are drawn as on the screen', () => {
    const { ctx, calls } = recorder();
    paintMarks(ctx, [{ ...base, bold: true, bg: true, font: 'hand' }], 1000, 1000);
    expect(calls[0]).toBe('rect #ffffff 100,200,300,25');
    expect(calls[1]).toMatch(/^text bold 20px .*cursive #111111 Jan$/);
  });

  it('textFont rounds the size to a tenth', () => {
    expect(textFont({}, 12.345)).toBe('12.3px sans-serif');
  });
});
