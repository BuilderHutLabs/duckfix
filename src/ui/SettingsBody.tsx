import { useAppStore } from './store';
import { OfflineOcrRow } from './OfflineOcrRow';
import { strings } from './strings';
import { ThemePicker } from './ThemePicker';
import { openTour } from './DuckTour';

/**
 * The app settings, the same on the start screen (⚙) and in the editor (⋯ → Ustawienia): the two
 * switches for opening files, language and look, the helper again and the diagnostics.
 */
export function SettingsBody({ onDone }: { onDone(): void }) {
  const { deskew, setDeskew, autoRotate, setAutoRotate, openDiagnostics } = useAppStore();
  return (
    <>
      <label className="switch-row">
        <input type="checkbox" checked={deskew} onChange={(e) => setDeskew(e.target.checked)} />
        <span>{strings.deskew}</span>
      </label>
      <label className="switch-row">
        <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} />
        <span>{strings.autoRotate}</span>
      </label>
      <p className="settings-hint">{strings.deskewHint}</p>
      <div className="menu-sep" />
      <OfflineOcrRow />
      {typeof caches !== 'undefined' && <div className="menu-sep" />}
      <ThemePicker />
      <div className="menu-sep" />
      <button
        type="button"
        className="menu-item"
        onClick={() => {
          onDone();
          openTour();
        }}
      >
        {strings.tourAgain}
      </button>
      <button
        type="button"
        className="menu-item"
        onClick={() => {
          onDone();
          openDiagnostics();
        }}
      >
        {strings.diagnostics}
      </button>
    </>
  );
}
