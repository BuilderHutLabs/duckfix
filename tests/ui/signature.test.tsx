import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { addSignature, loadSignatures, removeSignature } from '../../src/signature/storage';
import { addStamp, moveStamp, removeStamp } from '../../src/model/document';
import { docWithFlags, fakeDeps, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

const SIG = { src: 'data:image/png;base64,AAAA', aspect: 4 };

describe('signature', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('several signatures and initials are remembered on the phone, newest first, and can be removed', () => {
    expect(loadSignatures()).toEqual([]);
    const a = addSignature(SIG, 'signature');
    const b = addSignature({ src: 'data:image/png;base64,BBBB', aspect: 1.5 }, 'initials');
    expect(loadSignatures().map((x) => [x.id, x.kind])).toEqual([
      [b.id, 'initials'],
      [a.id, 'signature'],
    ]);
    removeSignature(a.id);
    expect(loadSignatures().map((x) => x.id)).toEqual([b.id]);
  });

  it('the one signature saved by an earlier version is kept', () => {
    localStorage.setItem('duckfix-signature', JSON.stringify(SIG));
    expect(loadSignatures()).toEqual([expect.objectContaining({ ...SIG, kind: 'signature' })]);
  });

  it('model: add, move and remove a signature on a page', () => {
    let doc = addStamp(docWithFlags(1), 'p1', { id: 's1', src: SIG.src, x: 0.1, y: 0.2, w: 0.3, h: 0.05 });
    expect(doc.pages[0].stamps).toHaveLength(1);
    doc = moveStamp(doc, 'p1', 's1', { x: 0.5, y: 0.6, w: 0.4, h: 0.06 });
    expect(doc.pages[0].stamps![0]).toMatchObject({ x: 0.5, y: 0.6, w: 0.4, h: 0.06 });
    doc = removeStamp(doc, 'p1', 's1');
    expect(doc.pages[0].stamps).toEqual([]);
  });

  it('Edytuj → "Podpisz" in the page preview: no signature yet opens the signature sheet (draw or scan)', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    // the preview ignores taps in its first 0.4 s (ghost click of the hold that opened it)
    const later = Date.now() + 1000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    fireEvent.click(screen.getByRole('button', { name: strings.edit })); // Podpisz is one of the Edytuj tools
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    expect(screen.getByRole('dialog', { name: strings.signatureTitle })).toBeTruthy();
    expect(screen.getByRole('button', { name: strings.signatureDraw })).toBeTruthy();
    expect(screen.getByRole('button', { name: strings.signatureScan })).toBeTruthy();
  });

  it('with a saved signature "Podpisz" shows your signatures; a tap places it on the page (undoable), and it can be removed', () => {
    addSignature(SIG, 'signature');
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    // the preview ignores taps in its first 0.4 s (ghost click of the hold that opened it)
    const later = Date.now() + 1000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    fireEvent.click(screen.getByRole('button', { name: strings.edit })); // Podpisz is one of the Edytuj tools
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    const picker = screen.getByRole('dialog', { name: strings.signaturesTitle });
    fireEvent.click(within(picker).getByRole('button', { name: strings.signatureLabel }));
    expect(screen.queryByRole('dialog', { name: strings.signaturesTitle })).toBeNull();
    const stamps = () => store.getState().doc.pages[0].stamps ?? [];
    expect(stamps()).toHaveLength(1);
    expect(stamps()[0].src).toBe(SIG.src);
    expect(within(screen.getByRole('dialog', { name: strings.preview(1) })).getByRole('img', { name: strings.signature })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.removeSignature }));
    expect(stamps()).toHaveLength(0);
    act(() => store.undo());
    expect(stamps()).toHaveLength(1);
  });

  /** The preview of page 1 in Edytuj, a signature saved, the town known. */
  const editWithSignature = () => {
    addSignature(SIG, 'signature');
    localStorage.setItem('duckfix-my-data', JSON.stringify({ city: 'Wrocław' }));
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000); // past the preview's ghost-tap guard
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    return store;
  };
  const today = () => new Date().toLocaleDateString('pl');

  it('"Dodaj miejscowość i datę" in Moje podpisy: the signature comes with "Wrocław, dnia …", one Cofnij takes both', async () => {
    const store = editWithSignature();
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    const picker = screen.getByRole('dialog', { name: strings.signaturesTitle });
    expect(within(picker).getByText(`Wrocław, dnia ${today()}`)).toBeTruthy();
    fireEvent.click(within(picker).getByRole('checkbox', { name: strings.signDateRow }));
    expect(localStorage.getItem('duckfix-sign-date')).toBe('1');
    fireEvent.click(within(picker).getByRole('button', { name: strings.signatureLabel }));
    const page = () => store.getState().doc.pages[0];
    await waitFor(() => expect(page().stamps ?? []).toHaveLength(1));
    expect(page().marks).toEqual([expect.objectContaining({ kind: 'text', text: `Wrocław, dnia ${today()}` })]);
    // no lines on this page: the signature low on the right, the date left of it
    const sig = page().stamps![0];
    expect(sig.x).toBeCloseTo(0.55);
    expect((page().marks![0] as { x: number }).x).toBeLessThan(sig.x);
    act(() => store.undo());
    expect(page().stamps ?? []).toHaveLength(0);
    expect(page().marks ?? []).toHaveLength(0);
  });

  it('the town can be changed there and is remembered (for "Miejscowość i data" too)', () => {
    editWithSignature();
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    fireEvent.click(screen.getByRole('button', { name: strings.signDateChange }));
    fireEvent.change(screen.getByRole('textbox', { name: strings.signDateCity }), { target: { value: 'Kraków' } });
    expect(screen.getByText(`Kraków, dnia ${today()}`)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('duckfix-my-data')!).city).toBe('Kraków');
  });

  it('switched off (as at first): a signature goes on alone', () => {
    const store = editWithSignature();
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    fireEvent.click(screen.getByRole('button', { name: strings.signatureLabel }));
    expect(store.getState().doc.pages[0].stamps).toHaveLength(1);
    expect(store.getState().doc.pages[0].marks ?? []).toHaveLength(0);
  });

  it('"Podpis z datą" in Szybko wstaw: one tap, both on the page', async () => {
    const store = editWithSignature();
    fireEvent.click(screen.getByRole('button', { name: strings.quickTitle }));
    fireEvent.click(screen.getByRole('button', { name: strings.quickSignDate }));
    await waitFor(() => expect(store.getState().doc.pages[0].stamps ?? []).toHaveLength(1));
    expect(store.getState().doc.pages[0].marks).toEqual([expect.objectContaining({ text: `Wrocław, dnia ${today()}` })]);
  });

  it('"Podpis z datą" says it is working while the page is read (a weak phone), and adds only once', async () => {
    addSignature(SIG, 'signature');
    localStorage.setItem('duckfix-my-data', JSON.stringify({ city: 'Wrocław' }));
    let read: (lines: never[]) => void = () => {};
    const store = createAppStore(fakeDeps({ pageLines: vi.fn(() => new Promise<never[]>((r) => (read = r))) }));
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.quickTitle }));
    fireEvent.click(screen.getByRole('button', { name: strings.quickSignDate }));
    expect(await screen.findByText(strings.signDateBusy)).toBeTruthy();
    // a second, impatient tap
    fireEvent.click(screen.getByRole('button', { name: strings.quickTitle }));
    fireEvent.click(screen.getByRole('button', { name: strings.quickSignDate }));
    await act(async () => read([]));
    await waitFor(() => expect(screen.queryByText(strings.signDateBusy)).toBeNull());
    expect(store.getState().doc.pages[0].stamps).toHaveLength(1);
  });

  it('a signed page shows its signature on the thumbnail', () => {
    const store = createAppStore(fakeDeps());
    const doc = addStamp(docWithFlags(2), 'p2', { id: 's1', src: SIG.src, x: 0.5, y: 0.8, w: 0.3, h: 0.07 });
    store.load(doc, [source]);
    render(<App store={store} />);
    expect(screen.getAllByRole('img', { name: strings.signature })).toHaveLength(1);
  });

  it('drawing: blue or black ink', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: strings.edit })); // Podpisz is one of the Edytuj tools
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    const blue = screen.getByRole('button', { name: strings.inkBlue });
    const black = screen.getByRole('button', { name: strings.inkBlack });
    expect(blue.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(black);
    expect(black.getAttribute('aria-pressed')).toBe('true');
  });

  it('drawing: a short tap counts as ink (a dot); "Cofnij" takes back only the last stroke', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    const sheet = screen.getByRole('dialog', { name: strings.signatureTitle });
    const pad = sheet.querySelector('canvas.signature-pad')!;
    const saveBtn = within(sheet).getByRole('button', { name: strings.signatureSave }) as HTMLButtonElement;
    const undoBtn = () => within(sheet).queryByRole('button', { name: strings.signatureUndo });
    expect(saveBtn.disabled).toBe(true);
    expect(undoBtn()).toBeNull(); // the hint is there until something is drawn
    // "Cofnij" already takes its place under the pad (only unseen): the pad does not move when it shows
    const slot = sheet.querySelector('.ink-slot')!;
    expect(slot.querySelector('.signature-undo')).toBeTruthy();
    expect(slot.textContent).toContain(strings.signatureDrawHint);
    // a line, then a dot
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 30, clientY: 20 });
    fireEvent.pointerUp(pad, { pointerId: 1 });
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(pad, { pointerId: 1 });
    expect(saveBtn.disabled).toBe(false);
    expect(slot.querySelector('.signature-undo')).toBe(undoBtn()); // the same button, now seen
    fireEvent.click(undoBtn()!); // the dot goes
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(undoBtn()!); // the line goes
    expect(saveBtn.disabled).toBe(true);
    expect(undoBtn()).toBeNull();
    // a tap alone is enough to save (initials can be a single mark)
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(pad, { pointerId: 1 });
    expect(saveBtn.disabled).toBe(false);
  });

  it('"Wygładź" appears with "Cofnij"; off at first, a tap turns it on and off again', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    const sheet = screen.getByRole('dialog', { name: strings.signatureTitle });
    const smooth = () => within(sheet).queryByRole('button', { name: strings.signatureSmooth });
    expect(smooth()).toBeNull();
    const pad = sheet.querySelector('canvas.signature-pad')!;
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 30, clientY: 20 });
    fireEvent.pointerUp(pad, { pointerId: 1 });
    expect(smooth()!.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(smooth()!);
    expect(smooth()!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(smooth()!);
    expect(smooth()!.getAttribute('aria-pressed')).toBe('false');
  });

  it('"Czy taki podpis jest ważny?" in the drawing sheet: a short note with the link to podpis zaufany on gov.pl', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    fireEvent.click(screen.getByRole('button', { name: strings.signatureValidAsk }));
    const help = screen.getByRole('dialog', { name: strings.signatureHelpTitle });
    expect(help.textContent).toContain(strings.signatureHelpImage);
    const link = within(help).getByRole('link', { name: new RegExp(strings.trustedSign) });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/www\.gov\.pl\//);
    fireEvent.click(within(help).getByRole('button', { name: strings.close }));
    expect(screen.queryByRole('dialog', { name: strings.signatureHelpTitle })).toBeNull();
    expect(screen.getByRole('dialog', { name: strings.signatureTitle })).toBeTruthy(); // the drawing is still there
  });

  it('Ustawienia → Pomoc: the same note on signatures', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    fireEvent.click(screen.getByRole('button', { name: strings.welcomeStart }));
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    fireEvent.click(screen.getByRole('button', { name: strings.signatureHelpTitle }));
    expect(screen.getByRole('dialog', { name: strings.signatureHelpTitle }).textContent).toContain(strings.signatureHelpImage);
  });

  it('"Moje podpisy" from the ⋯ menu: the saved ones to keep or remove, new ones added, the place-and-date switch; nothing put on a page', () => {
    addSignature(SIG, 'signature');
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    render(<App store={store} />);
    fireEvent.click(screen.getByRole('button', { name: strings.moreDoc }));
    fireEvent.click(screen.getByRole('button', { name: strings.mySignature }));
    const list = screen.getByRole('dialog', { name: strings.signaturesTitle });
    expect(within(list).getByRole('img', { name: strings.signatureLabel })).toBeTruthy();
    expect(within(list).queryByRole('button', { name: strings.signatureLabel })).toBeNull(); // not put anywhere from here
    expect(within(list).getByRole('checkbox', { name: strings.signDateRow })).toBeTruthy();
    fireEvent.click(within(list).getByRole('button', { name: strings.signatureNew }));
    expect(screen.getByRole('dialog', { name: strings.signatureTitle })).toBeTruthy();
    expect(store.getState().doc.pages[0].stamps ?? []).toHaveLength(0);
  });

  it('"Moje podpisy" with none saved yet opens the drawing of the first one, over the whole screen, not inside the blurred top bar', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(1), [source]);
    const { container } = render(<App store={store} />);
    fireEvent.click(screen.getByRole('button', { name: strings.moreDoc }));
    fireEvent.click(screen.getByRole('button', { name: strings.mySignature }));
    const sheet = screen.getByRole('dialog', { name: strings.signatureTitle });
    expect(sheet.closest('.toolbar')).toBeNull();
    expect(container.contains(sheet)).toBe(false);
    expect(sheet.parentElement?.parentElement).toBe(document.body);
  });

  it('a rotated signature is shown turned; in Edytuj tapping the turn handle turns it 90° (undoable)', () => {
    const store = createAppStore(fakeDeps());
    store.load(addStamp(docWithFlags(1), 'p1', { id: 's1', src: SIG.src, x: 0.1, y: 0.1, w: 0.3, h: 0.1, rot: 45 }), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    const preview = screen.getByRole('dialog', { name: strings.preview(1) });
    const stamp = within(preview).getByRole('img', { name: strings.signature }).parentElement!;
    expect(stamp.style.transform).toBe('rotate(45deg)');
    fireEvent.click(stamp); // a tap in the preview: Edytuj, with this signature chosen
    const handle = within(preview).getByRole('button', { name: strings.rotateSignature });
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    expect(store.getState().doc.pages[0].stamps![0].rot).toBe(90);
    act(() => store.undo());
    expect(store.getState().doc.pages[0].stamps![0].rot).toBe(45);
  });

  function openSign(pages = 1) {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(pages), [source]);
    render(<App store={store} />);
    act(() => store.openPreview('p1'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: strings.edit }));
    fireEvent.click(screen.getByRole('button', { name: strings.sign }));
    return store;
  }

  it('initials go small into the lower right corner', () => {
    addSignature(SIG, 'signature');
    addSignature({ src: 'data:image/png;base64,CCCC', aspect: 1.5 }, 'initials');
    const store = openSign();
    fireEvent.click(
      within(screen.getByRole('dialog', { name: strings.signaturesTitle })).getByRole('button', { name: strings.initialsLabel }),
    );
    const [st] = store.getState().doc.pages[0].stamps!;
    expect(st.src).toBe('data:image/png;base64,CCCC');
    expect(st.w).toBeLessThan(0.2);
    expect(st.x + st.w).toBeGreaterThan(0.9);
    expect(st.y + st.h).toBeGreaterThan(0.9);
  });

  it('"Parafuj wszystkie strony" puts the initials on every page', async () => {
    addSignature({ src: 'data:image/png;base64,CCCC', aspect: 1.5 }, 'initials');
    const store = openSign(3);
    fireEvent.click(screen.getByRole('button', { name: strings.initialsAllPages }));
    await waitFor(() => expect(store.getState().doc.pages.map((p) => p.stamps?.length ?? 0)).toEqual([1, 1, 1]));
    expect(store.getState().doc.pages[2].stamps![0].src).toBe('data:image/png;base64,CCCC');
  });

  it('a saved signature can be removed from the phone (after asking); "+ Parafka" opens the initials pad', () => {
    addSignature(SIG, 'signature');
    openSign();
    const picker = screen.getByRole('dialog', { name: strings.signaturesTitle });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(within(picker).getByRole('button', { name: strings.signatureRemove }));
    expect(loadSignatures()).toEqual([]);
    fireEvent.click(within(picker).getByRole('button', { name: strings.initialsNew }));
    expect(screen.getByRole('dialog', { name: strings.initialsTitle })).toBeTruthy();
  });
});
