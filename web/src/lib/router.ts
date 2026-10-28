// Routes: `/` = project picker, `/?project=<id>` = editor (the link format the server and `reel open` print).
// Legacy `#/project/<id>` links are still accepted. Navigation uses the History API (no reloads).
const NAV_EVENT = 'reel:navigate';

export type Route = { page: 'picker' } | { page: 'editor'; id: string };

export function currentRoute(): Route {
  const q = new URLSearchParams(location.search).get('project');
  if (q) return { page: 'editor', id: q };
  const m = /^#\/project\/([^/?]+)/.exec(location.hash);
  return m ? { page: 'editor', id: decodeURIComponent(m[1]) } : { page: 'picker' };
}

/** Rewrite a legacy hash link to the canonical query form. */
export function canonicalizeUrl() {
  const m = /^#\/project\/([^/?]+)/.exec(location.hash);
  if (m && !new URLSearchParams(location.search).get('project')) history.replaceState(null, '', projectHref(decodeURIComponent(m[1])));
}

export function projectHref(id: string) {
  return `${location.pathname}?project=${encodeURIComponent(id)}`;
}

export function pickerHref() {
  return location.pathname;
}

export function navigate(href: string) {
  if (href === `${location.pathname}${location.search}${location.hash}`) return;
  history.pushState(null, '', href);
  window.dispatchEvent(new Event(NAV_EVENT));
}

export function onNavigate(fn: () => void): () => void {
  window.addEventListener('popstate', fn);
  window.addEventListener(NAV_EVENT, fn);
  return () => {
    window.removeEventListener('popstate', fn);
    window.removeEventListener(NAV_EVENT, fn);
  };
}

/** Props for an in-app link: plain href (open in new tab works), client-side navigation on a normal click. */
export function linkProps(href: string) {
  return {
    href,
    onClick: (e: React.MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(href);
    },
  };
}
