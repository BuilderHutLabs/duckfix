import { describe, expect, it } from 'vitest';
import { layoutText, TEXT_DOC } from '../../src/edit/textLayout';
import type { Mark } from '../../src/model/document';

/** Every character half a font height wide. */
const measure = (line: string, px: number) => line.length * 0.5 * px;
const texts = (page: Mark[]) => page.map((m) => (m.kind === 'text' ? m.text : ''));

describe('layoutText', () => {
  it('nothing typed: no pages', () => {
    expect(layoutText({ title: ' ', text: '\n ', size: 2, measure })).toEqual([]);
  });

  it('a long paragraph is wrapped by words to fit between the margins', () => {
    const word = 'słowo';
    const [page] = layoutText({ title: '', text: Array(60).fill(word).join(' '), size: 2, measure });
    const lines = texts(page)[0].split('\n');
    expect(lines.length).toBeGreaterThan(1);
    const px = TEXT_DOC.font[2] * TEXT_DOC.pageH;
    const room = (1 - 2 * TEXT_DOC.marginX) * TEXT_DOC.pageW;
    for (const l of lines) expect(measure(l, px)).toBeLessThanOrEqual(room);
    expect(lines.join(' ').split(' ')).toEqual(Array(60).fill(word));
  });

  it('line breaks and empty lines stay as typed', () => {
    const [page] = layoutText({ title: '', text: 'Pierwszy\n\nTrzeci', size: 2, measure });
    expect(texts(page)).toEqual(['Pierwszy\n\nTrzeci']);
  });

  it('a title: bold and bigger on top of the first page, the text under it', () => {
    const [page] = layoutText({ title: 'Oświadczenie', text: 'Treść', size: 2, measure });
    expect(page[0]).toMatchObject({ kind: 'text', text: 'Oświadczenie', bold: true });
    const [title, body] = page as Array<Extract<Mark, { kind: 'text' }>>;
    expect(title.h).toBeGreaterThan(body.h);
    expect(body.y).toBeGreaterThan(title.y + title.h);
  });

  it('more text than one page holds goes on to the next pages, each inside the margins', () => {
    const pages = layoutText({ title: '', text: Array(200).fill('Linia tekstu').join('\n'), size: 3, measure });
    expect(pages.length).toBeGreaterThan(2);
    for (const p of pages) {
      const m = p[0] as Extract<Mark, { kind: 'text' }>;
      expect(m.y).toBeCloseTo(TEXT_DOC.marginY);
      expect(m.y + m.h).toBeLessThanOrEqual(1 - TEXT_DOC.marginY + 1e-9);
    }
    expect(pages.flatMap(texts).join('\n').split('\n')).toHaveLength(200);
  });

  it('a bigger size gives more pages', () => {
    const text = Array(150).fill('Ala ma kota i psa').join('\n');
    expect(layoutText({ title: '', text, size: 3, measure }).length).toBeGreaterThan(
      layoutText({ title: '', text, size: 1, measure }).length,
    );
  });
});
