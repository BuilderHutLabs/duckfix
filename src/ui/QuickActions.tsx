import { useState } from 'react';
import { storageKey } from '../config';
import { useAppStore } from './store';
import { strings } from './strings';
import { IconLook, IconRotate, IconSelect } from './icons';

const TIP_KEY = storageKey('duckfix-tap-tip');

function tipSeen(): boolean {
  try {
    return localStorage.getItem(TIP_KEY) === '1';
  } catch {
    return true;
  }
}

/**
 * The floating capsule above the save bar: Zaznacz, Filtr, Obróć ("Zaznacz kilka" in Obróć).
 * Once, a tip says what a tap and a hold do on a page now.
 */
export function QuickActions() {
  const s = useAppStore();
  const [tip, setTip] = useState(() => !tipSeen());
  if (s.selecting || s.tool !== null || s.doc.pages.length === 0 || s.busy === 'exporting' || s.exportReady) return null;

  const closeTip = () => {
    setTip(false);
    try {
      localStorage.setItem(TIP_KEY, '1');
    } catch {
      /* private mode: shown again next time */
    }
  };
  const item = (label: string, icon: JSX.Element, run: () => void) => (
    <button type="button" className="quick-item" onClick={run}>
      {icon}
      <span>{label}</span>
    </button>
  );

  return (
    <div className="quick-wrap">
      {tip && !s.rotating && (
        <div className="tap-tip" role="status">
          <p>
            <strong>{strings.tapTipNew}</strong> {strings.tapTip}
          </p>
          <button type="button" className="tap-tip-ok" onClick={closeTip}>
            {strings.tapTipOk}
          </button>
        </div>
      )}
      <div className="quick-actions" role="group" aria-label={strings.quickActions}>
        {s.rotating ? (
          item(strings.rotatePick, <IconSelect size={19} />, () => s.toggleSelecting())
        ) : (
          <>
            {item(strings.select, <IconSelect size={19} />, () => s.toggleSelecting())}
            <span className="quick-sep" aria-hidden="true" />
            {item(strings.pageLook, <IconLook size={19} />, () => s.openFilterSheet(s.doc.pages.map((p) => p.id)))}
            <span className="quick-sep" aria-hidden="true" />
            {item(strings.rotate, <IconRotate size={19} />, () => s.startRotating())}
          </>
        )}
      </div>
    </div>
  );
}
