import { vi } from 'vitest';

const paint = vi.hoisted(() => ({ items: vi.fn(async () => {}) }));
vi.mock('../../src/edit/paint', () => ({
  paintPageItems: paint.items,
  cropRect: (_c: unknown, w: number, h: number) => ({ x: 0, y: 0, w, h }),
}));
vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(async () => {
    const c = document.createElement('canvas');
    c.width = 100;
    c.height = 140;
    return c;
  }),
  releaseCanvas: vi.fn(),
}));

import { docThumbnail } from '../../src/storage/docThumb';
import type { Page } from '../../src/model/document';

const fakeCtx = () =>
  ({
    fillRect: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    drawImage: vi.fn(),
    setTransform: vi.fn(),
    fillStyle: '',
  }) as unknown as CanvasRenderingContext2D;

describe('docThumbnail (picture in "Moje dokumenty")', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeCtx() as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,x');
  });

  it("shows what was put on the page (a template's text on a blank sheet), not only the sheet", async () => {
    const page: Page = {
      id: 'p1',
      source: { kind: 'image', fileId: 'f' },
      rotation: 0,
      skewDeg: 0,
      flags: [],
      autoRotation: null,
      analyzed: true,
      marks: [{ id: 'm1', kind: 'text', x: 0.1, y: 0.1, w: 0.5, h: 0.05, text: 'UPOWAŻNIENIE', color: 'black', size: 0.03 } as never],
    };
    const url = await docThumbnail(page, { id: 'f', name: 'a.png', type: 'image', blob: new Blob() });
    expect(url).toMatch(/^data:image/);
    expect(paint.items).toHaveBeenCalledWith(expect.anything(), page, 100, 140);
  });
});
