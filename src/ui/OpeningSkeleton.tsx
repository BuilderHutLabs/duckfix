import { strings } from './strings';

/** How many empty pages the skeleton shows (the real count is not known until the file is read). */
const PAGES = 9;

/**
 * While a file is being read from the start screen: the editor's shape at once (a bar, the document
 * line, pages as soft grey sheets with light sweeping over them), instead of waiting on "Otwieram…".
 * It comes in after a moment, so a quick open does not flash it.
 */
export function OpeningSkeleton() {
  return (
    <div className="opening-skeleton" role="status" aria-live="polite">
      <span className="visually-hidden">{strings.opening}</span>
      <div className="sk-bar" aria-hidden="true">
        <i className="sk-pill" />
        <i className="sk-pill wide" />
        <span />
        <i className="sk-pill" />
        <i className="sk-pill" />
      </div>
      <div className="sk-line" aria-hidden="true">
        <i />
        <i className="short" />
      </div>
      <div className="sk-grid" aria-hidden="true">
        {Array.from({ length: PAGES }, (_, i) => (
          <div key={i} className="sk-cell" style={{ animationDelay: `${120 + i * 45}ms` }}>
            <i className="thumb-pending" />
          </div>
        ))}
      </div>
    </div>
  );
}
