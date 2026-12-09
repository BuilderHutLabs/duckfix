import { QUICK_LIMIT, addCustom, chosenItems, defaultQuick, editCustom, initialsOf, moveQuick, toggleQuick } from '../../src/edit/quick';

describe('Szybko wstaw', () => {
  it('starts with a few things on: date, ✓, initials, two stamps', () => {
    expect(chosenItems(defaultQuick()).map((i) => i.id)).toEqual(['date', 'check', 'initials', 'stamp-certified', 'stamp-paid']);
  });

  it('at most 8 on the card: a ninth is not added', () => {
    let c = defaultQuick();
    for (const id of ['cross', 'name', 'placeDate', 'stamp-received', 'stamp-copy']) c = toggleQuick(c, id);
    expect(c.on).toHaveLength(QUICK_LIMIT);
    expect(c.on).not.toContain('stamp-copy');
    // one off, then there is room again
    c = toggleQuick(toggleQuick(c, 'check'), 'stamp-copy');
    expect(c.on).toContain('stamp-copy');
    expect(c.on).toHaveLength(QUICK_LIMIT);
  });

  it('the order can be changed', () => {
    expect(moveQuick(defaultQuick(), 4, 0).on.slice(0, 2)).toEqual(['stamp-paid', 'date']);
  });

  it('own texts: added (on the card if there is room), changed, removed by emptying', () => {
    let c = addCustom(defaultQuick(), ' Proszę o podpis ', 'a');
    expect(chosenItems(c).at(-1)).toEqual({ id: 'text-a', kind: 'text', text: 'Proszę o podpis' });
    c = editCustom(c, 'text-a', 'Proszę podpisać');
    expect(c.custom[0].text).toBe('Proszę podpisać');
    c = editCustom(c, 'text-a', '  ');
    expect(c.custom).toEqual([]);
    expect(c.on).not.toContain('text-a');
  });

  it('initials from the name', () => {
    expect(initialsOf('Jan Kowalski')).toBe('J.K.');
    expect(initialsOf('anna maria nowak-kowalska')).toBe('A.M.N.K.');
  });
});
