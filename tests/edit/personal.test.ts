import { findPersonal, textMarkLines, validPesel, type OcrLine } from '../../src/edit/personal';

/** A line of words laid out left to right, 10 px per letter, one space = 10 px. */
function line(text: string, y = 100): OcrLine {
  let x = 0;
  return {
    words: text.split(' ').map((w) => {
      const word = { text: w, bbox: { x0: x, y0: y, x1: x + w.length * 10, y1: y + 20 } };
      x += (w.length + 1) * 10;
      return word;
    }),
  };
}

describe('finding personal data in recognised text', () => {
  it('PESEL with a valid check digit; with a wrong one it is only a possible PESEL, listed on its own', () => {
    expect(validPesel('44051401359')).toBe(true);
    expect(validPesel('44051401358')).toBe(false);
    const found = findPersonal([line('PESEL: 44051401359 data'), line('nr 44051401358', 140)]);
    expect(found.map((f) => f.kind)).toEqual(['pesel', 'maybePesel']);
    expect(found[0]).toMatchObject({ kind: 'pesel', x0: 70, x1: 180 });
  });

  it('an account number written in groups is one box over all its words', () => {
    const [f] = findPersonal([line('Konto: PL61 1090 1014 0000 0712 1981 2874 dziękuję')]);
    expect(f.kind).toBe('account');
    expect(f.x0).toBe(70);
    expect(f.x1).toBe(410); // the end of the last group
  });

  it('ID card and passport numbers, phone numbers, e-mails', () => {
    const kinds = findPersonal([
      line('Dowód ABC 123456 ważny'),
      line('paszport EA1234567', 130),
      line('tel. +48 601 234 567 albo 22-123-45-67', 160),
      line('pisz: jan.kowalski@poczta.pl dzięki', 190),
    ]).map((f) => f.kind);
    expect(kinds).toEqual(['id', 'id', 'phone', 'phone', 'email']);
  });

  it('an e-mail whose @ was read as Q (a common misreading) is still found; ordinary words are not', () => {
    expect(findPersonal([line('E-mail: jan.kowalskiQpoczta.pl')]).map((f) => f.kind)).toEqual(['email']);
    expect(findPersonal([line('Quiz Quality Qatar ul. Quarta 5')])).toEqual([]);
  });

  it('ordinary numbers, dates, amounts and postcodes are left alone', () => {
    expect(findPersonal([line('Faktura 12/2026 z dnia 21.11.2026 kwota 1 234,56 zł kod 00-950 Warszawa strona 2')])).toEqual([]);
  });
});

describe('personal data in text written on the page (Edytuj → Tekst, letters from a template)', () => {
  const mark = (text: string, over: Record<string, unknown> = {}) => ({ x: 0.1, y: 0.2, w: 0.6, h: 0.06, text, ...over });

  it('a PESEL typed as text is found, its box inside the text and over the number only', () => {
    const [hit] = findPersonal(textMarkLines([mark('PESEL 44051401458')]));
    expect(hit.kind).toBe('pesel');
    expect(hit.x0).toBeGreaterThan(0.1 + 0.6 * (5 / 17)); // not over "PESEL"
    expect(hit.x1).toBeLessThanOrEqual(0.7 + 0.001);
    expect(hit.y0).toBeGreaterThanOrEqual(0.2 - 0.001);
    expect(hit.y1).toBeLessThanOrEqual(0.26 + 0.001);
  });

  it('on the second of two lines: the box is on that line', () => {
    const [hit] = findPersonal(textMarkLines([mark('Jan Kowalski\ntel. 601 234 567')]));
    expect(hit.kind).toBe('phone');
    expect(hit.y0).toBeGreaterThanOrEqual(0.23 - 0.001);
  });

  it('a turned text: the whole text is covered (where each letter is cannot be told)', () => {
    const [hit] = findPersonal(textMarkLines([mark('44051401458', { rot: 90 })]));
    expect(hit).toMatchObject({ kind: 'pesel', x0: 0.1, y0: 0.2, x1: 0.7, y1: 0.26 });
  });

  it('a short number is still not a PESEL', () => {
    expect(findPersonal(textMarkLines([mark('Pesel 2808777')]))).toEqual([]);
  });
});

describe('more kinds of personal data', () => {
  const line = (text: string): OcrLine[] => [
    { words: text.split(' ').map((t, i) => ({ text: t, bbox: { x0: i * 10, y0: 0, x1: i * 10 + 8, y1: 10 } })) },
  ];
  const kinds = (text: string) => findPersonal(line(text)).map((h) => h.kind);

  it('11 digits right after the word PESEL are a PESEL even with a wrong check digit (a typo is still someone’s number)', () => {
    expect(kinds('PESEL 98031400000')).toEqual(['pesel']);
    expect(kinds('PESEL: 90052100000, NIP')).toEqual(['pesel']);
    expect(kinds('nr pesel 95110700000')).toEqual(['pesel']);
    expect(kinds('Numer 98031400000 zamówienia')).toEqual(['maybePesel']); // no word PESEL, wrong check digit: possible only
    expect(kinds('98031400000')).toEqual(['maybePesel']);
    expect(kinds('44051401458')).toEqual(['pesel']);
    expect(kinds('nr 123456789012 i +48601234567')).toEqual(['phone']); // 12 digits are not; +48… is a phone, not a possible PESEL
  });

  it('NIP: with dashes and a right check digit, or after the word NIP', () => {
    expect(kinds('123-456-32-18')).toEqual(['nip']);
    expect(kinds('NIP 1234563218')).toEqual(['nip']);
    expect(kinds('NIP: 000-000-00-00')).toEqual(['nip']);
    expect(kinds('PL1234563218 NIP')).toEqual([]); // the word after it does not count
    expect(kinds('123-456-32-19')).toEqual([]); // wrong check digit, no word NIP
    expect(kinds('Zamówienie 1234563218')).toEqual([]); // 10 plain digits alone are not taken for a NIP
  });

  it('a payment card number (its check digit right), with or without spaces', () => {
    expect(kinds('Karta: 4111 1111 1111 1111.')).toEqual(['card']);
    expect(kinds('4111111111111111')).toEqual(['card']);
    expect(kinds('4111 1111 1111 1112')).toEqual([]);
    expect(kinds('PL61 1090 1014 0000 0712 1981 2874')).toEqual(['account']); // an account stays an account
  });
});
