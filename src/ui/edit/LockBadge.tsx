import { strings } from '../strings';

/** The small lock on a locked item in "Edytuj" (never in the saved file). */
export function LockBadge() {
  return (
    <span className="lock-badge" aria-label={strings.lockedItem} role="img">
      <svg
        viewBox="0 0 24 24"
        width="12"
        height="12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
    </span>
  );
}
