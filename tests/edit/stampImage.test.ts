// @vitest-environment node
import { createCanvas } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it } from 'vitest';
import { STAMP_FONT, stampImage } from '../../src/edit/stampImage';

beforeAll(() => {
  // the stamp is drawn on a real canvas, as in the browser
  (globalThis as { document?: unknown }).document = { createElement: () => createCanvas(1, 1) };
});

/** Width of the picture in pixels (read from the PNG header). */
function pngWidth(src: string): number {
  const bytes = Buffer.from(src.split(',')[1], 'base64');
  return bytes.readUInt32BE(16);
}

/** Dots per inch on a printed A4 page, where the stamp goes `share` of the page wide (as PagePreview puts it). */
const dpiOnA4 = (src: string, share: number) => pngWidth(src) / ((share * 210) / 25.4);

describe('ready-made stamp picture', () => {
  it('is sharp on a printed A4 page: at least 300 dpi at the size it is put on', () => {
    const day = new Date(2026, 11, 11);
    for (const kind of ['copy', 'filed', 'paid', 'received'] as const) {
      expect(dpiOnA4(stampImage(kind, 'red', day).src, 0.3)).toBeGreaterThanOrEqual(300);
    }
    expect(dpiOnA4(stampImage('certified', 'blue', day).src, 0.36)).toBeGreaterThanOrEqual(300);
  });

  it('its shape (width / height) does not change with the sharpness', () => {
    const { src, aspect } = stampImage('paid', 'red', new Date(2026, 11, 11));
    const bytes = Buffer.from(src.split(',')[1], 'base64');
    expect(aspect).toBeCloseTo(bytes.readUInt32BE(16) / bytes.readUInt32BE(20), 2);
    expect(aspect).toBeGreaterThan(1.5);
    expect(aspect).toBeLessThan(4);
  });

  it('drawn in the app font (IBM Plex Sans), so it looks the same on every phone', () => {
    expect(STAMP_FONT).toMatch(/^"IBM Plex Sans"/);
  });

  it('"Wpłynęło" with a case number is drawn as wide as it needs', () => {
    const day = new Date(2026, 11, 11);
    const blank = stampImage('received', 'blue', day);
    const long = stampImage('received', 'blue', day, 'DF/2026/000000009/XYZ');
    expect(pngWidth(long.src)).toBeGreaterThan(pngWidth(blank.src));
  });
});
