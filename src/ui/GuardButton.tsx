import type { ButtonHTMLAttributes } from 'react';
import { nope } from './motion';

/**
 * A button that may not work right now (Cofnij with nothing to undo, Zapisz PDF while the pages are
 * checked): it stays tappable and, when it cannot, shakes "not now" instead of ignoring the finger.
 */
export function GuardButton({
  can,
  onRun,
  className = '',
  ...rest
}: { can: boolean; onRun(): void } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'disabled'>) {
  return (
    <button
      type="button"
      {...rest}
      className={can ? className : `${className} is-off`}
      aria-disabled={!can}
      onClick={(e) => (can ? onRun() : nope(e.currentTarget))}
    />
  );
}
