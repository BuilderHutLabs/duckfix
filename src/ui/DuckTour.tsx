import { useState, useSyncExternalStore } from 'react';
import { resetTips } from './Tips';
import { storageKey } from '../config';
import { DuckArt } from './DuckLogo';
import { strings } from './strings';
import { IconCamera, IconLock, IconRotate } from './icons';
import { privacyHref } from './SettingsRows';
import { currentLanguage } from '../i18n';
import { useBackLayer } from './backStack';

// the welcome card counts as seen for those who saw the last tour
const TOUR_KEY = storageKey('duckfix-tour3');

function seen(): boolean {
  try {
    return localStorage.getItem(TOUR_KEY) === '1';
  } catch {
    return true; // no storage: do not nag on every start
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(TOUR_KEY, '1');
  } catch {
    /* private mode */
  }
}

/** Asked again from the settings ("Pokaż pomocnika"); a tiny store so the settings can open it. */
let again = 0;
const listeners = new Set<() => void>();
export function openTour(): void {
  resetTips(); // the tips in place come back too
  again++;
  listeners.forEach((l) => l());
}
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

/**
 * First start (and on request): one card from the duck says what the app does; the rest comes as
 * tips in place, one thing at a time.
 */
export function DuckTour({ delayed = false, auto = true }: { delayed?: boolean; auto?: boolean }) {
  const asked = useSyncExternalStore(subscribe, () => again);
  const [shownFor, setShownFor] = useState(() => (seen() ? again : -1));
  // the first show comes by itself only where `auto` (the start screen); asked for, it comes anywhere
  const open = shownFor !== asked && (auto || shownFor !== -1 || asked > 0);
  const close = () => {
    markSeen();
    setShownFor(asked);
  };
  useBackLayer(open, close); // the phone's Back closes the card
  if (!open) return null;
  // only the first, automatic show waits for the launch splash; asked from the settings it comes at once
  const wait = delayed && shownFor === -1;

  return (
    <div className={wait ? 'tour tour-delayed' : 'tour'} role="dialog" aria-modal="true" aria-label={strings.tourTitle}>
      <div className="tour-card welcome-card">
        <div className="welcome-head">
          <DuckArt size={56} />
          <div>
            <h2 className="welcome-title">{strings.welcomeTitle}</h2>
            <p className="welcome-lead">{strings.welcomeLead}</p>
          </div>
        </div>
        <ul className="welcome-points">
          {strings.welcomePoints.map((t, i) => (
            <li key={t}>
              <span className="welcome-icon" aria-hidden="true">
                {[<IconCamera key="c" size={20} />, <IconRotate key="s" size={20} />, <IconLock key="l" size={20} />][i]}
              </span>
              {t}
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-primary welcome-start" onClick={close}>
          {strings.welcomeStart}
        </button>
        <p className="welcome-foot">{strings.welcomeFoot}</p>
        <a className="welcome-privacy" href={privacyHref(currentLanguage())} target="_blank" rel="noopener">
          {strings.privacyPolicy}
        </a>
      </div>
    </div>
  );
}
