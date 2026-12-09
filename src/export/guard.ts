/**
 * Waits for `p`, but stops waiting when `signal` is aborted ("Anuluj": an AbortError) or after `ms`
 * (a TimeoutError). For work that may never answer, such as OCR whose language files cannot load.
 * The work itself is not stopped: the caller drops it (or ends it, e.g. terminates the worker).
 */
export function guard<T>(p: Promise<T>, signal?: AbortSignal, ms?: number): Promise<T> {
  if (signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onAbort = () => finish(() => reject(new DOMException('Aborted', 'AbortError')));
    const finish = (then: () => void) => {
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      then();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    if (ms !== undefined) timer = setTimeout(() => finish(() => reject(new DOMException('Timed out', 'TimeoutError'))), ms);
    p.then(
      (v) => finish(() => resolve(v)),
      (e) => finish(() => reject(e)),
    );
  });
}

export const isAbort = (e: unknown): boolean => (e as { name?: string } | null)?.name === 'AbortError';
