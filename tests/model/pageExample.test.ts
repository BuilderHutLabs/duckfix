import { pageRangeExample, parsePageRange } from '../../src/model/pageRange';

describe('the page range example fits the document', () => {
  it('is always accepted for the document it is shown for', () => {
    for (let n = 1; n <= 200; n++) expect(parsePageRange(pageRangeExample(n), n), `n=${n}`).not.toBeNull();
  });
  it('is short and plain', () => {
    expect(pageRangeExample(1)).toBe('1');
    expect(pageRangeExample(2)).toBe('2, 1');
    expect(pageRangeExample(3)).toBe('2-3, 1');
    expect(pageRangeExample(10)).toBe('2-4, 7');
  });
});
