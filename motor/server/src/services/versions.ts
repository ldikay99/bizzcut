import path from 'node:path';
import { readJson } from '../util/fsx.js';

export interface VersionItem {
  id: string;
  name: string;
  created: string;
  updated: string;
  /** absolute path (forward slashes) of its last final render, or null */
  final: string | null;
  /** project-relative path of its thumbnail (versions/<id>.jpg), or null */
  thumb: string | null;
  [k: string]: unknown;
}

export interface VersionsFile {
  active: string;
  items: VersionItem[];
  /** ids of deleted versions: never handed out again (their final videos may still sit next to the project) */
  retired?: string[];
}

export const VERSIONS_FILE = 'versions.json';
export const versionPlanRel = (id: string) => `versions/${id}.json`;
export const versionThumbRel = (id: string) => `versions/${id}.jpg`;

export function isVersionId(id: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,31}$/.test(id);
}

/** Next free id: a, b, ... z, then v27, v28 ... */
export function nextVersionId(items: { id: string }[]): string {
  const taken = new Set(items.map((i) => i.id));
  for (let c = 97; c <= 122; c++) {
    const id = String.fromCharCode(c);
    if (!taken.has(id)) return id;
  }
  for (let n = 27; ; n++) if (!taken.has(`v${n}`)) return `v${n}`;
}

export function defaultVersionName(id: string): string {
  return `Version ${id.length === 1 ? id.toUpperCase() : id}`;
}

/** Read versions.json; null when the project has none yet (it is migrated on the first write). */
export async function readVersionsFile(dir: string): Promise<VersionsFile | null> {
  const v = await readJson<VersionsFile>(path.join(dir, VERSIONS_FILE)).catch(() => undefined);
  if (!v || !Array.isArray(v.items) || !v.items.length) return null;
  const items = v.items.filter((i) => i && typeof i.id === 'string' && isVersionId(i.id));
  if (!items.length) return null;
  const active = items.some((i) => i.id === v.active) ? v.active : items[0]!.id;
  return {
    ...v,
    retired: Array.isArray(v.retired) ? v.retired.filter((r) => typeof r === 'string' && isVersionId(r)) : undefined,
    active,
    items: items.map((i) => ({ ...i, name: String(i.name ?? defaultVersionName(i.id)), final: i.final ?? null, thumb: i.thumb ?? null })),
  };
}

/** `<name>_<VERSION ID>_FINAL.mp4`, id upper-cased (a `.proxy` stem renders to the name without it). */
export function versionFinalName(stem: string, versionId: string): string {
  return `${stem.replace(/\.proxy$/i, '')}_${versionId.toUpperCase()}_FINAL.mp4`;
}
