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
    textAlign: 'start',
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    translate: (x: number, y: number) => calls.push(`translate ${+x.toFixed(3)},${+y.toFixed(3)}`),
    rotate: (a: number) => calls.push(`rotate ${Math.round((a * 180) / Math.PI)}`),
    fillRect: (x: number, y: number, w: number, h: number) => calls.push(`rect ${ctx.fillStyle} ${x},${y},${w},${h}`),
    fillText: (t: string, x: number) =>
      calls.push(`text ${ctx.font} ${ctx.fillStyle} ${t}${ctx.textAlign !== 'start' ? ` ${ctx.textAlign}@${x}` : ''}`),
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

  it('a page number: its own grey, a serif face, centred or from the right edge of its box', () => {
    const { ctx, calls } = recorder();
    paintMarks(
      ctx,
      [{ ...base, ink: '#6b6b6b', font: 'serif', align: 'center' }, { ...base, font: 'mono', align: 'right' }, base],
      1000,
      1000,
    );
    expect(calls[0]).toMatch(/^text 20px .*serif #6b6b6b Jan center@250$/);
    expect(calls[1]).toMatch(/^text 20px .*monospace #111111 Jan right@400$/);
    expect(calls[2]).toBe('text 20px sans-serif #111111 Jan'); // the next text starts from the left again
  });

  it('a text turned with its page is drawn turned around its centre', () => {
    const { ctx, calls } = recorder();
    paintMarks(ctx, [{ ...base, rot: 90 }], 1000, 1000);
    expect(calls.slice(0, 4)).toEqual(['save', 'translate 250,212.5', 'rotate 90', 'translate -250,-212.5']);
    expect(calls.at(-1)).toBe('restore');
  });

  it('textFont rounds the size to a tenth', () => {
    expect(textFont({}, 12.345)).toBe('12.3px sans-serif');
  });
});
