import { describe, expect, it } from 'vitest';
import { strings } from '../../src/ui/strings';
import { channelOf, iPhoneInBrowser, issuesOf, parseUA, sizeText } from '../../src/diagnostics/info';

const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const WINDOWS_EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0';
const SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36';

describe('Diagnostyka: what is shown', () => {
  it('the system and browser, readable', () => {
    expect(parseUA(ANDROID_CHROME)).toBe('Android 15 · Chrome 158');
    expect(parseUA(IPHONE_SAFARI)).toBe('iOS 18.2 · Safari 18.2');
    expect(parseUA(WINDOWS_EDGE)).toBe('Windows · Edge 158');
    expect(parseUA(SAMSUNG)).toBe('Android 14 · Samsung Internet 27');
  });

  it('which app: the test link, the live one, a developer copy', () => {
    expect(channelOf('duckfix-v2', false)).toBe('v2');
    expect(channelOf('', false)).toBe('live');
    expect(channelOf('', true)).toBe('dev');
  });

  it('what to fix, the newer version first; what is unknown is not a problem', () => {
    expect(issuesOf({ updateWaiting: true, persisted: false, ocrMissing: 3 })).toEqual(['update', 'persist', 'ocr']);
    expect(issuesOf({ updateWaiting: false, persisted: true, ocrMissing: 0 })).toEqual([]);
    expect(issuesOf({ updateWaiting: false })).toEqual([]);
  });

  it('sizes for people', () => {
    expect(sizeText(48_200_000, 'pl')).toBe('48 MB');
    expect(sizeText(10_737_418_240, 'pl')).toBe('11 GB');
    expect(sizeText(1_200_000_000, 'pl')).toBe('1,2 GB');
    expect(sizeText(0, 'pl')).toBe('0 MB');
  });

  it('an iPhone in Safari (not installed) gets the advice to add it to the home screen', () => {
    expect(iPhoneInBrowser(IPHONE_SAFARI, false)).toBe(true);
    expect(iPhoneInBrowser(IPHONE_SAFARI, true)).toBe(false);
    expect(iPhoneInBrowser(ANDROID_CHROME, false)).toBe(false);
  });

  it('Chrome freezes "Android 10" in its user agent: the real version and model come from its hints', () => {
    const frozen = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36';
    expect(parseUA(frozen)).toBe('Android 10 · Chrome 158');
    expect(parseUA(frozen, { platform: 'Android', platformVersion: '15.0.0', model: 'SM-S921B' })).toBe(
      'Android 15 (SM-S921B) · Chrome 158',
    );
    expect(parseUA(WINDOWS_EDGE, { platform: 'Windows', platformVersion: '15.0.0' })).toBe('Windows 11 · Edge 158');
    expect(parseUA(WINDOWS_EDGE, { platform: 'Windows', platformVersion: '10.0.0' })).toBe('Windows 10 · Edge 158');
    expect(parseUA(IPHONE_SAFARI, {})).toBe('iOS 18.2 · Safari 18.2'); // no hints there: as before
  });

  it('Safari from iOS 26 freezes "iPhone OS 18_6": the real version is its own (Version/26), as they match', () => {
    const ios26 =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
    expect(parseUA(ios26)).toBe('iOS 26.1 · Safari 26.1');
    expect(parseUA(IPHONE_SAFARI)).toBe('iOS 18.2 · Safari 18.2'); // before 26 the system version is real
  });
});

describe('Moc telefonu without the memory (Safari does not tell it)', () => {
  it('says only the cores, no "?"', () => {
    expect(strings.diagPowerDetail('6', '')).toBe('6 rdzeni');
    expect(strings.diagPowerDetail('8', strings.diagMemoryAtLeast(4))).toBe('8 rdzeni, co najmniej 4 GB pamięci');
  });
});
