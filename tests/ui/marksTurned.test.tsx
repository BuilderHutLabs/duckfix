import { render } from '@testing-library/react';
import { Marks } from '../../src/ui/edit/MarksSvg';
import type { Mark } from '../../src/model/document';

describe('items turned with their page, on the screen', () => {
  it('a text and a tick lie at their angle, turned around the middle of their box', () => {
    const marks: Mark[] = [
      { id: 't', kind: 'text', text: 'Jan', color: 'black', size: 2, x: 0.1, y: 0.2, w: 0.3, h: 0.03, rot: 90 },
      { id: 'k', kind: 'check', color: 'black', x: 0.5, y: 0.5, w: 0.05, h: 0.04, rot: 270 },
      { id: 'u', kind: 'text', text: 'Prosto', color: 'black', size: 2, x: 0.1, y: 0.6, w: 0.3, h: 0.03 },
    ];
    const { container } = render(<Marks marks={marks} pageW={500} pageH={700} />);
    const [turned, straight] = [...container.querySelectorAll<HTMLElement>('.mark-text')];
    expect(turned.style.transform).toBe('rotate(90deg)');
    expect(turned.style.width).toBe('30%');
    expect(turned.style.height).toBe('3%');
    expect(straight.style.transform).toBe('');
    expect(container.querySelector<HTMLElement>('[data-kind="check"]')!.style.transform).toBe('rotate(270deg)');
  });
});
