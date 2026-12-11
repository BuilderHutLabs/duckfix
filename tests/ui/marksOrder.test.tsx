import { render } from '@testing-library/react';
import { Marks } from '../../src/ui/edit/MarksSvg';
import type { Mark } from '../../src/model/document';

const text = (id: string): Mark => ({
  id,
  kind: 'text',
  text: 'PESEL 44051401458',
  color: 'black',
  size: 2,
  x: 0.1,
  y: 0.3,
  w: 0.5,
  h: 0.04,
});
const cover = (id: string): Mark => ({ id, kind: 'cover', color: 'black', x: 0.25, y: 0.29, w: 0.3, h: 0.06 });

/** Whether `a` comes before `b` in the page (drawn under it). */
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the preview draws covers and texts in the order they were put on, as the saved file does', () => {
  it('a cover put over a written text (Zamaż dane) hides it in the preview too', () => {
    const { container } = render(<Marks marks={[text('t'), cover('c')]} pageW={400} pageH={560} />);
    expect(before(container.querySelector('.mark-text')!, container.querySelector('[data-kind="cover"]')!)).toBe(true);
  });

  it('a text put over a cover (Popraw tekst: the old words covered, the new ones on top) stays over it', () => {
    const { container } = render(<Marks marks={[cover('c'), text('t')]} pageW={400} pageH={560} />);
    expect(before(container.querySelector('[data-kind="cover"]')!, container.querySelector('.mark-text')!)).toBe(true);
  });

  it('Popraw tekst twice: each new text stays over its own cover, the second cover over the first text', () => {
    const { container } = render(<Marks marks={[cover('c1'), text('t1'), cover('c2'), text('t2')]} pageW={400} pageH={560} />);
    const [t1, t2] = container.querySelectorAll('.mark-text');
    const c2 = container.querySelectorAll('[data-kind="cover"]')[1];
    expect(before(t1, c2)).toBe(true);
    expect(before(c2, t2)).toBe(true);
  });
});
