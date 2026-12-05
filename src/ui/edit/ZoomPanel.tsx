import { useState } from 'react';
import { storageKey } from '../../config';
import { strings } from '../strings';
import { Icon } from './icons';

const KEY = storageKey('duckfix-zoom-panel');
const MAG = 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.3-4.3';

const Line = ({ d, size = 18, width = 2 }: { d: string; size?: number; width?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

/**
 * Zoom of the page (preview and Edytuj) at the right edge: "+", the level, "−" and "Dopasuj" in a
 * column, hidden into a small handle with a magnifier. Whether it is hidden is remembered.
 */
export function ZoomPanel({ z, max, onIn, onOut, onFit }: { z: number; max: number; onIn(): void; onOut(): void; onFit(): void }) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== '0';
    } catch {
      return true;
    }
  });
  const show = (v: boolean) => {
    setOpen(v);
    try {
      localStorage.setItem(KEY, v ? '1' : '0');
    } catch {
      // private mode: remembered for now only
    }
  };
  if (!open) {
    return (
      <button type="button" className="zoom-handle" aria-label={strings.zoomShow} title={strings.zoomShow} onClick={() => show(true)}>
        <Line d={MAG} size={17} />
        {z > 1 ? <span className="zoom-handle-level">{Math.round(z * 100)}%</span> : <Line d="M15 6l-6 6 6 6" size={12} width={2.6} />}
      </button>
    );
  }
  return (
    <div className="zoom-panel" role="group" aria-label={strings.zoomLevel}>
      <button type="button" className="zoom-hide" aria-label={strings.zoomHide} title={strings.zoomHide} onClick={() => show(false)}>
        <Line d="M9 6l6 6-6 6" size={14} width={2.6} />
      </button>
      <button type="button" aria-label={strings.zoomIn} title={strings.zoomIn} disabled={z >= max} onClick={onIn}>
        <Icon name="plus" size={20} />
      </button>
      <span className="zoom-level">{Math.round(z * 100)}%</span>
      <button type="button" aria-label={strings.zoomOut} title={strings.zoomOut} disabled={z <= 1} onClick={onOut}>
        <Icon name="minus" size={20} />
      </button>
      {z > 1 && (
        <>
          <span className="zoom-sep" aria-hidden="true" />
          <button type="button" aria-label={strings.zoomFit} title={strings.zoomFit} onClick={onFit}>
            <Icon name="fit" size={19} />
          </button>
        </>
      )}
    </div>
  );
}
