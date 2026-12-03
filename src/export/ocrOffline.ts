import type { Lang } from '../i18n';

/**
 * "Rozpoznawanie tekstu bez internetu": the files text recognition needs, kept on the phone.
 * Polish and English come with the app (cached when it is installed); the other languages are
 * cached on first use, or here in advance. The service worker serves them from this cache too.
 */
export const OFFLINE_CACHE = 'duckfix-ocr-langs';

const LANG_DATA: Record<Lang, string[]> = { pl: ['pol', 'eng'], en: ['eng'], de: ['deu', 'eng'], es: ['spa', 'eng'] };
const CORES = ['tesseract-core.wasm.js', 'tesseract-core-simd.wasm.js', 'tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'];

/** Absolute URLs of everything recognition in `lang` needs (`base`: the app's address, ending in /). */
export function offlineFiles(base: string, lang: Lang): string[] {
  const b = base.endsWith('/') ? base : `${base}/`;
  return [
    ...['osd', ...LANG_DATA[lang]].map((l) => `${b}tessdata/${l}.traineddata`),
    `${b}tesseract/worker.min.js`,
    ...CORES.map((c) => `${b}tesseract/${c}`),
  ];
}

/** What is not on the phone yet (in any of the app's caches). */
export async function offlineStatus(files: string[], cachesApi: CacheStorage = caches): Promise<{ missing: string[] }> {
  const kept = await Promise.all(files.map(async (f) => !!(await cachesApi.match(f))));
  return { missing: files.filter((_, i) => !kept[i]) };
}

/** Bytes still to download (from the server's sizes; 0 when it does not say). */
export async function offlineSize(missing: string[], fetchFn: typeof fetch = fetch): Promise<number> {
  const sizes = await Promise.all(
    missing.map(async (f) => {
      try {
        const r = await fetchFn(f, { method: 'HEAD', cache: 'no-store' });
        return Number(r.headers.get('content-length')) || 0;
      } catch {
        return 0;
      }
    }),
  );
  return sizes.reduce((a, b) => a + b, 0);
}

/** Downloads and keeps every missing file; throws when one cannot be fetched. */
export async function downloadOffline(
  files: string[],
  onProgress: (done: number, total: number) => void,
  cachesApi: CacheStorage = caches,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const { missing } = await offlineStatus(files, cachesApi);
  const cache = await cachesApi.open(OFFLINE_CACHE);
  onProgress(0, missing.length);
  for (const [i, f] of missing.entries()) {
    const r = await fetchFn(f, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    await cache.put(f, r);
    onProgress(i + 1, missing.length);
  }
  if (!missing.length) onProgress(1, 1);
}
