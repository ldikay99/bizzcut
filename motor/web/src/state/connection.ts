// API reachability. Network failures (and proxy 502/503/504) flip the app to "reconnecting": a health probe
// retries with backoff (1, 2, 4, 8 s), right away when the window gets focus or the network comes back, and,
// once the server answers, everything that registered with onReconnect runs (reload the project, flush unsaved
// edits, refresh lists, reopen the events socket).
import { create } from 'zustand';

interface ConnectionState {
  online: boolean;
  /** when the server became unreachable */
  since: number | null;
  /** epoch ms of the next automatic attempt */
  nextRetry: number | null;
  attempts: number;
}

export const useConnection = create<ConnectionState>(() => ({ online: true, since: null, nextRetry: null, attempts: 0 }));

const listeners = new Set<() => void>();
let timer: number | undefined;
let probing = false;
let healthUrl = '/api/health';

export function setHealthUrl(url: string) {
  healthUrl = url;
}

export function onReconnect(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function reportNetworkError() {
  const s = useConnection.getState();
  if (!s.online) return;
  useConnection.setState({ online: false, since: Date.now(), attempts: 0 });
  schedule(1000);
}

export function reportOk() {
  if (useConnection.getState().online) return;
  window.clearTimeout(timer);
  useConnection.setState({ online: true, since: null, nextRetry: null, attempts: 0 });
  listeners.forEach((f) => {
    try {
      f();
    } catch {
      /* a listener must not stop the others */
    }
  });
}

// back from sleep / another window / a network change: do not wait for the next backoff step
if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof window.addEventListener === 'function') {
  const now = () => {
    if (!useConnection.getState().online) void probe();
  };
  window.addEventListener('online', now);
  window.addEventListener('focus', now);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && now());
}

function schedule(ms: number) {
  window.clearTimeout(timer);
  useConnection.setState({ nextRetry: Date.now() + ms });
  timer = window.setTimeout(() => void probe(), ms);
}

/** Try the server now (also the "Retry now" button). */
export async function probe() {
  if (probing) return;
  probing = true;
  try {
    const token = localStorage.getItem('reel.token');
    const res = await fetch(healthUrl, { cache: 'no-store', headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (res.ok) {
      reportOk();
      return;
    }
    throw new Error(String(res.status));
  } catch {
    const attempts = useConnection.getState().attempts + 1;
    useConnection.setState({ attempts });
    schedule(Math.min(8000, 1000 * 2 ** Math.min(attempts, 3)));
  } finally {
    probing = false;
  }
}

/** A response that means "the server is not there" rather than "the server said no". */
export function isUnreachable(status: number, contentType: string | null, bodyText: string): boolean {
  if (status === 502 || status === 503 || status === 504) return true;
  // the dev proxy answers 500 with an empty / non-JSON body when the API process is down
  return status === 500 && !(contentType ?? '').includes('json') && bodyText.trim() === '';
}
