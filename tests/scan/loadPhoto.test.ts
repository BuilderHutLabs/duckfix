import { LONG_PIXELS, loadPhoto, WORK_SIDE } from '../../src/scan/warp';

// jsdom has no image decoding: fake createImageBitmap / canvas just enough to see what is kept in memory
function fakeBitmap(width: number, height: number) {
  return { width, height, close: vi.fn() };
}

describe('loadPhoto keeps memory low on phones', () => {
  const created: Blob[] = [];
  beforeEach(() => {
    created.length = 0;
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn((b: Blob) => (created.push(b), 'blob:x')), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb: BlobCallback) {
      cb(new Blob(['small'], { type: 'image/jpeg' }));
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('a 50 MP photo is decoded at the working size, never kept full size', async () => {
    const full = fakeBitmap(8160, 6120);
    const small = fakeBitmap(WORK_SIDE, 1800);
    const decode = vi.fn(async (_src: unknown, opts?: ImageBitmapOptions) => (opts?.resizeWidth ? small : full));
    vi.stubGlobal('createImageBitmap', decode);
    const file = new File(['x'.repeat(10)], 'IMG.jpg', { type: 'image/jpeg' });
    const p = await loadPhoto(file);
    expect(Math.max(p.width, p.height)).toBeLessThanOrEqual(WORK_SIDE * (4 / 3));
    expect(decode.mock.calls.some(([, o]) => o?.resizeWidth)).toBe(true);
    // the on-screen preview is a small copy, not the original photo file
    expect(created).not.toContain(file);
  });

  it('a decoder that ignores the resize request is shrunk right away and the big bitmap freed', async () => {
    const full = fakeBitmap(8160, 6120);
    const shrunk = fakeBitmap(WORK_SIDE, 1800);
    let calls = 0;
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => (calls++ === 0 ? full : shrunk)),
    );
    const p = await loadPhoto(new File(['x'], 'IMG.jpg', { type: 'image/jpeg' }));
    expect(full.close).toHaveBeenCalled();
    expect(Math.max(p.width, p.height)).toBeLessThanOrEqual(WORK_SIDE);
  });

  it('a long receipt keeps its full size (shrunk to the working size it would be too narrow to read)', async () => {
    // asked for 2400 px across, a 1378 × 6764 receipt would come back 2400 × 11780 and then 489 × 2400
    const full = fakeBitmap(1378, 6764);
    const decode = vi.fn(async (src: unknown, opts?: ImageBitmapOptions) => {
      if (opts?.resizeWidth) return fakeBitmap(opts.resizeWidth, Math.round((opts.resizeWidth * 6764) / 1378));
      if (src instanceof HTMLCanvasElement) return fakeBitmap(src.width, src.height); // a shrunk copy
      return full;
    });
    vi.stubGlobal('createImageBitmap', decode);
    const p = await loadPhoto(new File(['x'], 'paragon.jpg', { type: 'image/jpeg' }));
    expect(p.width).toBe(1378);
    expect(p.height).toBe(6764);
  });

  it('a very long picture: as big as fits the limit for long pictures, never more', async () => {
    const full = fakeBitmap(3000, 15000);
    const shrunk = { w: 0, h: 0 };
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async (src: unknown, opts?: ImageBitmapOptions) => {
        if (opts?.resizeWidth) return fakeBitmap(opts.resizeWidth, opts.resizeWidth * 4);
        if (src instanceof HTMLCanvasElement) return fakeBitmap((shrunk.w = src.width), (shrunk.h = src.height));
        return full;
      }),
    );
    const p = await loadPhoto(new File(['x'], 'long.jpg', { type: 'image/jpeg' }));
    expect(full.close).toHaveBeenCalled();
    expect(p.width * p.height).toBeLessThanOrEqual(LONG_PIXELS);
    expect(p.width * p.height).toBeGreaterThan(LONG_PIXELS - 20000);
  });
});
