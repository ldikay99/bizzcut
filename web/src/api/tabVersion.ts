// The version this editor tab works on. Every call about the open project carries it (X-Reel-Version), so the
// server saves, undoes, renders and exports that version whatever other tabs, people or the AI have open.
// It lives in this tab only (and in its URL, ?version=): opening a version never changes another tab's.
let current: { project: string; version: string } | null = null;

export function setTabVersion(project: string | null, version: string | null | undefined): void {
  current = project && version ? { project, version } : null;
}

/** The tab's version of `project` (null: none named, the server uses the project's default version). */
export function tabVersion(project: string | null | undefined): string | null {
  return project && current && current.project === project ? current.version : null;
}

/** X-Reel-Version for a request to `url` when it is about the tab's project. */
export function versionHeader(url: string): Record<string, string> {
  if (!current) return {};
  const at = url.indexOf(`/api/projects/${encodeURIComponent(current.project)}`);
  if (at < 0) return {};
  const next = url.charAt(at + `/api/projects/${encodeURIComponent(current.project)}`.length);
  return next === '' || next === '/' || next === '?' ? { 'X-Reel-Version': current.version } : {};
}
