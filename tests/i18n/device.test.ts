import { DICTS, LANGS, setLanguage, strings } from '../../src/i18n';
import { DEVICE_TEXTS, detectDevice } from '../../src/i18n/device';

const PHONE: Record<string, RegExp> = { pl: /telefon/i, en: /phone/i, de: /handy|telefon/i, es: /teléfono|móvil/i };
const FINGER: Record<string, RegExp> = { pl: /palc|dotkn/i, en: /finger|\btap\b/i, de: /finger|\btippe/i, es: /dedo|\btoca\b|\btoque\b/i };
const call = (f: (...a: unknown[]) => unknown): string => {
  try {
    return String(f(3, []));
  } catch {
    return String(f('3', '4'));
  }
};
const text = (v: unknown): string =>
  typeof v === 'function' ? call(v as never) : Array.isArray(v) ? v.join(' ') : typeof v === 'string' ? v : JSON.stringify(v);

function deviceIs(mouse: boolean, side: number) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: mouse && q.includes('pointer: fine'), media: q }));
  vi.stubGlobal('screen', { width: side, height: side * 1.5 });
}
afterEach(() => {
  vi.unstubAllGlobals();
  setLanguage('pl');
});

describe('texts for the device in hand', () => {
  it('a phone, a tablet and a computer are told apart', () => {
    deviceIs(false, 390);
    expect(detectDevice()).toEqual({ big: false, mouse: false });
    deviceIs(false, 800);
    expect(detectDevice()).toEqual({ big: true, mouse: false });
    deviceIs(true, 1080);
    expect(detectDevice()).toEqual({ big: true, mouse: true });
  });

  it('a tablet is not called a phone, but is still touched with a finger', () => {
    deviceIs(false, 800);
    setLanguage('pl');
    expect(strings.homeTagline).toBe('Skaner i edytor PDF');
    expect(strings.privacyNote).not.toMatch(/telefon/);
    expect(strings.penHint).toBe(DICTS.pl.penHint);
  });

  it('back on a phone the texts are the phone ones', () => {
    deviceIs(true, 1080);
    setLanguage('pl');
    expect(strings.penHint).not.toMatch(/palcem/);
    deviceIs(false, 390);
    setLanguage('pl');
    expect(strings.penHint).toBe(DICTS.pl.penHint);
    expect(strings.homeTagline).toBe(DICTS.pl.homeTagline);
  });

  // what is about a phone by itself: phone numbers, the diagnostics, the choice of columns "on a phone"
  const ABOUT_PHONES = [
    'redactHelpList',
    'qrCardPhone',
    'qrBadPhone',
    'quickKinds',
    'diagPower',
    'diagPowerLow',
    'diagIphoneNote',
    'gridPerRow',
  ];
  it.each(LANGS)('%s: on a computer no text speaks of a phone in hand or of a finger', (lang) => {
    deviceIs(true, 1080);
    setLanguage(lang);
    const bad = Object.entries(strings)
      .filter(([, v]) => typeof v !== 'object' || Array.isArray(v))
      .filter(([k]) => !ABOUT_PHONES.includes(k))
      .filter(([, v]) => PHONE[lang].test(text(v)) || FINGER[lang].test(text(v)))
      .map(([k, v]) => `${k}: ${text(v)}`);
    expect(bad).toEqual([]);
  });

  it('every language changes the same texts', () => {
    for (const kind of ['big', 'mouse'] as const) {
      const pl = Object.keys(DEVICE_TEXTS.pl[kind]).sort();
      for (const l of LANGS) expect(Object.keys(DEVICE_TEXTS[l][kind]).sort()).toEqual(pl);
    }
  });
});
