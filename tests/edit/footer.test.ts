import { describe, expect, it } from 'vitest';
import { codePrefix, footerMarks, footerPlace, footerStyle, numberText, withFooter, type Footer } from '../../src/edit/footer';
import type { Doc, Mark } from '../../src/model/document';

const words = { page: 'Strona', of: 'z', short: 'str.', annex: 'Załącznik nr 1' };
const base: Footer = {
  items: { bc: { kind: 'number', format: 'pageOfT' } },
  font: 'sans',
  size: 2,
  color: 'gray',
  start: 1,
  skipFirst: false,
};
const text = (m: Mark) => (m.kind === 'text' ? m.text : '');

describe('numberText', () => {
  it('every look of the number', () => {
    const f = (format: Parameters<typeof numberText>[0]['format'], prefix?: string) =>
      numberText({ kind: 'number', format, prefix }, 2, 10, words);
    expect([f('n'), f('nt'), f('nOfT'), f('page'), f('pageOfT'), f('dash'), f('short'), f('code', 'UM-')]).toEqual([
      '2',
      '2 / 10',
      '2 z 10',
      'Strona 2',
      'Strona 2 z 10',
      '– 2 –',
      'str. 2',
      'UM-0002',
    ]);
  });
});

describe('footerMarks', () => {
  it('a number at the bottom in the middle: one centred text near the lower edge, in the chosen colour and font', () => {
    const [m] = footerMarks({ ...base, font: 'serif' }, 1, 10, words);
    expect(m).toMatchObject({ kind: 'text', text: 'Strona 2 z 10', align: 'center', font: 'serif', ink: '#6b6b6b' });
    if (m.kind !== 'text') throw new Error();
    expect(m.y + m.h).toBeCloseTo(1 - 0.025);
    expect(m.x + m.w / 2).toBeCloseTo(0.5);
  });

  it('top right reads from the right edge at the top; plain text stays as typed; empty text is left out', () => {
    const marks = footerMarks(
      { ...base, items: { tr: { kind: 'number', format: 'n' }, bl: { kind: 'text', text: 'Załącznik' }, br: { kind: 'text', text: ' ' } } },
      0,
      3,
      words,
    );
    expect(marks.map(text)).toEqual(['1', 'Załącznik']);
    expect(marks[0]).toMatchObject({ align: 'right', y: 0.025 });
    expect(marks[1]).toMatchObject({ align: undefined });
  });

  it('starts from the number chosen; the total follows it', () => {
    expect(footerMarks({ ...base, start: 5 }, 0, 3, words).map(text)).toEqual(['Strona 5 z 7']);
  });

  it('"Bez numeru na pierwszej stronie": nothing on page 1, page 2 still says 2', () => {
    const f = { ...base, skipFirst: true };
    expect(footerMarks(f, 0, 10, words)).toEqual([]);
    expect(footerMarks(f, 1, 10, words).map(text)).toEqual(['Strona 2 z 10']);
  });

  it('bigger size: bigger text', () => {
    const h = (size: 1 | 2 | 3) => (footerMarks({ ...base, size }, 0, 1, words)[0] as Extract<Mark, { kind: 'text' }>).h;
    expect(h(1)).toBeLessThan(h(2));
    expect(h(2)).toBeLessThan(h(3));
  });
});

describe('withFooter', () => {
  const page = (id: string, marks?: Mark[]) => ({
    id,
    source: { kind: 'image' as const, fileId: 'f' },
    rotation: 0 as const,
    skewDeg: 0,
    flags: [],
    autoRotation: null,
    analyzed: false,
    marks,
  });
  it('each page gets its own number on top of its own marks; without a footer the doc is as it was', () => {
    const tick: Mark = { id: 't', kind: 'check', color: 'black', x: 0, y: 0, w: 0.1, h: 0.1 };
    const doc: Doc = { pages: [page('a', [tick]), page('b')] };
    expect(withFooter(doc, words)).toBe(doc);
    const out = withFooter({ ...doc, footer: { ...base, items: { bc: { kind: 'number', format: 'nt' } } } }, words);
    expect(out.pages[0].marks?.map((m) => m.id)).toEqual(['t', 'footer-bc']);
    expect(out.pages.map((p) => text(p.marks!.at(-1)!))).toEqual(['1 / 2', '2 / 2']);
  });

  it('a cropped page gets its number at the bottom of the part kept, not of the whole sheet', () => {
    const doc: Doc = { pages: [{ ...page('a'), crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 } }], footer: base };
    const m = withFooter(doc, words).pages[0].marks![0] as Extract<Mark, { kind: 'text' }>;
    const plain = footerMarks(base, 0, 1, words)[0] as Extract<Mark, { kind: 'text' }>;
    expect(m.y + m.h).toBeCloseTo(0.2 + 0.5 * (plain.y + plain.h));
    expect(m.x).toBeCloseTo(0.1 + 0.5 * plain.x);
    expect(m.h).toBeCloseTo(0.5 * plain.h);
  });
});

describe('only chosen pages', () => {
  it('without a choice every page counts; with one only the chosen pages, numbered among themselves', () => {
    const ids = ['a', 'b', 'c', 'd'];
    expect(footerPlace(base, ids, 'c')).toEqual({ index: 2, total: 4 });
    const chosen = { ...base, pages: ['d', 'b'] };
    expect(footerPlace(chosen, ids, 'b')).toEqual({ index: 0, total: 2 });
    expect(footerPlace(chosen, ids, 'd')).toEqual({ index: 1, total: 2 });
    expect(footerPlace(chosen, ids, 'a')).toBeNull();
  });

  it('the saved pages: numbers only on the chosen ones', () => {
    const pg = (id: string) => ({
      id,
      source: { kind: 'image' as const, fileId: 'f' },
      rotation: 0 as const,
      skewDeg: 0,
      flags: [],
      autoRotation: null,
      analyzed: false,
    });
    const doc: Doc = {
      pages: ['a', 'b', 'c'].map(pg),
      footer: { ...base, items: { bc: { kind: 'number', format: 'nt' } }, pages: ['b', 'c'] },
    };
    expect(withFooter(doc, words).pages.map((p) => (p.marks ?? []).map(text))).toEqual([[], ['1 / 2'], ['2 / 2']]);
  });
});

describe('footerStyle', () => {
  it('the ready styles fill the places with numbers and texts', () => {
    const ctx = { date: '03.12.2026', name: 'Umowa najmu', words };
    expect(footerStyle('classic', ctx)).toEqual({ bc: { kind: 'number', format: 'n' } });
    expect(footerStyle('annex', ctx)).toEqual({ bl: { kind: 'text', text: 'Załącznik nr 1' }, br: { kind: 'number', format: 'short' } });
    expect(footerStyle('letter', ctx)).toEqual({ bl: { kind: 'text', text: '03.12.2026' }, br: { kind: 'number', format: 'nt' } });
    expect(footerStyle('code', ctx)).toEqual({ br: { kind: 'number', format: 'code', prefix: 'UN-' } });
  });

  it('the code prefix: first letters of the first two words, or DOK', () => {
    expect(codePrefix('Umowa najmu')).toBe('UN-');
    expect(codePrefix('faktura')).toBe('F-');
    expect(codePrefix('  123 ')).toBe('DOK-');
  });
});
