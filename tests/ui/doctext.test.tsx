import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

import { App } from '../../src/ui/App';
import { createAppStore, type StoreDeps } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import type { Page } from '../../src/model/document';
import { docWithFlags, fakeDeps, source } from './fixtures';

const byPage: Record<string, string> = { p1: 'Umowa najmu', p2: '', p3: 'Podpisy stron' };

function setup(over: Partial<StoreDeps> = {}) {
  const deps = fakeDeps({
    pageText: vi.fn(async (p: Page) => byPage[p.id] ?? ''),
    copyText: vi.fn(async () => {}),
    download: vi.fn(),
    share: vi.fn(async () => 'shared' as const),
    ...over,
  });
  const store = createAppStore(deps);
  store.load(docWithFlags(3), [source]);
  render(<App store={store} />);
  fireEvent.click(screen.getByRole('button', { name: strings.moreDoc }));
  fireEvent.click(screen.getByRole('button', { name: strings.docTextMenu }));
  return { deps, store, sheet: screen.getByRole('dialog', { name: strings.docTextTitle }) };
}
const box = async (sheet: HTMLElement) =>
  (await within(sheet).findByRole('textbox', { name: strings.docTextTitle })) as HTMLTextAreaElement;

describe('Tekst całego dokumentu', () => {
  it('reads every page and puts the texts together, each under its page; empty pages are left out', async () => {
    const { sheet, deps } = setup();
    expect((await box(sheet)).value).toBe(`${strings.docTextPageMark(1)}\nUmowa najmu\n\n${strings.docTextPageMark(3)}\nPodpisy stron`);
    expect(deps.pageText).toHaveBeenCalledTimes(3);
    expect(within(sheet).getByText(strings.docTextSummary(2, 4))).toBeTruthy();
  });

  it('without page marks: just the texts', async () => {
    const { sheet } = setup();
    await box(sheet);
    fireEvent.click(within(sheet).getByRole('checkbox', { name: strings.docTextMarks }));
    expect((await box(sheet)).value).toBe('Umowa najmu\n\nPodpisy stron');
  });

  it('Kopiuj puts it all on the clipboard', async () => {
    const { sheet, deps } = setup();
    const text = (await box(sheet)).value;
    fireEvent.click(within(sheet).getByRole('button', { name: strings.copy }));
    await waitFor(() => expect(deps.copyText).toHaveBeenCalledWith(text));
    expect(await within(sheet).findByRole('button', { name: strings.copied })).toBeTruthy();
  });

  it('"Zapisz .txt" saves a text file named like the document', async () => {
    const { sheet, deps, store } = setup({ shareFirst: false });
    const text = (await box(sheet)).value;
    fireEvent.click(within(sheet).getByRole('button', { name: strings.docTextSave }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    const file = vi.mocked(deps.download).mock.calls[0][0];
    expect(file.name).toBe(`${store.defaultFileName(true)}.txt`);
    expect(file.type).toMatch(/^text\/plain/);
    expect(await file.text()).toBe(text);
  });

  it('on iPhone "Zapisz .txt" goes through the share sheet (a download would be lost there)', async () => {
    const { sheet, deps } = setup({ shareFirst: true });
    await box(sheet);
    fireEvent.click(within(sheet).getByRole('button', { name: strings.docTextSave }));
    await waitFor(() => expect(deps.share).toHaveBeenCalled());
    expect(deps.download).not.toHaveBeenCalled();
  });

  it('Udostępnij is there where the phone shares files, and sends the text file', async () => {
    const { sheet, deps } = setup({ canShareFiles: true });
    await box(sheet);
    fireEvent.click(within(sheet).getByRole('button', { name: strings.docTextShare }));
    await waitFor(() => expect(deps.share).toHaveBeenCalled());
    expect((vi.mocked(deps.share).mock.calls[0][0] as File).name).toMatch(/\.txt$/);
  });

  it('while reading it says which page it is on', async () => {
    const { sheet } = setup({ pageText: vi.fn(() => new Promise<string>(() => {})) });
    expect(await within(sheet).findByText(strings.docTextReading(1, 3))).toBeTruthy();
  });

  it('a document without any text says so', async () => {
    const { sheet } = setup({ pageText: vi.fn(async () => '  ') });
    expect(await within(sheet).findByText(strings.docTextNone)).toBeTruthy();
  });
});
