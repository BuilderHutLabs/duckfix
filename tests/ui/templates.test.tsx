import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { BLANK } from '../../src/edit/templates';
import { fakeDeps } from './fixtures';

beforeEach(() => localStorage.clear());

const openTemplates = () => {
  fireEvent.click(screen.getByRole('button', { name: strings.toolCreate }));
  fireEvent.click(screen.getByRole('button', { name: new RegExp(strings.newFromTemplate) }));
};

describe('"Z szablonu"', () => {
  it('Upoważnienie: fill in, pick "Do czego" from the list, and the PDF page carries the text; an empty ID number leaves dots', async () => {
    const store = createAppStore(fakeDeps());
    render(<App store={store} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Upoważnienie/ }));
    const form = screen.getByRole('dialog', { name: 'Upoważnienie' });
    fireEvent.change(within(form).getByLabelText(/Ja \(imię i nazwisko\)/), { target: { value: 'Jan Kowalski' } });
    fireEvent.change(within(form).getByLabelText(/^Upoważniam/), { target: { value: 'Annę Nowak' } });
    fireEvent.change(within(form).getByLabelText(/Miejscowość/), { target: { value: 'Kraków' } });
    // the arrow on the right of "Do czego" opens the ready answers
    fireEvent.click(within(form).getByRole('button', { name: strings.templateSuggest }));
    fireEvent.click(within(form).getByRole('option', { name: 'odbioru paczki' }));
    expect((within(form).getByLabelText(/Do czego/) as HTMLInputElement).value).toBe('odbioru paczki');
    // the page above changes as it is filled in
    expect(form.querySelector('.tpl-page')!.textContent).toContain('upoważniam Annę Nowak');
    await act(async () => fireEvent.click(within(form).getByRole('button', { name: strings.textDocCreate })));
    await waitFor(() => expect(store.getState().phase).not.toBe('home'));
    const marks = store.getState().doc.pages[0].marks ?? [];
    // lines are wrapped on the page: compare the words, not the line breaks
    const all = marks
      .map((m) => (m.kind === 'text' ? m.text : ''))
      .join('\n')
      .replace(/\s+/g, ' ');
    expect(all).toContain('UPOWAŻNIENIE');
    expect(all).toContain('Jan Kowalski');
    expect(all).toContain('do odbioru paczki w moim imieniu');
    expect(all).toContain(`dowodem osobistym nr ${BLANK.slice(0, 20)}`);
  });

  it('my own data is filled in the next time, quietly (no badges)', async () => {
    const store = createAppStore(fakeDeps());
    const { unmount } = render(<App store={store} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Oświadczenie/ }));
    fireEvent.change(screen.getByLabelText(/Ja \(imię i nazwisko\)/), { target: { value: 'Jan Kowalski' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: strings.textDocCreate })));
    unmount();
    render(<App store={createAppStore(fakeDeps())} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Pełnomocnictwo/ }));
    expect((screen.getByLabelText(/Ja \(imię i nazwisko\)/) as HTMLInputElement).value).toBe('Jan Kowalski');
    expect(screen.queryByText(/zapamięt/i)).toBeNull();
  });

  it('ready answers under the arrow only in Upoważnienie, Zgoda rodzica and Wniosek o urlop', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    openTemplates();
    const arrows = (name: string) => {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }));
      const n = screen.queryAllByRole('button', { name: strings.templateSuggest }).length;
      fireEvent.click(screen.getByRole('button', { name: new RegExp(strings.templatesTitle) }));
      return n;
    };
    expect(arrows('Upoważnienie')).toBe(1);
    expect(arrows('Zgoda rodzica')).toBe(1);
    expect(arrows('Wniosek o urlop')).toBe(1);
    expect(arrows('Pełnomocnictwo')).toBe(0);
    expect(arrows('Wypowiedzenie umowy')).toBe(0);
    expect(arrows('Oświadczenie')).toBe(0);
    expect(arrows('Potwierdzenie odbioru')).toBe(0);
  });

  it('"Pomiń" on an optional field takes it off the page; "Przywróć" brings the dots back', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Upoważnienie/ }));
    const form = screen.getByRole('dialog', { name: 'Upoważnienie' });
    const page = () => form.querySelector('.tpl-page')!.textContent!;
    expect(page()).toContain('legitymującą/ego się dowodem osobistym nr');
    fireEvent.click(within(form).getByRole('button', { name: `${strings.templateSkip}: Numer dowodu tej osoby` }));
    expect(page()).not.toContain('legitymującą/ego się dowodem osobistym nr');
    expect(within(form).queryByRole('textbox', { name: /Numer dowodu tej osoby/ })).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: `${strings.templateUnskip}: Numer dowodu tej osoby` }));
    expect(page()).toContain('legitymującą/ego się dowodem osobistym nr');
  });

  it('"Pomiń": what was typed in a skipped own field stays in this letter only; emptying a field forgets it', async () => {
    const store = createAppStore(fakeDeps());
    const { unmount } = render(<App store={store} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Upoważnienie/ }));
    let form = screen.getByRole('dialog', { name: 'Upoważnienie' });
    fireEvent.change(within(form).getByRole('textbox', { name: /^Mój numer dowodu/ }), { target: { value: 'TEST 000001' } });
    fireEvent.click(within(form).getByRole('button', { name: `${strings.templateSkip}: Mój numer dowodu` }));
    await act(async () => fireEvent.click(within(form).getByRole('button', { name: strings.textDocCreate })));
    unmount();
    const second = render(<App store={createAppStore(fakeDeps())} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Pełnomocnictwo/ }));
    form = screen.getByRole('dialog', { name: 'Pełnomocnictwo' });
    const id = () =>
      within(document.querySelector('.tpl-sheet') as HTMLElement).getByRole('textbox', { name: /^Mój numer dowodu/ }) as HTMLInputElement;
    expect(id().value).toBe('');
    // remembered on purpose, then emptied: forgotten
    fireEvent.change(id(), { target: { value: 'TEST 000002' } });
    await act(async () => fireEvent.click(within(form).getByRole('button', { name: strings.textDocCreate })));
    second.unmount();
    const third = render(<App store={createAppStore(fakeDeps())} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Upoważnienie/ }));
    expect(id().value).toBe('TEST 000002');
    fireEvent.change(id(), { target: { value: '' } });
    await act(async () =>
      fireEvent.click(within(document.querySelector('.tpl-sheet') as HTMLElement).getByRole('button', { name: strings.textDocCreate })),
    );
    third.unmount();
    render(<App store={createAppStore(fakeDeps())} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Upoważnienie/ }));
    expect(id().value).toBe('');
  });

  it('Escape with the ready answers open closes only them; the form and what was typed stay', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Upoważnienie/ }));
    const form = screen.getByRole('dialog', { name: 'Upoważnienie' });
    fireEvent.change(within(form).getByLabelText(/^Upoważniam/), { target: { value: 'Annę Nowak' } });
    const arrow = within(form).getByRole('button', { name: strings.templateSuggest });
    fireEvent.click(arrow);
    expect(within(form).getAllByRole('option')).toHaveLength(12);
    fireEvent.keyDown(arrow, { key: 'Escape' });
    expect(within(form).queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: 'Upoważnienie' })).toBeTruthy();
    expect((within(form).getByLabelText(/^Upoważniam/) as HTMLInputElement).value).toBe('Annę Nowak');
    expect(document.activeElement).toBe(within(form).getByLabelText(/Do czego/));
    // a second Escape closes the form as before
    fireEvent.keyDown(within(form).getByLabelText(/Do czego/), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Upoważnienie' })).toBeNull();
  });

  it('a letter longer than one page: the preview shows its pages as the PDF will have them, signatures on the last', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    openTemplates();
    fireEvent.click(screen.getByRole('button', { name: /^Potwierdzenie odbioru/ }));
    const form = screen.getByRole('dialog', { name: 'Potwierdzenie odbioru' });
    const items = Array.from({ length: 75 }, (_, i) => `Pozycja ${i + 1}`).join('\n');
    fireEvent.change(within(form).getByLabelText(/^Co \(/), { target: { value: items } });
    const pages = [...form.querySelectorAll('.tpl-laid')];
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.at(-1)!.textContent).toContain(strings.templatePageOf(pages.length, pages.length));
    expect(pages.at(-1)!.textContent).toContain('Pozycja 75');
    expect(pages.at(-1)!.textContent).toContain('odbierający');
    expect(pages[0].textContent).not.toContain('odbierający');
  });

  it('the list can be searched', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    openTemplates();
    fireEvent.change(screen.getByRole('searchbox', { name: strings.templateSearch }), { target: { value: 'silownia' } });
    expect(screen.getByRole('button', { name: /^Wypowiedzenie umowy/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Upoważnienie/ })).toBeNull();
  });
});
