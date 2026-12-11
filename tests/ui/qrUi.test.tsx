import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docWithFlags, fakeDeps, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));
// drawing the code needs a real canvas; the picture tells what it holds
vi.mock('../../src/edit/qrImage', () => ({
  qrImage: vi.fn((text: string) => {
    if (new TextEncoder().encode(text).length > 2300) throw new Error('code length overflow'); // past what one code holds
    return { src: `data:image/png;base64,${btoa(unescape(encodeURIComponent(text)))}`, aspect: 1 };
  }),
}));

const decode = (src: string) => decodeURIComponent(escape(atob(src.split(',')[1])));

function openQr() {
  const store = createAppStore(fakeDeps());
  store.load(docWithFlags(1), [source]);
  render(<App store={store} />);
  act(() => store.openPreview('p1'));
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000); // past the preview's ghost-click guard
  fireEvent.click(screen.getByRole('button', { name: strings.edit }));
  fireEvent.click(screen.getByRole('button', { name: strings.toolsMore }));
  fireEvent.click(screen.getByRole('button', { name: strings.qrTool }));
  return { store, sheet: screen.getByRole('dialog', { name: strings.qrTitle }) };
}

describe('Kod QR', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('link: typed, previewed, and put on the page as a square that can be moved (undoable)', () => {
    const { store, sheet } = openQr();
    const insert = within(sheet).getByRole('button', { name: strings.qrInsert }) as HTMLButtonElement;
    expect(insert.disabled).toBe(true);
    fireEvent.change(within(sheet).getByRole('textbox', { name: strings.qrText }), { target: { value: 'https://kaczka.pl' } });
    expect(within(sheet).getByRole('img', { name: strings.qrPreview })).toBeTruthy();
    fireEvent.click(insert);
    expect(screen.queryByRole('dialog', { name: strings.qrTitle })).toBeNull();
    const st = store.getState().doc.pages[0].stamps!;
    expect(st).toHaveLength(1);
    expect(decode(st[0].src)).toBe('https://kaczka.pl');
    act(() => store.undo());
    expect(store.getState().doc.pages[0].stamps ?? []).toHaveLength(0);
  });

  it('przelew: a wrong account says so; a good one makes the bank code; the recipient and account are remembered', () => {
    const { store, sheet } = openQr();
    fireEvent.click(within(sheet).getByRole('button', { name: strings.qrKindPay }));
    const field = (name: string) => within(sheet).getByRole('textbox', { name });
    fireEvent.change(field(strings.qrPayName), { target: { value: 'Kaczka' } });
    fireEvent.change(field(strings.qrPayAccount), { target: { value: '61 1090' } });
    expect(within(sheet).getByText(strings.qrBadAccount)).toBeTruthy();
    fireEvent.change(field(strings.qrPayAccount), { target: { value: '61 1090 1014 0000 0712 1981 2874' } });
    fireEvent.change(field(strings.qrPayAmount), { target: { value: '99,90' } });
    fireEvent.change(field(strings.qrPayTitle), { target: { value: 'FV 1' } });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.qrInsert }));
    expect(decode(store.getState().doc.pages[0].stamps![0].src)).toBe('|PL|61109010140000071219812874|009990|Kaczka|FV 1|||');
    // next time: the recipient and the account are filled in, the amount and title are not
    fireEvent.click(screen.getByRole('button', { name: strings.toolsMore }));
    fireEvent.click(screen.getByRole('button', { name: strings.qrTool }));
    const again = screen.getByRole('dialog', { name: strings.qrTitle });
    expect(within(again).getByRole('button', { name: strings.qrKindPay }).getAttribute('aria-pressed')).toBe('true');
    expect((within(again).getByRole('textbox', { name: strings.qrPayName }) as HTMLInputElement).value).toBe('Kaczka');
    expect((within(again).getByRole('textbox', { name: strings.qrPayAmount }) as HTMLInputElement).value).toBe('');
  });

  it('przelew: a long recipient or title shows its count and blocks the code; 26 zeros are a wrong account', () => {
    const { sheet } = openQr();
    fireEvent.click(within(sheet).getByRole('button', { name: strings.qrKindPay }));
    const field = (name: string) => within(sheet).getByRole('textbox', { name });
    const insert = within(sheet).getByRole('button', { name: strings.qrInsert }) as HTMLButtonElement;
    fireEvent.change(field(strings.qrPayName), { target: { value: 'Fundacja Pomocy Rodzinom QA' } });
    fireEvent.change(field(strings.qrPayAccount), { target: { value: '61 1090 1014 0000 0712 1981 2874' } });
    expect(sheet.textContent).toContain('27/20');
    expect(within(sheet).getByText(strings.qrTooLongField(20))).toBeTruthy();
    expect(insert.disabled).toBe(true);
    fireEvent.change(field(strings.qrPayName), { target: { value: 'Fundacja Pomocy' } });
    expect(insert.disabled).toBe(false);
    fireEvent.change(field(strings.qrPayTitle), { target: { value: 'Oplata za warsztaty szkolne grupa A numer 107' } });
    expect(within(sheet).getByText(strings.qrTooLongField(32))).toBeTruthy();
    expect(insert.disabled).toBe(true);
    fireEvent.change(field(strings.qrPayTitle), { target: { value: 'Warsztaty gr. A nr 107' } });
    fireEvent.change(field(strings.qrPayAccount), { target: { value: '0'.repeat(26) } });
    expect(within(sheet).getByText(strings.qrBadAccountSum)).toBeTruthy();
    expect(insert.disabled).toBe(true);
  });

  it('link: a text too long for one code says so (not "fill in"); shortened, the code comes back', () => {
    const { sheet } = openQr();
    fireEvent.click(within(sheet).getByRole('button', { name: strings.qrKindText }));
    const box = within(sheet).getByRole('textbox', { name: strings.qrText });
    const insert = within(sheet).getByRole('button', { name: strings.qrInsert }) as HTMLButtonElement;
    fireEvent.change(box, { target: { value: 'a'.repeat(2400) } });
    expect(within(sheet).getByRole('alert').textContent).toBe(strings.qrTooLongText);
    expect(within(sheet).queryByText(strings.qrFill)).toBeNull();
    expect(insert.disabled).toBe(true);
    fireEvent.change(box, { target: { value: 'Zażółć gęślą jaźń' } });
    expect(within(sheet).getByRole('img', { name: strings.qrPreview })).toBeTruthy();
    expect(insert.disabled).toBe(false);
  });

  it('a QR code on the page: its buttons say "kod QR", not "podpis"', () => {
    const { sheet } = openQr();
    fireEvent.change(within(sheet).getByRole('textbox', { name: strings.qrText }), { target: { value: 'https://kaczka.pl' } });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.qrInsert }));
    expect(screen.getByRole('button', { name: strings.rotateQr })).toBeTruthy();
    expect(screen.getByRole('button', { name: strings.removeQr })).toBeTruthy();
    expect(screen.queryByRole('button', { name: strings.rotateSignature })).toBeNull();
    expect(screen.queryByRole('button', { name: strings.removeSignature })).toBeNull();
  });

  it('wizytówka: a phone with an extension keeps it apart; a wrong phone says so and blocks', () => {
    const { store, sheet } = openQr();
    fireEvent.click(within(sheet).getByRole('button', { name: strings.qrKindCard }));
    fireEvent.change(within(sheet).getByRole('textbox', { name: strings.qrCardName }), { target: { value: 'Jan Kowalski' } });
    const phone = within(sheet).getByRole('textbox', { name: strings.qrCardPhone });
    fireEvent.change(phone, { target: { value: 'dzwoń po 16' } });
    expect(within(sheet).getByText(strings.qrBadPhone)).toBeTruthy();
    expect((within(sheet).getByRole('button', { name: strings.qrInsert }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(phone, { target: { value: '22 123 45 67 wew. 89' } });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.qrInsert }));
    expect(decode(store.getState().doc.pages[0].stamps![0].src)).toContain('TEL:221234567,89');
  });

  it('wizytówka: name and phone make a contact card', () => {
    const { store, sheet } = openQr();
    fireEvent.click(within(sheet).getByRole('button', { name: strings.qrKindCard }));
    fireEvent.change(within(sheet).getByRole('textbox', { name: strings.qrCardName }), { target: { value: 'Jan Kowalski' } });
    fireEvent.change(within(sheet).getByRole('textbox', { name: strings.qrCardPhone }), { target: { value: '600 100 200' } });
    fireEvent.click(within(sheet).getByRole('button', { name: strings.qrInsert }));
    expect(decode(store.getState().doc.pages[0].stamps![0].src)).toContain('FN:Jan Kowalski');
  });
});
