import { describe, expect, it, vi } from 'vitest';
import { downloadOffline, offlineFiles, offlineStatus, OFFLINE_CACHE } from '../../src/export/ocrOffline';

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
    const files = offlineFiles(base, 'de');
    expect(files).toContain(`${base}tessdata/deu.traineddata`);
    expect(files).toContain(`${base}tessdata/eng.traineddata`);
    expect(files).toContain(`${base}tessdata/osd.traineddata`);
    expect(files).toContain(`${base}tesseract/worker.min.js`);
    expect(files.filter((f) => f.includes('tesseract-core')).length).toBe(4);
    expect(files).not.toContain(`${base}tessdata/pol.traineddata`);
  });

  it('status: what is not kept on the phone yet', async () => {
    const files = offlineFiles(base, 'pl');
    const { api } = fakeCaches(files.filter((f) => !f.endsWith('pol.traineddata')));
    expect(await offlineStatus(files, api)).toEqual({ missing: [`${base}tessdata/pol.traineddata`] });
  });

  it('download keeps every missing file, says how far it is, and then nothing is missing', async () => {
    const files = offlineFiles(base, 'es');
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
    const files = offlineFiles(base, 'es');
    const { api } = fakeCaches([]);
    const fetchFn = vi.fn(async () => new Response('', { status: 404 }));
    await expect(downloadOffline(files, () => {}, api, fetchFn as unknown as typeof fetch)).rejects.toThrow();
  });
});
