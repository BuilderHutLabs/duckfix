/**
 * Diagnostyka: what is known about the app, the person's data and the phone, and what needs fixing.
 * Plain values here (gathered by the screen), small pure helpers to read them.
 */

/** What Chrome tells on request (its "client hints"): the real system version and the phone model. */
export interface PlatformHints {
  platform?: string;
  platformVersion?: string;
  model?: string;
}

/** The system from the hints, where they say more than the user agent (Chrome freezes "Android 10" there). */
function osFromHints(h: PlatformHints | undefined): string | null {
  const major = Number(h?.platformVersion?.split('.')[0]);
  if (!h?.platform || !Number.isFinite(major) || !h.platformVersion) return null;
  const model = h.model ? ` (${h.model})` : '';
  if (h.platform === 'Android') return `Android ${major}${model}`;
  if (h.platform === 'Windows') return major >= 13 ? 'Windows 11' : 'Windows 10';
  if (h.platform === 'macOS') return `macOS ${major}`;
  return null;
}

/**
 * The iPhone's system version. From iOS 26 Safari freezes "iPhone OS 18_6" in its user agent, but its
 * own version (Version/26.1) is the system's: that one is taken there.
 */
function iosVersion(ua: string): string {
  const safari = ua.match(/Version\/(\d+(?:\.\d+)?)/)?.[1];
  if (safari && Number(safari.split('.')[0]) >= 26) return safari;
  return (ua.match(/OS (\d+)[._](\d+)/) ?? []).slice(1, 3).join('.');
}

/**
 * The phone's system and browser, readable ("Android 15 · Chrome 158"), from its user agent and,
 * where Chrome gives them, its hints (the real Android version and the model).
 */
export function parseUA(ua: string, hints?: PlatformHints): string {
  const os =
    ua.match(/Android (\d+(?:\.\d+)?)/)?.[1] !== undefined
      ? `Android ${ua.match(/Android (\d+(?:\.\d+)?)/)![1]}`
      : /iPhone|iPad|iPod/.test(ua)
        ? `iOS ${iosVersion(ua)}`.trim()
        : /Windows NT/.test(ua)
          ? 'Windows'
          : /Mac OS X/.test(ua)
            ? 'macOS'
            : /CrOS/.test(ua)
              ? 'ChromeOS'
              : /Linux/.test(ua)
                ? 'Linux'
                : '';
  const browser = (() => {
    const m = (re: RegExp) => ua.match(re)?.[1];
    if (m(/EdgA?\/(\d+)/)) return `Edge ${m(/EdgA?\/(\d+)/)}`;
    if (m(/SamsungBrowser\/(\d+)/)) return `Samsung Internet ${m(/SamsungBrowser\/(\d+)/)}`;
    if (m(/(?:Firefox|FxiOS)\/(\d+)/)) return `Firefox ${m(/(?:Firefox|FxiOS)\/(\d+)/)}`;
    if (m(/CriOS\/(\d+)/)) return `Chrome ${m(/CriOS\/(\d+)/)}`;
    if (m(/Chrome\/(\d+)/)) return `Chrome ${m(/Chrome\/(\d+)/)}`;
    if (/Safari\//.test(ua) && m(/Version\/(\d+(?:\.\d+)?)/)) return `Safari ${m(/Version\/(\d+(?:\.\d+)?)/)}`;
    return '';
  })();
  return [osFromHints(hints) ?? os, browser].filter(Boolean).join(' · ') || ua.slice(0, 60);
}

/** Which app this is: the test link, the live one, or a developer's own copy. */
export function channelOf(ns: string, dev: boolean): 'v2' | 'live' | 'dev' {
  if (dev) return 'dev';
  return ns ? 'v2' : 'live';
}

export type Issue = 'update' | 'persist' | 'ocr';

/** What needs fixing, most important first (Do poprawy). Unknown (undefined) is not a problem. */
export function issuesOf(s: { updateWaiting: boolean; persisted?: boolean; ocrMissing?: number }): Issue[] {
  const out: Issue[] = [];
  if (s.updateWaiting) out.push('update');
  if (s.persisted === false) out.push('persist');
  if (s.ocrMissing) out.push('ocr');
  return out;
}

/** "48 MB", "1,2 GB", "10 GB": sizes for people. */
export function sizeText(bytes: number, lang: string): string {
  const gb = bytes / 1e9;
  if (gb >= 1) return `${new Intl.NumberFormat(lang, { maximumFractionDigits: gb >= 10 ? 0 : 1 }).format(gb)} GB`;
  return `${Math.max(bytes > 0 ? 1 : 0, Math.round(bytes / 1e6))} MB`;
}

/** The phone looked at from Safari on an iPhone/iPad, not installed: its data is the most at risk. */
export function iPhoneInBrowser(ua: string, installed: boolean): boolean {
  return !installed && /iPhone|iPad|iPod/.test(ua);
}
