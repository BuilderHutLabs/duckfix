import { loadExportOptions, sizeLimit, sizeStart } from '../../src/export/options';

const storage = (v: unknown) => ({ getItem: () => JSON.stringify(v), setItem: () => {} });

describe('save options', () => {
  it('the file size choice is remembered', () => {
    expect(loadExportOptions(storage({ size: 'office', ocr: true, format: 'jpg' }))).toEqual({
      size: 'office',
      ocr: true,
      format: 'jpg',
      customMb: 2,
    });
  });

  it('"Mniejszy plik" and the 1 MB size of earlier versions become "Do urzędu"; nothing chosen is "Najlepsza jakość"', () => {
    expect(loadExportOptions(storage({ compress: true, ocr: false, format: 'pdf' })).size).toBe('office');
    expect(loadExportOptions(storage({ size: 'small' })).size).toBe('office');
    expect(loadExportOptions(storage({ compress: false })).size).toBe('best');
    expect(loadExportOptions(null).size).toBe('best');
  });
});

describe('"Własny limit" (own size limit)', () => {
  it('is remembered with its number of MB, kept within 0.5–50 MB', () => {
    expect(loadExportOptions(storage({ size: 'custom', customMb: 3 }))).toMatchObject({ size: 'custom', customMb: 3 });
    expect(loadExportOptions(storage({ size: 'custom', customMb: 0.1 })).customMb).toBe(0.5);
    expect(loadExportOptions(storage({ size: 'custom', customMb: 900 })).customMb).toBe(50);
    expect(loadExportOptions(storage({ size: 'custom', customMb: 'x' })).customMb).toBe(2);
  });

  it('the limit in bytes, a little under the MB shown (as the fixed sizes are)', () => {
    expect(sizeLimit({ size: 'custom', customMb: 2, ocr: false, format: 'pdf' })).toBe(1_990_000);
    expect(sizeLimit({ size: 'office', customMb: 2, ocr: false, format: 'pdf' })).toBe(4_990_000);
    expect(sizeLimit({ size: 'best', customMb: 2, ocr: false, format: 'pdf' })).toBe(Infinity);
  });

  it('a small limit starts a step smaller (like "Do urzędu")', () => {
    expect(sizeStart({ size: 'custom', customMb: 2, ocr: false, format: 'pdf' })).toBe(1);
    expect(sizeStart({ size: 'custom', customMb: 20, ocr: false, format: 'pdf' })).toBe(0);
  });
});
