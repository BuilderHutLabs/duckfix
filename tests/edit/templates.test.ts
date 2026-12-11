import { BLANK, SHORT_BLANK, TEMPLATES, segText, skipKey, todayPl } from '../../src/edit/templates';
import { layoutTemplate } from '../../src/edit/templateLayout';
import { TEXT_DOC } from '../../src/edit/textLayout';
import type { Mark } from '../../src/model/document';

const measure = (line: string, px: number) => line.length * 0.5 * px;
const upo = TEMPLATES.find((t) => t.id === 'upowaznienie')!;
const texts = (pages: ReturnType<typeof layoutTemplate>) =>
  pages
    .flat()
    .map((m) => (m.kind === 'text' ? m : null))
    .filter((m): m is Extract<typeof m, { kind: 'text' }> & object => m !== null);

describe('Szablony', () => {
  it('seven templates, each with fields and a title', () => {
    expect(TEMPLATES.map((t) => t.name)).toEqual([
      'Upoważnienie',
      'Zgoda rodzica',
      'Oświadczenie',
      'Pełnomocnictwo',
      'Wniosek o urlop',
      'Wypowiedzenie umowy',
      'Potwierdzenie odbioru',
    ]);
    for (const t of TEMPLATES) expect(t.fields.length).toBeGreaterThan(2);
  });

  it('an empty field leaves a dotted line long enough to write a whole ID number by hand', () => {
    const v = {
      myName: 'Jan Kowalski',
      myId: 'ABC 123456',
      other: 'Annę Nowak',
      purpose: 'odbioru przesyłki poleconej',
      city: 'Kraków',
      date: '07.12.2026',
    };
    const body = segText(upo.parts(v).paragraphs[0], v);
    expect(body).toContain(`upoważniam Annę Nowak, legitymującą/ego się dowodem osobistym nr ${BLANK}, do odbioru przesyłki poleconej`);
    expect(BLANK.length).toBeGreaterThanOrEqual(40);
    expect(segText(upo.parts(v).where, { ...v, date: '' })).toBe(`Kraków, dnia ${SHORT_BLANK}`);
  });

  it('a skipped optional field leaves the page with its words: no dots, no half sentence', () => {
    const v = { myName: 'Jan Kowalski', myId: 'ABC 123456', other: 'Annę Nowak', purpose: 'odbioru paczki', [skipKey('otherId')]: '1' };
    expect(segText(upo.parts(v).paragraphs[0], v)).toBe(
      'Ja, niżej podpisany/a Jan Kowalski, legitymujący/a się dowodem osobistym nr ABC 123456, upoważniam Annę Nowak do odbioru paczki w moim imieniu.',
    );
    // a whole paragraph of a skipped field is gone from the page
    const zgoda = TEMPLATES.find((t) => t.id === 'zgoda')!;
    const pages = layoutTemplate(zgoda, { [skipKey('phone')]: '1', [skipKey('when')]: '1' }, measure);
    const all = texts(pages)
      .map((m) => m.text)
      .join(' ');
    expect(all).not.toContain('Telefon kontaktowy');
    expect(all).not.toContain('Termin');
    // a skipped "Do kogo" in the leave request: no addressee block at all
    const urlop = TEMPLATES.find((t) => t.id === 'urlop')!;
    const withBoss = texts(layoutTemplate(urlop, {}, measure)).length;
    expect(texts(layoutTemplate(urlop, { [skipKey('boss')]: '1' }, measure)).length).toBe(withBoss - 1);
  });

  it('today is written the Polish way', () => {
    expect(todayPl(new Date(2026, 11, 7))).toBe('07.12.2026');
  });

  it('the page: date on the right, the title centred and bold, the signature place under the text', () => {
    const v = { myName: 'Jan Kowalski', other: 'Annę Nowak', purpose: 'odbioru paczki', city: 'Kraków', date: '07.12.2026' };
    const pages = layoutTemplate(upo, v, measure);
    expect(pages).toHaveLength(1);
    const ms = texts(pages);
    const where = ms.find((m) => m.text === 'Kraków, dnia 07.12.2026')!;
    expect(where.align).toBe('right');
    const title = ms.find((m) => m.text === 'UPOWAŻNIENIE')!;
    expect(title.bold).toBe(true);
    expect(title.align).toBe('center');
    const sign = ms.find((m) => m.text.endsWith('podpis upoważniającego'))!;
    const body = ms.find((m) => m.text.includes('upoważniam'))!;
    expect(sign.y).toBeGreaterThan(body.y + body.h);
    expect(ms.every((m) => m.font === 'serif' && m.y >= 0 && m.y + m.h <= 1)).toBe(true);
  });

  it('every template, even left completely empty, makes a page that fits; "Potwierdzenie odbioru" has two places to sign', () => {
    for (const t of TEMPLATES) {
      const pages = layoutTemplate(t, {}, measure);
      expect(pages.length).toBeGreaterThan(0);
      expect(texts(pages).every((m) => m.y + m.h <= 1)).toBe(true);
    }
    const two = texts(
      layoutTemplate(
        TEMPLATES.find((t) => t.id === 'odbior')!,
        {},
        measure,
      ),
    ).filter((m) => m.align === 'center' && m.text.startsWith('....') && m.text.includes('\n'));
    expect(two.map((m) => m.text.split('\n')[1])).toEqual(['przekazujący', 'odbierający']);
  });
});

describe('long letters go on over the next page, nothing falls off', () => {
  const marks = (pages: ReturnType<typeof layoutTemplate>) =>
    pages.flat().filter((m) => m.kind === 'text') as Extract<Mark, { kind: 'text' }>[];

  it('Wypowiedzenie with a 60-line addressee: every line, the end mark and the title, in this order, all inside the pages', () => {
    const wyp = TEMPLATES.find((t) => t.id === 'wypowiedzenie')!;
    const company = [...Array.from({ length: 60 }, (_, i) => `Adres ${String(i + 1).padStart(2, '0')}`), 'KONIEC ADRESU'].join('\n');
    const pages = layoutTemplate(wyp, { company }, measure);
    expect(pages.length).toBeGreaterThan(1);
    const all = marks(pages)
      .map((m) => m.text)
      .join('\n');
    const at = (s: string) => all.indexOf(s);
    for (let i = 1; i <= 60; i++) expect(at(`Adres ${String(i).padStart(2, '0')}`)).toBeGreaterThan(-1);
    expect(at('Adres 60')).toBeLessThan(at('KONIEC ADRESU'));
    expect(at('KONIEC ADRESU')).toBeLessThan(at('WYPOWIEDZENIE UMOWY'));
    expect(at('WYPOWIEDZENIE UMOWY')).toBeLessThan(at('Niniejszym wypowiadam'));
    for (const m of marks(pages)) expect(m.y + m.h).toBeLessThanOrEqual(1 - TEXT_DOC.marginY + 1e-6);
  });
});
