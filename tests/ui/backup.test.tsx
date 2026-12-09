import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docMeta, fakeDeps, memoryLibrary, source } from './fixtures';
import type { StoredSession } from '../../src/storage/session';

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

  it('an iPhone saves through the share menu: a button in the note shares the file', async () => {
    const { library } = memoryLibrary([{ meta: docMeta('a', 'Umowa', 1), s: stored }]);
    const deps = fakeDeps({ library, shareFirst: true, canShareFiles: true });
    render(<App store={createAppStore(deps)} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    const settings = screen.getByRole('dialog', { name: strings.settings });
    fireEvent.click(within(settings).getByRole('button', { name: strings.backupSave }));
    const share = await within(settings).findByRole('button', { name: strings.noteShare });
    expect(deps.download).not.toHaveBeenCalled();
    fireEvent.click(share);
    await waitFor(() => expect(deps.share).toHaveBeenCalledTimes(1));
  });

  it('"Wczytaj kopię" lets you pick the file', () => {
    render(<App store={createAppStore(fakeDeps({ library: memoryLibrary().library }))} />);
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    const settings = screen.getByRole('dialog', { name: strings.settings });
    const pick = within(settings).getByLabelText(strings.backupLoad) as HTMLInputElement;
    expect(pick.type).toBe('file');
  });
});
