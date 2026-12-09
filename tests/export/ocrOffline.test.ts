import { describe, expect, it, vi } from 'vitest';
import { downloadOffline, offlineFiles, offlineStatus, OFFLINE_CACHE, prefetchOcr } from '../../src/export/ocrOffline';

/** A CacheStorage with what is already kept, by URL. */
function fakeCaches(kept: string[]) {
  const store = new Map<string, Map<string, Response>>();
  const all = () => [...store.values()].flatMap((c) => [...c.keys()]);
  return {
    store,
    api: {
      match: vi.fn(async (url: string) => (kept.includes(url) || all().includes(url) ? new Response('x') : undefined)),
      open: vi.fn(async (name: string) => {
        if (!store.has(name)) store.set(name, new Map());
        const c = store.get(name)!;
        return { put: vi.fn(async (url: string, r: Response) => void c.set(url, r)) };
      }),
    } as unknown as CacheStorage,
  };
}

describe('offline text recognition', () => {
  const base = 'https://x.test/duckfix/';
  it('the files a language needs: its trained data (with English), the orientation data, the worker and the cores', () => {
    const files = offlineFiles(base, 'de', true);
    expect(files).toContain(`${base}tessdata/deu.traineddata`);
    expect(files).toContain(`${base}tessdata/eng.traineddata`);
    expect(files).toContain(`${base}tessdata/osd.traineddata`);
    expect(files).toContain(`${base}tesseract/worker.min.js`);
    // only the two cores this phone uses: one for turning pages, one for reading text
    expect(files.filter((f) => f.includes('tesseract-core'))).toEqual([
      `${base}tesseract/tesseract-core-simd.wasm.js`,
      `${base}tesseract/tesseract-core-simd-lstm.wasm.js`,
    ]);
    expect(files).not.toContain(`${base}tessdata/pol.traineddata`);
  });

  it('a phone without SIMD gets the plain cores', () => {
    const cores = offlineFiles(base, 'pl', false).filter((f) => f.includes('tesseract-core'));
    expect(cores).toEqual([`${base}tesseract/tesseract-core.wasm.js`, `${base}tesseract/tesseract-core-lstm.wasm.js`]);
  });

  it('the cache name carries the recognition version (an update never mixes old and new files)', () => {
    expect(OFFLINE_CACHE).toMatch(/^duckfix-ocr-\d+\.\d+\.\d+$/);
  });

  it('status: what is not kept on the phone yet', async () => {
    const files = offlineFiles(base, 'pl', true);
    const { api } = fakeCaches(files.filter((f) => !f.endsWith('pol.traineddata')));
    expect(await offlineStatus(files, api)).toEqual({ missing: [`${base}tessdata/pol.traineddata`] });
  });

  it('download keeps every missing file, says how far it is, and then nothing is missing', async () => {
    const files = offlineFiles(base, 'es', true);
    const { api } = fakeCaches(files.filter((f) => !/spa|eng/.test(f)));
    const fetchFn = vi.fn(async () => new Response('data'));
    const steps: number[] = [];
    await downloadOffline(files, (done, total) => steps.push(done / total), api, fetchFn as unknown as typeof fetch);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(steps.at(-1)).toBe(1);
    expect(await offlineStatus(files, api)).toEqual({ missing: [] });
    expect(api.open).toHaveBeenCalledWith(OFFLINE_CACHE);
  });

  it('a failed download throws and keeps nothing broken', async () => {
    const files = offlineFiles(base, 'es', true);
    const { api } = fakeCaches([]);
    const fetchFn = vi.fn(async () => new Response('', { status: 404 }));
    await expect(downloadOffline(files, () => {}, api, fetchFn as unknown as typeof fetch)).rejects.toThrow();
  });
});

describe('getting text recognition ready in the background', () => {
  const env = (over: Partial<Parameters<typeof prefetchOcr>[0]> = {}) => {
    const download = vi.fn(async () => {});
    return {
      download,
      opts: {
        base: 'https://x.test/duckfix/',
        lang: 'pl' as const,
        online: true,
        saveData: false,
        controlled: true,
        simd: async () => true,
        status: async (files: string[]) => ({ missing: files.slice(0, 2) }),
        download,
        ...over,
      },
    };
  };
  it('downloads what is missing for this phone', async () => {
    const e = env();
    expect(await prefetchOcr(e.opts)).toBe(true);
    expect(e.download).toHaveBeenCalledTimes(1);
    const files = (e.download.mock.calls[0] as unknown as [string[]])[0];
    expect(files).toContain('https://x.test/duckfix/tessdata/pol.traineddata');
    expect(files.some((f) => f.endsWith('tesseract-core-simd-lstm.wasm.js'))).toBe(true);
  });
  it('nothing without internet, with data saving on, or before the app works offline at all', async () => {
    for (const over of [{ online: false }, { saveData: true }, { controlled: false }]) {
      const e = env(over);
      expect(await prefetchOcr(e.opts)).toBe(false);
      expect(e.download).not.toHaveBeenCalled();
    }
  });
  it('nothing when everything is already there', async () => {
    const e = env({ status: async () => ({ missing: [] }) });
    expect(await prefetchOcr(e.opts)).toBe(false);
    expect(e.download).not.toHaveBeenCalled();
  });
  it('a failed download is quiet (tried again at the next start)', async () => {
    const e = env({ download: vi.fn(async () => Promise.reject(new Error('net'))) });
    expect(await prefetchOcr(e.opts)).toBe(false);
  });
});
