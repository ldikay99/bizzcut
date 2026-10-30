import { useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { BrandMark } from '../brand/Brand';
import { signIn, useSignIn } from '../api/session';

/** Full screen sign-in, shown when the server asks for a token (a server reachable from other machines). */
export function SignInGate() {
  const needed = useSignIn((s) => s.needed);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!needed) return null;
  const submit = async () => {
    setBusy(true);
    const why = await signIn(token);
    setBusy(false);
    if (why) return setError(why);
    // everything loaded before signing in failed: start again signed in
    window.location.reload();
  };
  return (
    <div className="boot signin" role="dialog" aria-modal="true" aria-labelledby="signin-title" style={{ position: 'fixed', inset: 0, zIndex: 1000 }}>
      <form
        className="boot-inner"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <span className="boot-mark">
          <BrandMark size={44} />
        </span>
        <div className="reconnect-title" id="signin-title">
          Sign in
        </div>
        <div className="muted small">This server asks for an access token. Ask its owner for yours.</div>
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          autoFocus
          placeholder="Access token"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          aria-label="Access token"
          style={{ minWidth: 260 }}
        />
        {error && (
          <div className="small" role="alert" style={{ color: 'var(--danger, #e5484d)' }}>
            {error}
          </div>
        )}
        <button className="btn btn-small btn-primary" type="submit" disabled={busy}>
          {busy ? <Loader2 size={12} className="spin" /> : <KeyRound size={12} />} Sign in
        </button>
      </form>
    </div>
  );
}
