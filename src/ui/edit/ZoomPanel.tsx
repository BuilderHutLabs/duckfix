import { strings } from '../strings';

const FIT = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';

/**
 * Zoom of the page (preview and Edytuj) has no button of its own: two fingers, a double tap, or on
 * a computer Ctrl + the wheel or a double click. While zoomed, a small chip at the top shows the
 * level; a tap on it shows the whole page again.
 */
export function ZoomChip({ z, onFit }: { z: number; onFit(): void }) {
  if (z <= 1) return null;
  return (
    <button type="button" className="zoom-chip" aria-label={strings.zoomFit} title={strings.zoomFit} onClick={onFit}>
      <span>{Math.round(z * 100)}%</span>
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d={FIT} />
      </svg>
    </button>
  );
}
