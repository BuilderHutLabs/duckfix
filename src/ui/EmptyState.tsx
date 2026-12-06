import { DuckArt } from './DuckLogo';

/**
 * An empty place (no documents, nothing found, an empty folder, no pages): the duck gently
 * swaying, a short title and line, and the one thing worth doing next.
 */
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: { label: string; run(): void } }) {
  return (
    <div className="empty-state" role="status">
      <span className="empty-duck" aria-hidden="true">
        <DuckArt size={76} />
      </span>
      <strong className="empty-title">{title}</strong>
      {text && <p className="empty-text">{text}</p>}
      {action && (
        <button type="button" className="btn empty-action" onClick={action.run}>
          {action.label}
        </button>
      )}
    </div>
  );
}
