import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

import { App } from '../../src/ui/App';
import { HOME_TOOLS } from '../../src/ui/Home';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { fakeDeps, page, source } from './fixtures';

async function openFor(tool: 'number' | 'text') {
  const importFiles = vi.fn(async () => ({ sources: [source], pages: [page('p1'), page('p2')] }));
  const store = createAppStore(fakeDeps({ importFiles: importFiles as never, pageText: vi.fn(async () => 'Tekst') }));
  render(<App store={store} />);
  await act(() => store.open([new File(['x'], 'skan.pdf')], tool));
  return store;
}

describe('Numeruj strony and PDF na tekst on the start screen', () => {
  it('both tiles come right after Podziel', () => {
    expect(HOME_TOOLS.slice(3, 6)).toEqual(['split', 'number', 'text']);
    render(<App store={createAppStore(fakeDeps())} />);
    const row = document.querySelector('.tool-row') as HTMLElement;
    expect(within(row).getByRole('button', { name: strings.toolNumber })).toBeTruthy();
    expect(within(row).getByRole('button', { name: strings.toolText })).toBeTruthy();
  });

  it('Numeruj strony: the file opens with "Numeracja i stopka" ready', async () => {
    const store = await openFor('number');
    const sheet = screen.getByRole('dialog', { name: strings.footerTitle });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerAdd(2) }));
    expect(store.getState().doc.footer).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: strings.footerTitle })).toBeNull();
  });

  it('PDF na tekst: the file opens and its text is read at once', async () => {
    await openFor('text');
    const sheet = screen.getByRole('dialog', { name: strings.docTextTitle });
    expect(((await within(sheet).findByRole('textbox')) as HTMLTextAreaElement).value).toContain('Tekst');
  });
});
