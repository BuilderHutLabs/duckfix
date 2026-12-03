import { useEffect, useState } from 'react';
import { useAppStore } from './store';
import { strings } from './strings';
import { useBackdropClose } from './backdrop';
import { useBackLayer } from './backStack';
import { IconEye, IconEyeOff } from './icons';

/** A locked PDF ("Odblokuj"): its password, typed to open it. */
export function PasswordPrompt() {
  const { passwordAsk, unlockWith, cancelPassword } = useAppStore();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const backdrop = useBackdropClose(cancelPassword);
  useBackLayer(true, cancelPassword);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancelPassword();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [cancelPassword]);
  if (!passwordAsk) return null;
  const go = () => password && void unlockWith(password);
  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={strings.passwordTitle}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{strings.passwordTitle}</h2>
        <p className="sheet-sub">{strings.passwordAsk(passwordAsk.name)}</p>
        <span className="sheet-name sheet-password">
          <input
            type={show ? 'text' : 'password'}
            aria-label={strings.passwordField}
            placeholder={strings.passwordField}
            aria-invalid={passwordAsk.wrong}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && go()}
            autoComplete="current-password"
            enterKeyHint="go"
            autoFocus
          />
          <button
            type="button"
            className="sheet-eye"
            aria-label={show ? strings.passwordHide : strings.passwordShow}
            aria-pressed={show}
            onClick={() => setShow(!show)}
          >
            {show ? <IconEyeOff size={20} /> : <IconEye size={20} />}
          </button>
        </span>
        {passwordAsk.wrong && <p className="sheet-error">{strings.passwordWrong}</p>}
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={cancelPassword}>
            {strings.cancel}
          </button>
          <button type="button" className="btn btn-primary" disabled={!password} onClick={go}>
            {strings.passwordOpen}
          </button>
        </div>
      </div>
    </div>
  );
}
