import { fireEvent, render, screen, within } from '@testing-library/react';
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
import { createAppStore, type AppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import type { Mark } from '../../src/model/document';
import { docWithFlags, fakeDeps, source } from './fixtures';

function setup(deps = fakeDeps()): AppStore {
  const store = createAppStore(deps);
  store.load(docWithFlags(3), [source]);
  render(<App store={store} />);
  return store;
}
const openSheet = () => {
  fireEvent.click(screen.getByRole('button', { name: strings.moreDoc }));
  fireEvent.click(screen.getByRole('button', { name: strings.footerMenu }));
  return screen.getByRole('dialog', { name: strings.footerTitle });
};
const tab = (sheet: HTMLElement, name: string) => fireEvent.click(within(sheet).getByRole('tab', { name }));
const texts = (marks: Mark[] | undefined) => (marks ?? []).flatMap((m) => (m.kind === 'text' ? [m.text] : []));

describe('Numeracja i stopka', () => {
  it('opens from ⋯ with the full number ready; "Dodaj" numbers every page (one undo step)', () => {
    const store = setup();
    const sheet = openSheet();
    expect(within(sheet).getByRole('button', { name: /Pełny/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerAdd(3) }));
    expect(store.getState().doc.footer?.items).toEqual({ bc: { kind: 'number', format: 'pageOfT' } });
    expect(screen.queryByRole('dialog', { name: strings.footerTitle })).toBeNull();
    store.undo();
    expect(store.getState().doc.footer).toBeUndefined();
  });

  it("a ready style fills the places: Pismo puts today's date on the left and the number on the right", () => {
    const store = setup();
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /Pismo/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerAdd(3) }));
    const items = store.getState().doc.footer!.items;
    expect(items.br).toEqual({ kind: 'number', format: 'nt' });
    expect(items.bl?.kind).toBe('text');
  });

  it('Numer: another look and another place for the number', () => {
    const store = setup();
    const sheet = openSheet();
    tab(sheet, strings.footerTabs.number);
    fireEvent.click(within(sheet).getByRole('button', { name: '2 / 3' }));
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerSlots.tr }));
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerAdd(3) }));
    expect(store.getState().doc.footer!.items).toEqual({ tr: { kind: 'number', format: 'nt' } });
  });

  it('a tap on an empty place on the page opens Napisy for it: what is typed goes there', () => {
    const store = setup();
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerSlotEmpty(strings.footerSlots.bl) }));
    expect(within(sheet).getByRole('tab', { name: strings.footerTabs.texts }).getAttribute('aria-selected')).toBe('true');
    fireEvent.change(within(sheet).getByRole('textbox', { name: strings.footerSlots.bl }), { target: { value: 'Załącznik nr 2' } });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerAdd(3) }));
    expect(store.getState().doc.footer!.items.bl).toEqual({ kind: 'text', text: 'Załącznik nr 2' });
  });

  it('Strony: start from another number and leave the first page without one', () => {
    const store = setup();
    const sheet = openSheet();
    tab(sheet, strings.footerTabs.pages);
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerMore }));
    fireEvent.click(within(sheet).getByRole('checkbox', { name: strings.footerSkipFirst }));
    // the first page gets no number: the button counts the 2 that do
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerAdd(2) }));
    expect(store.getState().doc.footer).toMatchObject({ start: 2, skipFirst: true });
  });

  it('one page with "Bez numeru na pierwszej stronie": nothing would get it, so it cannot be added, and the sheet says why', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    const sheet = openSheet();
    tab(sheet, strings.footerTabs.pages);
    const more = within(sheet).queryByRole('button', { name: strings.footerMore });
    if (more) fireEvent.click(more);
    fireEvent.click(within(sheet).getByRole('checkbox', { name: strings.footerSkipFirst }));
    expect((within(sheet).getByRole('button', { name: strings.footerAdd(0) }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(sheet).getByText(strings.footerNoneSkipped)).toBeTruthy();
  });

  it('Strony: "Tylko wybrane strony" shows the pages to tick; only the ticked ones get numbers', () => {
    const store = setup();
    const sheet = openSheet();
    tab(sheet, strings.footerTabs.pages);
    fireEvent.click(within(sheet).getByRole('checkbox', { name: strings.footerOnlySome }));
    // every page ticked to start with; the "first page" switch is not needed then
    const chip = (n: number) => within(sheet).getByRole('button', { name: strings.page(n) });
    expect([1, 2, 3].map((n) => chip(n).getAttribute('aria-pressed'))).toEqual(['true', 'true', 'true']);
    expect(within(sheet).queryByRole('checkbox', { name: strings.footerSkipFirst })).toBeNull();
    fireEvent.click(chip(1));
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerAdd(2) }));
    expect(store.getState().doc.footer?.pages).toEqual(['p2', 'p3']);
  });

  it('opened again it shows what is set; "Usuń numerację" takes it away', () => {
    const store = setup();
    fireEvent.click(within(openSheet()).getByRole('button', { name: strings.footerAdd(3) }));
    const sheet = openSheet();
    expect(within(sheet).getByRole('button', { name: strings.footerSave })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: strings.footerRemove }));
    expect(store.getState().doc.footer).toBeUndefined();
  });

  it('the saved file has the numbers on its pages, counted in the whole document', async () => {
    const deps = fakeDeps();
    const store = setup(deps);
    store.setFooter({ items: { bc: { kind: 'number', format: 'nt' } }, font: 'sans', size: 2, color: 'gray', start: 1, skipFirst: false });
    await store.export();
    const saved = vi.mocked(deps.exportPdf).mock.calls[0][0];
    expect(saved.pages.map((p) => texts(p.marks))).toEqual([['1 / 3'], ['2 / 3'], ['3 / 3']]);
    // the document itself keeps no copies of the numbers
    expect(store.getState().doc.pages.every((p) => !p.marks?.length)).toBe(true);
  });

  it('moving pages renumbers them', async () => {
    const deps = fakeDeps();
    const store = setup(deps);
    store.setFooter({ items: { bc: { kind: 'number', format: 'n' } }, font: 'sans', size: 2, color: 'gray', start: 1, skipFirst: false });
    const ids = store.getState().doc.pages.map((p) => p.id);
    store.reorderPages([ids[2], ids[0], ids[1]]);
    store.remove([ids[0]]);
    await store.export();
    const saved = vi.mocked(deps.exportPdf).mock.calls[0][0];
    expect(saved.pages.map((p) => [p.id, texts(p.marks)[0]])).toEqual([
      [ids[2], '1'],
      [ids[1], '2'],
    ]);
  });
});
