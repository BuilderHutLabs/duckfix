import { cutsFor, partsOf } from '../../src/ui/splitParts';

describe('Podziel: where the cuts are', () => {
  it('every page: a cut before each page but the first', () => {
    expect([...cutsFor('each', 4, new Set(), 2)]).toEqual([1, 2, 3]);
  });
  it('every N pages: a cut after each N', () => {
    expect([...cutsFor('every', 9, new Set(), 4)]).toEqual([4, 8]);
  });
  it('every N pages with N at least the page count: no cut', () => {
    expect([...cutsFor('every', 3, new Set(), 5)]).toEqual([]);
  });
  it('scissors: the cuts chosen, without ones outside the document', () => {
    expect([...cutsFor('cuts', 4, new Set([0, 2, 4, 9]), 2)]).toEqual([2]);
  });
  it('parts: pages between the cuts', () => {
    expect(partsOf(['a', 'b', 'c', 'd', 'e'], new Set([2]))).toEqual([
      ['a', 'b'],
      ['c', 'd', 'e'],
    ]);
    expect(partsOf(['a', 'b'], new Set())).toEqual([['a', 'b']]);
  });
});
