import { describe, expect, it } from 'vitest';
import { bringToFront, isLocked, sendToBack, setLocked, stampsOver, stampsUnder } from '../../src/edit/layers';
import type { Mark, Page, Stamp } from '../../src/model/document';

const stamp = (id: string, x = 0.1, extra: Partial<Stamp> = {}): Stamp => ({ id, src: 'data:', x, y: 0.1, w: 0.2, h: 0.1, ...extra });
const tick = (id: string, x = 0.15): Mark => ({ id, kind: 'check', color: 'black', x, y: 0.12, w: 0.05, h: 0.05 });
const page = (stamps: Stamp[], marks: Mark[]): Page =>
  ({
    id: 'p',
    source: { kind: 'image', fileId: 'f' },
    rotation: 0,
    skewDeg: 0,
    flags: [],
    autoRotation: null,
    stamps,
    marks,
  }) as unknown as Page;
const ids = (xs: Array<{ id: string }> | undefined) => (xs ?? []).map((x) => x.id);

describe('layers: Na wierzch / Pod spód', () => {
  it('a signature to the front: last of the signatures, over the drawings', () => {
    const p = bringToFront(page([stamp('a', 0.1, { under: true }), stamp('b')], []), 'a');
    expect(ids(p.stamps)).toEqual(['b', 'a']);
    expect(p.stamps![1].under).toBeUndefined();
  });

  it('a signature to the back: first of the signatures, under the drawings', () => {
    const p = sendToBack(page([stamp('a'), stamp('b')], []), 'b');
    expect(ids(p.stamps)).toEqual(['b', 'a']);
    expect(p.stamps![0].under).toBe(true);
  });

  it('a drawing to the front: last of the drawings, and the signatures it overlaps go under the drawings', () => {
    const p = bringToFront(page([stamp('over', 0.1), stamp('far', 0.7)], [tick('t'), tick('u')]), 't');
    expect(ids(p.marks)).toEqual(['u', 't']);
    expect(p.stamps!.find((s) => s.id === 'over')!.under).toBe(true);
    expect(p.stamps!.find((s) => s.id === 'far')!.under).toBeUndefined();
  });

  it('a drawing to the back: first of the drawings, and the signatures it overlaps come over the drawings', () => {
    const p = sendToBack(page([stamp('over', 0.1, { under: true })], [tick('u'), tick('t')]), 't');
    expect(ids(p.marks)).toEqual(['t', 'u']);
    expect(p.stamps![0].under).toBeUndefined();
  });

  it('a pen line overlaps by the box of its points', () => {
    const pen: Mark = { id: 'pen', kind: 'pen', color: 'blue', points: [0.12, 0.12, 0.2, 0.15] };
    const p = bringToFront(page([stamp('s')], [pen]), 'pen');
    expect(p.stamps![0].under).toBe(true);
  });

  it('an unknown id leaves the page as it is', () => {
    const p0 = page([stamp('a')], [tick('t')]);
    expect(bringToFront(p0, 'nope')).toBe(p0);
    expect(sendToBack(p0, 'nope')).toBe(p0);
  });

  it('painting order: signatures under the drawings, then the drawings, then the others', () => {
    const p = page([stamp('a', 0.1, { under: true }), stamp('b'), stamp('c', 0.1, { under: true })], []);
    expect(ids(stampsUnder(p.stamps))).toEqual(['a', 'c']);
    expect(ids(stampsOver(p.stamps))).toEqual(['b']);
  });
});

describe('layers: Zablokuj', () => {
  it('locks and unlocks a signature or a drawing', () => {
    let p = page([stamp('s')], [tick('t')]);
    p = setLocked(setLocked(p, 's', true), 't', true);
    expect(isLocked(p, 's')).toBe(true);
    expect(isLocked(p, 't')).toBe(true);
    p = setLocked(p, 's', false);
    expect(isLocked(p, 's')).toBe(false);
    expect(p.stamps![0].locked).toBeUndefined();
  });
});
