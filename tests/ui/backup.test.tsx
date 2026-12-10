import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docMeta, fakeDeps, memoryLibrary, source } from './fixtures';
import type { StoredSession } from '../../src/storage/session';
import { writeBackup } from '../../src/storage/backup';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

const stored: StoredSession = {
  doc: {
    pages: [
      {
        id: 'n1',
        source: { kind: 'pdf', fileId: source.id, pageIndex: 0, baseRotation: 0, hasTextLayer: true },
        rotation: 0,
        skewDeg: 0,
        flags: [],
        autoRotation: null,
        analyzed: true,
      },
    ],
  },
  sources: [source],
};

describe('Ustawienia → Kopia zapasowa', () => {
  it('"Zapisz kopię" downloads one .duckfix file with the documents, and says how many', async () => {
    const { library } = memoryLibrary([{ meta: docMeta('a', 'Umowa', 1), s: stored }]);
    const deps = fakeDeps({ library, shareFirst: false });
    render(<App store={createAppStore(deps)} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    const settings = screen.getByRole('dialog', { name: strings.settings });
    expect(within(settings).getByText(strings.backupTitle)).toBeTruthy();
    fireEvent.click(within(settings).getByRole('button', { name: strings.backupSave }));
    await waitFor(() => expect(deps.download).toHaveBeenCalledTimes(1));
    const file = vi.mocked(deps.download).mock.calls[0][0];
    expect(file.name).toMatch(/^DuckFix kopia \d{4}-\d{2}-\d{2}\.duckfix$/);
    // the result is said right there, in the settings (the start screen has no notes)
    expect(within(settings).getByRole('status', { name: strings.backupTitle }).textContent).toContain(strings.backupSavedTitle);
  });

  /** Settings open, "Zapisz kopię" tapped, on a phone that saves through the share menu. */
  const iPhone = (share: () => Promise<'shared' | 'cancelled' | 'downloaded'>, over = {}) => {
    const { library } = memoryLibrary([{ meta: docMeta('a', 'Umowa', 1), s: stored }]);
    const storage = new Map<string, string>();
    const deps = fakeDeps({
      library,
      shareFirst: true,
      share: vi.fn(share) as never,
      storage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) },
      ...over,
    });
    render(<App store={createAppStore(deps)} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    const settings = screen.getByRole('dialog', { name: strings.settings });
    fireEvent.click(within(settings).getByRole('button', { name: strings.backupSave }));
    const note = () => within(settings).getByRole('status', { name: strings.backupTitle });
    return { deps, settings, note, storage };
  };

  it('an iPhone: the backup is made "ready to save", not "saved", until it went somewhere through the share menu', async () => {
    const { deps, settings, note, storage } = iPhone(async () => 'shared');
    const save = await within(settings).findByRole('button', { name: strings.backupSaveFile });
    expect(note().textContent).toContain(strings.backupReadyTitle);
    expect(note().textContent).not.toContain(strings.backupSavedTitle);
    expect(storage.has('duckfix-last-backup')).toBe(false); // nothing saved yet
    expect(deps.download).not.toHaveBeenCalled();
    fireEvent.click(save);
    await waitFor(() => expect(note().textContent).toContain(strings.backupSavedTitle));
    expect(deps.share).toHaveBeenCalledTimes(1);
    expect(storage.has('duckfix-last-backup')).toBe(true);
  });

  it('an iPhone: the share menu closed without saving keeps "ready to save" (and its button)', async () => {
    const { settings, note, storage } = iPhone(async () => 'cancelled');
    fireEvent.click(await within(settings).findByRole('button', { name: strings.backupSaveFile }));
    await new Promise((r) => setTimeout(r, 20));
    expect(note().textContent).toContain(strings.backupReadyTitle);
    expect(within(settings).getByRole('button', { name: strings.backupSaveFile })).toBeTruthy();
    expect(storage.has('duckfix-last-backup')).toBe(false);
  });

  it('a downloaded backup is reported saved even when its date cannot be remembered', async () => {
    const { library } = memoryLibrary([{ meta: docMeta('a', 'Umowa', 1), s: stored }]);
    const deps = fakeDeps({
      library,
      shareFirst: false,
      storage: {
        getItem: () => null,
        setItem: (k: string) => {
          if (k === 'duckfix-last-backup') throw new DOMException('full', 'QuotaExceededError');
        },
      },
    });
    render(<App store={createAppStore(deps)} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    const settings = screen.getByRole('dialog', { name: strings.settings });
    fireEvent.click(within(settings).getByRole('button', { name: strings.backupSave }));
    await waitFor(() => expect(deps.download).toHaveBeenCalledTimes(1));
    const note = within(settings).getByRole('status', { name: strings.backupTitle });
    expect(note.textContent).toContain(strings.backupSavedTitle);
    expect(note.textContent).not.toContain(strings.backupFailed);
  });

  it('"Wczytaj kopię" lets you pick the file', () => {
    render(<App store={createAppStore(fakeDeps({ library: memoryLibrary().library }))} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    const settings = screen.getByRole('dialog', { name: strings.settings });
    const pick = within(settings).getByLabelText(strings.backupLoad) as HTMLInputElement;
    expect(pick.type).toBe('file');
  });

  /** A .duckfix file with no documents and these settings. */
  const backupFile = (settings: Record<string, string>) =>
    new File([writeBackup({ version: 1, created: 1, docs: [], folders: [], settings })], 'kopia.duckfix');

  it('loaded settings work at once: "Wykrywaj puste strony" off in the backup is off right away (no reload)', async () => {
    const storage = new Map<string, string>();
    const applySettings = vi.fn();
    const deps = fakeDeps({
      library: memoryLibrary().library,
      applySettings,
      storage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) },
    });
    const store = createAppStore(deps);
    render(<App store={store} />);
    expect(store.getState().detectBlank).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    await store.loadBackup(backupFile({ 'wduck.detectBlank': '0' }));
    expect(store.getState().detectBlank).toBe(false);
    expect(applySettings).toHaveBeenCalledTimes(1); // the look and language too
    const settings = screen.getByRole('dialog', { name: strings.settings });
    await waitFor(() =>
      expect((within(settings).getByRole('checkbox', { name: strings.detectBlank }) as HTMLInputElement).checked).toBe(false),
    );
  });

  it('signatures refused by full storage: the note says the backup was loaded only in part, and what is missing', async () => {
    const deps = fakeDeps({
      library: memoryLibrary().library,
      storage: {
        getItem: () => null,
        setItem: (k: string) => {
          if (k === 'duckfix-signatures') throw new DOMException('full', 'QuotaExceededError');
        },
      },
    });
    const store = createAppStore(deps);
    render(<App store={store} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    await store.loadBackup(
      backupFile({ 'duckfix-signatures': JSON.stringify([{ id: 's1', kind: 'signature', src: 'data:image/png;base64,AA', aspect: 3 }]) }),
    );
    const note = within(screen.getByRole('dialog', { name: strings.settings })).getByRole('status', { name: strings.backupTitle });
    await waitFor(() => expect(note.textContent).toContain(strings.backupPartialTitle));
    expect(note.textContent).toContain(strings.backupPartWhat.signatures);
  });
});
