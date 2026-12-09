import { addMark, setSkew, type Doc, type Mark } from '../../src/model/document';
import { docWithFlags } from '../ui/fixtures';

const A4 = Math.SQRT1_2;
/** Where a point of the page's content (unturned, fractions of the raw page) is seen at `deg` (box fractions). */
function seen(px: number, py: number, deg: number, aspect = A4): [number, number] {
  const a = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  const bw = aspect * c + s;
  const bh = aspect * s + c;
  const X = (px - 0.5) * aspect;
  const Y = py - 0.5;
  return [(X * Math.cos(a) - Y * Math.sin(a)) / bw + 0.5, (X * Math.sin(a) + Y * Math.cos(a)) / bh + 0.5];
}
const page = (d: Doc) => d.pages[0];
const cover = (d: Doc) => page(d).marks!.find((m) => m.kind === 'cover') as Extract<Mark, { kind: 'cover' }>;

describe('Prostuj turns what is on the page with it', () => {
  // a cover over a code near the top right corner of the content
  const base = addMark(docWithFlags(1), 'p1', { id: 'c', kind: 'cover', color: 'black', x: 0.7, y: 0.1, w: 0.2, h: 0.05 });

  it('a cover keeps sitting on what it hides, at +15° and −15°', () => {
    for (const deg of [15, -15]) {
      const d = setSkew(base, 'p1', deg, A4);
      const c = cover(d);
      // the middle of the hidden code, as seen at the new angle
      const [x, y] = seen(0.8, 0.125, deg);
      expect(c.x + c.w / 2).toBeCloseTo(x, 5);
      expect(c.y + c.h / 2).toBeCloseTo(y, 5);
      expect(c.rot).toBeCloseTo(((deg % 360) + 360) % 360, 5);
    }
  });

  it('back to 0° puts it where it was, straight again (also through several steps)', () => {
    const d = setSkew(setSkew(setSkew(base, 'p1', 15, A4), 'p1', -7, A4), 'p1', 0, A4);
    const c = cover(d);
    expect(c.x).toBeCloseTo(0.7, 5);
    expect(c.y).toBeCloseTo(0.1, 5);
    expect(c.w).toBeCloseTo(0.2, 5);
    expect(c.h).toBeCloseTo(0.05, 5);
    expect(c.rot).toBeUndefined();
  });

  it('text, signatures and drawings turn too; the crop still holds what it showed', () => {
    let d = addMark(base, 'p1', { id: 't', kind: 'text', text: 'Jan', color: 'black', size: 2, x: 0.2, y: 0.4, w: 0.2, h: 0.03 });
    d = addMark(d, 'p1', { id: 'l', kind: 'pen', color: 'black', points: [0.2, 0.5, 0.6, 0.5] });
    d = {
      pages: [{ ...page(d), stamps: [{ id: 's', src: 'x', x: 0.55, y: 0.8, w: 0.3, h: 0.08 }], crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } }],
    };
    const t = setSkew(d, 'p1', 6, A4);
    const text = page(t).marks!.find((m) => m.id === 't') as Extract<Mark, { kind: 'text' }>;
    expect(text.rot).toBeCloseTo(6, 5);
    const [tx, ty] = seen(0.3, 0.415, 6);
    expect(text.x + text.w / 2).toBeCloseTo(tx, 5);
    expect(text.y + text.h / 2).toBeCloseTo(ty, 5);
    const line = page(t).marks!.find((m) => m.id === 'l') as Extract<Mark, { kind: 'pen' }>;
    const [lx, ly] = seen(0.2, 0.5, 6);
    expect(line.points[0]).toBeCloseTo(lx, 5);
    expect(line.points[1]).toBeCloseTo(ly, 5);
    expect(page(t).stamps![0].rot).toBeCloseTo(6, 5);
    const crop = page(t).crop!;
    for (const [px, py] of [
      [0.1, 0.1],
      [0.9, 0.9],
    ] as const) {
      const [x, y] = seen(px, py, 6);
      expect(x).toBeGreaterThanOrEqual(crop.x - 1e-9);
      expect(y).toBeGreaterThanOrEqual(crop.y - 1e-9);
    }
  });
});
