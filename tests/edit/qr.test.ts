import { accountProblem, cardPayload, normalizeAccount, parsePhone, payPayload, qrMatrix, utf8Binary } from '../../src/edit/qr';

describe('Kod QR: przelew (polski standard dla aplikacji bankowych)', () => {
  const pay = {
    name: 'Kaczka Sp. z o.o.',
    account: 'PL 61 1090 1014 0000 0712 1981 2874',
    amount: '123,45',
    title: 'Faktura 12/2026',
    nip: '',
  };

  it('nine fields split by |: NIP, PL, 26-digit account, amount in grosze (6 digits), name, title, 3 empty', () => {
    expect(payPayload(pay)).toBe('|PL|61109010140000071219812874|012345|Kaczka Sp. z o.o.|Faktura 12/2026|||');
  });

  it('the account may be typed with spaces and PL; it must have 26 digits', () => {
    expect(normalizeAccount('PL61 1090 1014 0000 0712 1981 2874')).toBe('61109010140000071219812874');
    expect(normalizeAccount('61 1090 1014')).toBeNull();
    expect(payPayload({ ...pay, account: '123' })).toBeNull();
  });

  it('Polish letters are written plainly (banks read them reliably)', () => {
    const p = payPayload({ ...pay, name: 'Łódzka Spółdzielnia', title: 'Opłata za czynsz' })!;
    const [, , , , name, title] = p.split('|');
    expect(name).toBe('Lodzka Spoldzielnia');
    expect(title).toBe('Oplata za czynsz');
  });

  it('a recipient over 20 signs or a title over 32 is refused, never cut (a cut title could lose the number that identifies the payment)', () => {
    expect(payPayload({ ...pay, name: 'Fundacja Pomocy Rodzinom QA' })).toBeNull();
    expect(payPayload({ ...pay, title: 'Oplata za warsztaty szkolne grupa A numer 107' })).toBeNull();
    expect(payPayload({ ...pay, name: 'x'.repeat(20), title: 'y'.repeat(32) })).not.toBeNull();
  });

  it('the account check digits must match (IBAN modulo 97): 26 zeros or one digit changed is refused', () => {
    expect(accountProblem('61 1090 1014 0000 0712 1981 2874')).toBeNull();
    expect(accountProblem('PL61109010140000071219812874')).toBeNull();
    expect(accountProblem('0'.repeat(26))).toBe('sum');
    expect(accountProblem('61 1090 1014 0000 0712 1981 2875')).toBe('sum');
    expect(accountProblem('61 1090')).toBe('digits');
    expect(normalizeAccount('0'.repeat(26))).toBeNull();
    expect(payPayload({ ...pay, account: '0'.repeat(26) })).toBeNull();
  });

  it('amount: "50", "50.5" and "1 234,56" work; empty means no amount; above 9999,99 is refused', () => {
    expect(payPayload({ ...pay, amount: '50' })!.split('|')[3]).toBe('005000');
    expect(payPayload({ ...pay, amount: '50.5' })!.split('|')[3]).toBe('005050');
    expect(payPayload({ ...pay, amount: '1 234,56' })!.split('|')[3]).toBe('123456');
    expect(payPayload({ ...pay, amount: '' })!.split('|')[3]).toBe('000000');
    expect(payPayload({ ...pay, amount: '10000' })).toBeNull();
  });

  it('a NIP of 10 digits goes first; a wrong one is refused', () => {
    expect(payPayload({ ...pay, nip: '123-456-78-90' })!.startsWith('1234567890|PL|')).toBe(true);
    expect(payPayload({ ...pay, nip: '12345' })).toBeNull();
  });

  it('a name is needed', () => {
    expect(payPayload({ ...pay, name: '  ' })).toBeNull();
  });
});

describe('Kod QR: wizytówka', () => {
  it('a vCard with name, phone and e-mail (Polish letters kept)', () => {
    const v = cardPayload({ name: 'Łukasz Kaczmarek', phone: '+48 600 100 200', email: 'lukasz@example.com', org: '' })!;
    expect(v.split('\n')).toEqual([
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Kaczmarek;Łukasz;;;',
      'FN:Łukasz Kaczmarek',
      'TEL:+48600100200',
      'EMAIL:lukasz@example.com',
      'END:VCARD',
    ]);
  });

  it('an extension stays apart from the main number (after a pause), it does not join its digits', () => {
    expect(parsePhone('22 123 45 67 wew. 89')).toEqual({ main: '221234567', ext: '89' });
    expect(parsePhone('+48 22 123-45-67 ext 12')).toEqual({ main: '+48221234567', ext: '12' });
    expect(parsePhone('(22) 123 45 67')).toEqual({ main: '221234567', ext: '' });
    const v = cardPayload({ name: 'Jan Nowak', phone: '22 123 45 67 wew. 89', email: '', org: '' })!;
    expect(v).toContain('TEL:221234567,89');
    expect(v).not.toContain('TEL:22123456789');
  });

  it('a phone that is not one is refused (not turned into other digits)', () => {
    expect(parsePhone('zadzwoń 600')).toBeNull();
    expect(parsePhone('12')).toBeNull();
    expect(cardPayload({ name: 'Jan', phone: 'abc 600 100 200', email: 'jan@example.com', org: '' })).toBeNull();
  });

  it('needs a name and a phone or an e-mail', () => {
    expect(cardPayload({ name: '', phone: '600', email: '', org: '' })).toBeNull();
    expect(cardPayload({ name: 'Jan', phone: '', email: '', org: '' })).toBeNull();
  });
});

describe('Kod QR: the code itself', () => {
  it('is a square of dark and light modules with the three corner squares', () => {
    const m = qrMatrix('https://example.com');
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect(m.every((row) => row.length === m.length)).toBe(true);
    // the top-left finder pattern: a dark 7×7 ring
    expect(m[0].slice(0, 7).every(Boolean)).toBe(true);
    expect(m[6].slice(0, 7).every(Boolean)).toBe(true);
    expect(m[1][1]).toBe(false);
  });

  it('Polish letters go in as UTF-8 bytes (ą = C4 85), not cut to one byte', () => {
    expect(Array.from(utf8Binary('ą'), (c) => c.charCodeAt(0))).toEqual([0xc4, 0x85]);
    expect(utf8Binary('abc')).toBe('abc');
  });
});
