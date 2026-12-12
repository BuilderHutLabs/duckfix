import { turnBox, turnPage } from '../../src/edit/turn';
import type { Page } from '../../src/model/document';

const close = (a: object, b: object) => {
  for (const k of Object.keys(b)) expect((a as Record<string, number>)[k]).toBeCloseTo((b as Record<string, number>)[k]);
};

describe('turning a page turns what is on it', () => {
  it('a box turned 90° clockwise: its top-left corner goes to the top-right', () => {
    close(turnBox({ x: 0.1, y: 0.2, w: 0.3, h: 0.1 }, 90), { x: 0.7, y: 0.1, w: 0.1, h: 0.3 });
  });

  it('180° and −90°', () => {
    close(turnBox({ x: 0.1, y: 0.2, w: 0.3, h: 0.1 }, 180), { x: 0.6, y: 0.7, w: 0.3, h: 0.1 });
    close(turnBox({ x: 0.1, y: 0.2, w: 0.3, h: 0.1 }, -90), { x: 0.2, y: 0.6, w: 0.1, h: 0.3 });
  });

  it('four quarter turns bring everything back', () => {
    const b = { x: 0.13, y: 0.27, w: 0.31, h: 0.12 };
    let t = b;
    for (let i = 0; i < 4; i++) t = turnBox(t, 90);
    close(t, b);
  });

  const page = (extra: Partial<Page>): Page => ({
    id: 'p',
    source: { kind: 'image', fileId: 'f' },
    rotation: 0,
    skewDeg: 0,
    flags: [],
    autoRotation: null,
    analyzed: true,
    ...extra,
  });

  it('covers, pen points, arrows and the crop follow the page', () => {
    const p = turnPage(
      page({
        crop: { x: 0, y: 0, w: 0.5, h: 1 },
        marks: [
          { id: 'c', kind: 'cover', color: 'black', x: 0.1, y: 0.2, w: 0.3, h: 0.1 },
          { id: 'p', kind: 'pen', color: 'black', points: [0.1, 0.2, 0.3, 0.4] },
          { id: 'a', kind: 'arrow', color: 'red', x: 0.1, y: 0.1, w: 0.2, h: 0 },
        ],
      }),
      90,
      0.7,
    );
    close(p.crop!, { x: 0, y: 0, w: 1, h: 0.5 });
    close(p.marks![0] as never, { x: 0.7, y: 0.1, w: 0.1, h: 0.3 });
    const pts = (p.marks![1] as { points: number[] }).points;
    [0.8, 0.1, 0.6, 0.3].forEach((v, i) => expect(pts[i]).toBeCloseTo(v));
    close(p.marks![2] as never, { x: 0.9, y: 0.1, w: 0, h: 0.2 });
  });

  it('text, ticks and signatures turn with the page: their real size stays, their centre follows, they lie at the new angle', () => {
    // portrait page, width 0.7 of its height; after a quarter turn it is landscape
    const p = turnPage(
      page({
        marks: [
          { id: 't', kind: 'text', text: 'Jan', color: 'black', size: 2, x: 0.1, y: 0.1, w: 0.2, h: 0.03 },
          { id: 'k', kind: 'check', color: 'black', x: 0.4, y: 0.4, w: 0.05, h: 0.035 },
        ],
        stamps: [{ id: 's', src: 'x', x: 0.5, y: 0.8, w: 0.2, h: 0.05, rot: 10 }],
      }),
      90,
      0.7,
    );
    const t = p.marks![0] as { x: number; y: number; w: number; h: number; rot?: number };
    expect(t.w).toBeCloseTo(0.2 * 0.7);
    expect(t.h).toBeCloseTo(0.03 / 0.7);
    expect(t.x + t.w / 2).toBeCloseTo(1 - 0.115);
    expect(t.y + t.h / 2).toBeCloseTo(0.2);
    expect(t.rot).toBe(90);
    expect(p.marks![1]).toMatchObject({ rot: 90 });
    expect(p.stamps![0]).toMatchObject({ rot: 100 });
    expect(p.stamps![0].w).toBeCloseTo(0.14);
  });

  it('turning back puts them straight again; half a turn puts them upside down like the page', () => {
    const text = {
      id: 't',
      kind: 'text' as const,
      text: 'Jan',
      color: 'black' as const,
      size: 2 as const,
      x: 0.1,
      y: 0.1,
      w: 0.2,
      h: 0.03,
    };
    const there = turnPage(page({ marks: [text], stamps: [{ id: 's', src: 'x', x: 0.1, y: 0.1, w: 0.2, h: 0.1 }] }), 90, 0.7);
    const back = turnPage(there, -90, 1 / 0.7);
    expect((back.marks![0] as { rot?: number }).rot ?? 0).toBe(0);
    expect(back.stamps![0].rot ?? 0).toBe(0);
    close(back.marks![0] as never, { x: 0.1, y: 0.1, w: 0.2, h: 0.03 });
    expect(turnPage(page({ marks: [text] }), 180, 0.7).marks![0]).toMatchObject({ rot: 180 });
    expect(turnPage(page({ marks: [text] }), -90, 0.7).marks![0]).toMatchObject({ rot: 270 });
  });
});

describe('the new shapes turn with the page', () => {
  it('a Linia like an arrow, a Numerek stays round, a Dymek keeps its tail on the spot', () => {
    const page = {
      id: 'p',
      source: { kind: 'image', fileId: 'f' },
      rotation: 0,
      marks: [
        { id: 'l', kind: 'line', color: 'black', x: 0.1, y: 0.2, w: 0.3, h: 0 },
        { id: 'n', kind: 'num', color: 'black', n: 1, x: 0.5, y: 0.5, w: 0.05, h: 0.0354 },
        { id: 'c', kind: 'callout', color: 'black', text: 'x', tx: 0.1, ty: 0.1, x: 0.5, y: 0.5, w: 0.2, h: 0.05 },
      ],
    } as unknown as Page;
    const [l, n, c] = turnPage(page, 90, 210 / 297).marks as unknown as Array<Record<string, number>>;
    close(l, { x: 0.8, y: 0.1, w: 0, h: 0.3 });
    // round on the page before and after: its real size kept
    expect(n.w).toBeCloseTo(0.05 * (210 / 297));
    expect(n.h).toBeCloseTo(0.0354 * (297 / 210));
    close(c, { tx: 0.9, ty: 0.1 });
  });
});
