import { useAppStore } from './store';
import { strings } from './strings';
import { IconLook, IconRotate, IconSelect } from './icons';

/**
 * The floating capsule above the save bar: Zaznacz, Filtr, Obróć ("Zaznacz kilka" in Obróć). `side`: in
 * the panel of a wide window, under a heading.
 */
export function QuickActions({ side = false }: { side?: boolean }) {
  const s = useAppStore();
  if (s.selecting || s.tool !== null || s.doc.pages.length === 0 || s.busy === 'exporting' || s.exportReady) return null;

  const item = (label: string, icon: JSX.Element, run: () => void) => (
    <button type="button" className="quick-item" onClick={run}>
      {icon}
      <span>{label}</span>
    </button>
  );

  return (
    <div className="quick-wrap">
      {side && <h2 className="side-head">{strings.sidePages}</h2>}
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
