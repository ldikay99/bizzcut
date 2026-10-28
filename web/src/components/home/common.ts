import { api } from '../../api';
import { NotSupportedError } from '../../api/api';
import { asVersionList } from '../../api/http';
import type { ProjectSummary, VersionItem, VersionList } from '../../api/types';
import { projectHref } from '../../lib/router';

export function versionHref(projectId: string, versionId?: string) {
  return projectHref(projectId) + (versionId ? `&version=${encodeURIComponent(versionId)}` : '');
}

export const errText = (e: unknown) => (e instanceof NotSupportedError ? e.message : (e as Error).message);

/** The versions the project list carries (null when the server sent none). */
export function listVersions(p: ProjectSummary): VersionList | null {
  return asVersionList({ active: (p as { active?: string }).active, versions: p.versions }, true);
}

export const activeVersion = (vl: VersionList | null): VersionItem | null => (vl ? (vl.items.find((v) => v.id === vl.active) ?? vl.items[0] ?? null) : null);

export const media = (projectId: string, file: string | null | undefined) => (file ? api().mediaUrl(projectId, file) : null);
