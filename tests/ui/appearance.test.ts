import { beforeEach, describe, expect, it } from 'vitest';
import { gridSize, initTheme, motionPref, textSize } from '../../src/ui/theme';
import { motionOk } from '../../src/ui/motion';

const root = () => document.documentElement;

beforeEach(() => {
  localStorage.clear();
  for (const a of ['data-text', 'data-grid', 'data-motion']) root().removeAttribute(a);
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {} })) as unknown as typeof window.matchMedia;
});

describe('Rozmiar tekstu', () => {
  it('is Standardowy at first and puts nothing on the page', () => {
    expect(textSize.load()).toBe('normal');
    textSize.apply('normal', true);
    expect(root().hasAttribute('data-text')).toBe(false);
  });
  it('Duży is remembered and set on <html> at the next start', () => {
    textSize.apply('large', true);
    expect(root().getAttribute('data-text')).toBe('large');
    root().removeAttribute('data-text');
    initTheme();
    expect(root().getAttribute('data-text')).toBe('large');
  });
  it('a value it does not know is read as Standardowy', () => {
    localStorage.setItem(textSize.key, 'huge');
    expect(textSize.load()).toBe('normal');
  });
});

describe('Miniatury stron', () => {
  it('three in a row at first, two when chosen', () => {
    expect(gridSize.load()).toBe('3');
    gridSize.apply('2', true);
    expect(root().getAttribute('data-grid')).toBe('2');
    expect(gridSize.load()).toBe('2');
  });
});

describe('Ogranicz animacje', () => {
  it('off: things move (the phone does not ask for less)', () => {
    expect(motionOk()).toBe(true);
  });
  it('on: nothing moves, even when the phone allows it', () => {
    motionPref.apply('reduced', true);
    expect(root().getAttribute('data-motion')).toBe('reduced');
    expect(motionOk()).toBe(false);
  });
});
