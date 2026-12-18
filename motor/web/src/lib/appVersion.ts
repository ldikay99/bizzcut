// A tab opened before a deploy keeps running the old scripts until it is reloaded (the editor is lazy-loaded once).
// The page's main script name changes with every build, so a tab compares the one it runs with the one the server
// serves now (index.html is served with no-cache, so this costs one small revalidated request) and offers a reload.
import { useEffect, useState } from 'react';

/** how often an open tab checks for a new build, besides when it comes back to the foreground */
const EVERY_MS = 2 * 60 * 1000;

const MAIN = /assets\/index-[A-Za-z0-9_-]+\.js/;

/** The main script of a page's HTML (null when there is none, e.g. the dev server). */
export function mainScript(html: string): string | null {
  return MAIN.exec(html)?.[0] ?? null;
}

/** A newer build is served: both names are known and they differ. */
export function isNewBuild(running: string | null, served: string | null): boolean {
  return !!running && !!served && running !== served;
}

function running(): string | null {
  for (const s of Array.from(document.querySelectorAll('script[src]'))) {
    const m = mainScript((s as HTMLScriptElement).src);
    if (m) return m;
  }
  return null;
}

/** True once the server serves a newer build than this tab runs. */
export function useNewBuild(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const mine = running();
    if (!mine) return;
    let stop = false;
    const check = () => {
      if (stop || document.visibilityState !== 'visible') return;
      fetch(`${import.meta.env.BASE_URL}`, { cache: 'no-cache', credentials: 'include' })
        .then((r) => (r.ok ? r.text() : ''))
        .then((html) => {
          if (!stop && isNewBuild(mine, mainScript(html))) setReady(true);
        })
        .catch(() => {
          /* offline: the connection banner says so */
        });
    };
    const t = window.setInterval(check, EVERY_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      stop = true;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);
  return ready;
}
