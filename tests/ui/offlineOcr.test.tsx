import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { fakeDeps } from './fixtures';
import { formatSize } from '../../src/i18n';

function stubCaches(have: (url: string) => boolean) {
  const kept = new Set<string>();
  vi.stubGlobal('caches', {
    match: vi.fn(async (url: string) => (have(url) || kept.has(url) ? new Response('x') : undefined)),
    open: vi.fn(async () => ({ put: vi.fn(async (url: string) => void kept.add(url)) })),
  });
  const fetchFn = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === 'HEAD' ? new Response(null, { headers: { 'content-length': '2000000' } }) : new Response('data'),
  );
  vi.stubGlobal('fetch', fetchFn);
  return fetchFn;
}
const openSettings = () => {
  render(<App store={createAppStore(fakeDeps())} />);
  fireEvent.click(screen.getByRole('button', { name: strings.settings }));
  return screen.getByRole('group', { name: strings.offlineOcr });
};

describe('Rozpoznawanie tekstu bez internetu', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('everything already on the phone: says it works on a plane', async () => {
    stubCaches(() => true);
    const row = openSettings();
    expect(await within(row).findByText(strings.offlineReady)).toBeTruthy();
    expect(within(row).queryByRole('button', { name: strings.offlineDownload })).toBeNull();
  });

  it('something missing: how much, and "Pobierz" gets it; then it is ready', async () => {
    const fetchFn = stubCaches((url) => !url.endsWith('pol.traineddata'));
    const row = openSettings();
    expect(await within(row).findByText(strings.offlineMissing(formatSize(2_000_000)))).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: strings.offlineDownload }));
    expect(await within(row).findByText(strings.offlineReady)).toBeTruthy();
    expect(fetchFn.mock.calls.some(([u, init]) => u.endsWith('pol.traineddata') && init?.method !== 'HEAD')).toBe(true);
  });

  it('a failed download says so and offers to try again', async () => {
    stubCaches((url) => !url.endsWith('pol.traineddata'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 500 })),
    );
    const row = openSettings();
    fireEvent.click(await within(row).findByRole('button', { name: strings.offlineDownload }));
    await waitFor(() => expect(within(row).getByText(strings.offlineFailed)).toBeTruthy());
    expect(within(row).getByRole('button', { name: strings.offlineRetry })).toBeTruthy();
  });
});
