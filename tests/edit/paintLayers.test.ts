import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paintPageItems } from '../../src/edit/paint';
import type { Page } from '../../src/model/document';

/** Records the pictures and covers drawn, with the see-through level at that moment. */
function fakeCtx() {
  const calls: string[] = [];
  const ctx: Record<string, unknown> = { calls, globalAlpha: 1 };
  for (const f of ['save', 'restore', 'translate', 'rotate', 'setLineDash', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill'])
    ctx[f] = () => {};
  const stack: number[] = [];
  ctx.save = () => stack.push(ctx.globalAlpha as number);
  ctx.restore = () => (ctx.globalAlpha = stack.pop() ?? 1);
  ctx.drawImage = (img: { src: string }) => calls.push(`img:${img.src}@${ctx.globalAlpha}`);
  ctx.fillRect = () => calls.push(`cover@${ctx.globalAlpha}`);
  return ctx as unknown as CanvasRenderingContext2D & { calls: string[] };
}

class FakeImage {
  src = '';
  decode = () => Promise.resolve();
}

beforeEach(() => vi.stubGlobal('Image', FakeImage));
afterEach(() => vi.unstubAllGlobals());

const page = {
  stamps: [
    { id: 'a', src: 'over', x: 0, y: 0, w: 0.2, h: 0.1, opacity: 0.5 },
    { id: 'b', src: 'under', x: 0, y: 0, w: 0.2, h: 0.1, under: true },
  ],
  marks: [{ id: 'c', kind: 'cover', color: 'white', x: 0, y: 0, w: 0.3, h: 0.1 }],
} as unknown as Page;

describe('painting a page’s items for the saved file', () => {
  it('signatures marked "Pod spód" first, then the drawings, then the other signatures', async () => {
    const ctx = fakeCtx();
    await paintPageItems(ctx, page, 1000, 1000);
    expect(ctx.calls.map((c) => c.split('@')[0])).toEqual(['img:under', 'cover', 'img:over']);
  });

  it('a see-through signature is drawn at its level and the next thing is not', async () => {
    const ctx = fakeCtx();
    await paintPageItems(ctx, page, 1000, 1000);
    expect(ctx.calls).toEqual(['img:under@1', 'cover@1', 'img:over@0.5']);
  });
});
