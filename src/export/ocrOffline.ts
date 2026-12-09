import { simd as wasmSimd } from 'wasm-feature-detect';
import tesseractPkg from 'tesseract.js/package.json';
import type { Lang } from '../i18n';

/**
 * "Rozpoznawanie tekstu bez internetu": the files text recognition needs, kept on the phone.
 * None of them is part of the install (it would be about 40 MB, most of it for other phones): they
 * are kept on first use, fetched quietly in the background a while after the start (prefetchOcr), or
 * here in advance. The service worker serves them from this cache. Its name carries the version, so
 * an update of the recognition never mixes old and new files.
 */
export const OFFLINE_CACHE = `duckfix-ocr-${tesseractPkg.version}`;

const LANG_DATA: Record<Lang, string[]> = { pl: ['pol', 'eng'], en: ['eng'], de: ['deu', 'eng'], es: ['spa', 'eng'] };
/**
 * The two cores a phone uses (as tesseract.js picks them): one for turning pages (with the old
 * engine), one for reading text; the faster SIMD ones where the phone has SIMD.
 */
const cores = (simd: boolean) =>
  simd ? ['tesseract-core-simd.wasm.js', 'tesseract-core-simd-lstm.wasm.js'] : ['tesseract-core.wasm.js', 'tesseract-core-lstm.wasm.js'];

/** Absolute URLs of everything recognition in `lang` needs on this phone (`base`: the app's address). */
export function offlineFiles(base: string, lang: Lang, simd: boolean): string[] {
  const b = base.endsWith('/') ? base : `${base}/`;
  return [
    ...['osd', ...LANG_DATA[lang]].map((l) => `${b}tessdata/${l}.traineddata`),
    `${b}tesseract/worker.min.js`,
    ...cores(simd).map((c) => `${b}tesseract/${c}`),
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

/** Whether this phone has WebAssembly SIMD (what tesseract.js asks to pick its core). */
export const hasSimd = (): Promise<boolean> => wasmSimd().catch(() => false);

/**
 * In the background, a while after the start: what recognition needs on this phone (in the app's
 * language) is kept, so it later works without internet. Not without internet, not with the
 * phone's data saving on, and not before the app itself works offline. True when it downloaded.
 */
export async function prefetchOcr(o: {
  base: string;
  lang: Lang;
  online: boolean;
  saveData: boolean;
  controlled: boolean;
  simd?: () => Promise<boolean>;
  status?: (files: string[]) => Promise<{ missing: string[] }>;
  download?: (files: string[], onProgress: (done: number, total: number) => void) => Promise<void>;
}): Promise<boolean> {
  if (!o.online || o.saveData || !o.controlled) return false;
  try {
    const files = offlineFiles(o.base, o.lang, await (o.simd ?? hasSimd)());
    const { missing } = await (o.status ?? offlineStatus)(files);
    if (!missing.length) return false;
    await (o.download ?? downloadOffline)(files, () => {});
    return true;
  } catch {
    return false; // tried again at the next start
  }
}
