import { describe, expect, it } from 'vitest';
import { HIGHLIGHT } from '../../src/edit/draw';
import { HIGHLIGHT_COLORS } from '../../src/model/document';
import { loadEditStyle, saveEditStyle, swapInRow } from '../../src/ui/edit/style';

describe('highlighter colours', () => {
  it('keeps the old five first and adds ten light ones, each with its own paint', () => {
    expect(HIGHLIGHT_COLORS.slice(0, 5)).toEqual(['yellow', 'green', 'pink', 'blue', 'orange']);
    expect(HIGHLIGHT_COLORS).toHaveLength(15);
    expect(new Set(HIGHLIGHT_COLORS.map((c) => HIGHLIGHT[c])).size).toBe(15);
  });

  it('the highlighter has its own row of five, remembered on the phone; a palette colour takes the chosen one’s place', () => {
    localStorage.clear();
    const s = loadEditStyle();
    expect(s.hlRow).toEqual(['yellow', 'green', 'pink', 'blue', 'orange']);
    saveEditStyle({ ...s, hlRow: swapInRow(s.hlRow, 'pink', 'mint') });
    expect(loadEditStyle().hlRow).toEqual(['yellow', 'green', 'mint', 'blue', 'orange']);
  });

  it('a broken saved row falls back to the five', () => {
    localStorage.clear();
    saveEditStyle({ ...loadEditStyle(), hlRow: ['yellow', 'yellow' as never, 'nope' as never] });
    expect(loadEditStyle().hlRow).toEqual(['yellow', 'green', 'pink', 'blue', 'orange']);
  });
});
