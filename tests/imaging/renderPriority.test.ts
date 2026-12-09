import { vi } from 'vitest';
import { renderNow, renderPage } from '../../src/imaging/render';
import type { SourceFile } from '../../src/import/importFiles';

describe('the page on screen is drawn first', () => {
  it('a background render (analysis, thumbnails) waits while the preview page is being drawn', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ drawImage: vi.fn() }) as never);
    const pending: Array<() => void> = [];
    const decoded: string[] = [];
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn((blob: Blob) => {
        decoded.push((blob as Blob & { tag?: string }).tag ?? '?');
        return new Promise((resolve) => pending.push(() => resolve({ width: 10, height: 10, close: () => {} })));
      }),
    );
    const src = (tag: string): SourceFile => ({
      id: tag,
      name: `${tag}.png`,
      type: 'image',
      blob: Object.assign(new Blob(['x']), { tag }),
    });
    const shown = renderNow(src('preview'), { kind: 'image', fileId: 'preview' }, 100);
    const background = renderPage(src('analysis'), { kind: 'image', fileId: 'analysis' }, 100);
    await new Promise((r) => setTimeout(r, 10));
    expect(decoded).toEqual(['preview']); // the analysis has not started
    pending.shift()!();
    await shown;
    await vi.waitFor(() => expect(decoded).toEqual(['preview', 'analysis']));
    pending.shift()!();
    await background;
    vi.unstubAllGlobals();
  });
});
