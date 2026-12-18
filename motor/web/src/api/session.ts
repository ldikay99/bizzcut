// Signing the editor in. A server reachable from other machines asks for a token once (REEL_TOKEN, or a tenant's
// token); the server answers with an httpOnly cookie, so <video>, <img>, the events socket and downloads work without
// a token in any URL and no script of the page can read it. A token left in localStorage ("reel.token", set by hand or
// by a test) is exchanged for that cookie on start and then removed.
import { create } from 'zustand';

const TOKEN_KEY = 'reel.token';

export const useSignIn = create<{ needed: boolean; error: string | null }>(() => ({ needed: false, error: null }));

/** A request came back 401 (the server wants a token): show the sign-in screen. */
export function signInNeeded(): void {
  if (!useSignIn.getState().needed) useSignIn.setState({ needed: true });
}

async function post(base: string, token: string): Promise<{ ok: boolean; status: number; error: string | null }> {
  const res = await fetch(`${base}/api/session`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  let error: string | null = null;
  if (!res.ok) {
    try {
      error = String(((await res.json()) as { error?: unknown }).error ?? '') || null;
    } catch {
      error = null;
    }
  }
  return { ok: res.ok, status: res.status, error };
}

let ready: Promise<void> | null = null;

/** Resolves once a stored token (if any) was exchanged for the session cookie; every request waits for it. */
export function sessionReady(base = ''): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    let token: string | null = null;
    try {
      token = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
    } catch {
      token = null;
    }
    if (!token) return;
    try {
      const r = await post(base, token);
      // signed in (or a wrong token: the sign-in screen asks again): never kept where a script could read it
      if (r.ok || r.status === 401 || r.status === 403) localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* server unreachable: the token stays for the next start */
    }
  })();
  return ready;
}

/** Sign in with a token typed by the user; null when it worked, else why not. */
export async function signIn(token: string, base = ''): Promise<string | null> {
  const t = token.trim();
  if (!t) return 'Enter the access token';
  try {
    const r = await post(base, t);
    if (r.ok) {
      useSignIn.setState({ needed: false, error: null });
      return null;
    }
    return r.error ?? `Sign-in failed (${r.status})`;
  } catch {
    return 'The server is not answering';
  }
}

export async function signOut(base = ''): Promise<void> {
  await fetch(`${base}/api/session`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => undefined);
}
