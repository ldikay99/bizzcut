// Dashboard logic without React: project status for the cards, aspect labels, search / filter / sort, which
// uploads still need a card of their own, and the grid's arrow-key navigation.
import type { Job, ProjectSummary, VersionItem } from '../api/types';
import { jobActivity, jobFraction } from './jobs';
import type { UploadItem } from './uploads';
import { baseName } from './uploads';

export type ProjectState = 'ready' | 'processing' | 'failed' | 'incomplete';
export type HomeFilter = 'all' | 'progress' | 'ready' | 'attention';
export type HomeSort = 'updated' | 'name' | 'duration';
export type HomeView = 'grid' | 'list';

/** Frames in a version's hover strip (server: SHEET_FRAMES in services/thumbs.ts). */
export const SHEET_FRAMES = 10;

export function projectState(p: Pick<ProjectSummary, 'state' | 'hasCut'>): ProjectState {
  return p.state ?? (p.hasCut === false ? 'incomplete' : 'ready');
}

export interface StatusInfo {
  state: ProjectState;
  /** short pill text: "Analyzing 42%", "Failed" */
  label: string;
  /** 0..1 while processing */
  fraction: number;
  /** what the engine does right now ("Transcribing 0:32 / 1:00") */
  activity: string;
  /** failed / incomplete: the title and the reason in plain words */
  title: string;
  reason: string;
}

export function projectStatus(p: ProjectSummary, job: Job | null): StatusInfo {
  const state = projectState(p);
  if (state === 'processing') {
    const j = (job ?? p.job ?? null) as Job | null;
    const fraction = j ? jobFraction(j) : 0;
    const activity = (j && jobActivity(j)) || (j?.kind === 'cut' ? 'Cutting' : 'Analyzing');
    return { state, label: `${activity.split(' ')[0]} ${Math.round(fraction * 100)}%`, fraction, activity, title: '', reason: '' };
  }
  if (state === 'failed')
    return {
      state,
      label: 'Failed',
      fraction: 0,
      activity: '',
      title: `${p.failedStage === 'cut' ? 'Cut' : 'Analysis'} failed`,
      reason: p.error || 'The analysis did not finish.',
    };
  if (state === 'incomplete')
    return { state, label: 'Not finished', fraction: 0, activity: '', title: 'Analysis not finished', reason: p.error || 'The analysis did not finish.' };
  return { state, label: 'Ready', fraction: 1, activity: '', title: '', reason: '' };
}

const RATIOS: [number, string][] = [
  [9 / 16, '9:16'],
  [16 / 9, '16:9'],
  [1, '1:1'],
  [4 / 5, '4:5'],
  [5 / 4, '5:4'],
  [3 / 4, '3:4'],
  [4 / 3, '4:3'],
  [2 / 3, '2:3'],
  [3 / 2, '3:2'],
  [21 / 9, '21:9'],
];

export interface Aspect {
  ratio: number;
  label: string;
  orientation: 'vertical' | 'horizontal' | 'square';
}

/** "9:16" for 1080 x 1920 (and for 464 x 832, which is within 1 % of it); null when the size is unknown. */
export function aspectOf(w: number | null | undefined, h: number | null | undefined): Aspect | null {
  if (!w || !h || w <= 0 || h <= 0) return null;
  const ratio = w / h;
  let best: [number, string] | null = null;
  for (const r of RATIOS) if (Math.abs(r[0] / ratio - 1) < 0.03 && (!best || Math.abs(r[0] - ratio) < Math.abs(best[0] - ratio))) best = r;
  const label = best ? best[1] : ratio < 1 ? `${(ratio * 16).toFixed(1).replace(/\.0$/, '')}:16` : `${(ratio * 9).toFixed(1).replace(/\.0$/, '')}:9`;
  const orientation = Math.abs(ratio - 1) < 0.03 ? 'square' : ratio < 1 ? 'vertical' : 'horizontal';
  return { ratio, label, orientation };
}

/** Card duration: "0:34", "12:05", "1:02:10"; empty when unknown. */
export function clock(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
  const t = Math.max(1, Math.round(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Chip text of a version: "A" for id a, "V27" for v27. */
export function versionChip(v: Pick<VersionItem, 'id'>): string {
  return v.id.toUpperCase();
}

export const hasFinal = (v: Pick<VersionItem, 'final' | 'finalUrl'>) => !!(v.finalUrl || v.final);

/** "just now", "5 min ago", "3 h ago", "Oct 12" (with the year when it is not this one). */
export function relTime(u: string | number | undefined | null, now = Date.now()): string {
  if (u === undefined || u === null || u === '') return '';
  const d = new Date(typeof u === 'number' ? u : Date.parse(u));
  if (Number.isNaN(d.getTime())) return '';
  const s = (now - d.getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 6.5) return `${Math.round(s / 86400)} d ago`;
  return d.toLocaleDateString('en', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}

/** Which filter a project belongs to (besides "all"). */
export function filterOf(p: ProjectSummary): Exclude<HomeFilter, 'all'> {
  const s = projectState(p);
  return s === 'processing' ? 'progress' : s === 'ready' ? 'ready' : 'attention';
}

export function matches(p: ProjectSummary, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const versions = Array.isArray(p.versions) ? (p.versions as VersionItem[]) : (p.versions?.items ?? []);
  const hay = `${p.name} ${baseName(p.source ?? '')} ${versions.map((v) => v.name).join(' ')}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

const time = (u: string | number | undefined) => (u === undefined ? 0 : typeof u === 'number' ? u : Date.parse(u) || 0);

export function sortProjects(list: ProjectSummary[], sort: HomeSort): ProjectSummary[] {
  const out = [...list];
  const byName = (a: ProjectSummary, b: ProjectSummary) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  if (sort === 'name') out.sort(byName);
  else if (sort === 'duration') out.sort((a, b) => (b.duration ?? -1) - (a.duration ?? -1) || byName(a, b));
  else out.sort((a, b) => time(b.updated) - time(a.updated) || byName(a, b));
  return out;
}

export function filterProjects(list: ProjectSummary[], q: string, filter: HomeFilter): ProjectSummary[] {
  return list.filter((p) => matches(p, q) && (filter === 'all' || filterOf(p) === filter));
}

export function filterCounts(list: ProjectSummary[], q = ''): Record<HomeFilter, number> {
  const c: Record<HomeFilter, number> = { all: 0, progress: 0, ready: 0, attention: 0 };
  for (const p of list) {
    if (!matches(p, q)) continue;
    c.all++;
    c[filterOf(p)]++;
  }
  return c;
}

const IN_FLIGHT: UploadItem['state'][] = ['queued', 'uploading', 'paused', 'offline', 'needs-file'];

/**
 * Uploads that still need a card of their own. Once the server lists the project, its card takes over (with the
 * live analysis progress), so uploads being analysed, finished, or whose analysis failed are not shown twice.
 */
export function uploadsToShow(uploads: UploadItem[], projectIds: ReadonlySet<string>): UploadItem[] {
  return uploads.filter((u) => {
    if (u.purpose !== 'project') return false;
    if (IN_FLIGHT.includes(u.state)) return true;
    if (u.projectId && projectIds.has(u.projectId)) return false;
    return u.state !== 'cancelled';
  });
}

/** The analysis job of a project from what the page knows: live job events first, then an upload, then the list. */
export function jobForProject(p: ProjectSummary, jobs: Record<string, Job>, uploads: UploadItem[]): Job | null {
  const id = p.job?.id;
  if (id && jobs[id]) return jobs[id];
  const live = Object.values(jobs).find((j) => j.project === p.id && (j.state === 'running' || j.state === 'queued'));
  if (live) return live;
  const up = uploads.find((u) => u.projectId === p.id && u.state === 'processing' && u.job);
  if (up?.job) return up.job;
  return (p.job as Job | null) ?? null;
}

/** Work running behind an editable project ("Transcribing 30%"), or null. */
export function backgroundLabel(job: Job | null): string | null {
  if (!job || (job.state !== 'running' && job.state !== 'queued')) return null;
  const what = job.kind === 'transcribe' ? 'Transcribing' : job.kind === 'scan' ? 'Reading' : job.kind === 'cut' ? 'Cutting' : null;
  return what ? `${what} ${Math.round(jobFraction(job) * 100)}%` : null;
}

/** Frame of a hover strip under the pointer: x across the poster of width w. */
export function frameAt(x: number, w: number, frames = SHEET_FRAMES): number {
  if (!(w > 0)) return 0;
  return Math.max(0, Math.min(frames - 1, Math.floor((x / w) * frames)));
}

/**
 * Arrow-key move in a wrapped grid of cards (rects in page order). Left / right walk the order; up / down go to
 * the card in the row above / below whose centre is nearest. Home / End jump to the first / last. Returns the same
 * index at an edge.
 */
export function gridMove(rects: { left: number; top: number; width: number }[], i: number, key: string): number {
  const n = rects.length;
  if (!n) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  if (key === 'ArrowRight') return Math.min(n - 1, i + 1);
  if (key === 'ArrowLeft') return Math.max(0, i - 1);
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return i;
  const cur = rects[i];
  if (!cur) return i;
  const cx = cur.left + cur.width / 2;
  const down = key === 'ArrowDown';
  // the nearest row in that direction
  let rowTop: number | null = null;
  for (const r of rects) {
    if (down ? r.top > cur.top + 1 : r.top < cur.top - 1) {
      if (rowTop === null || (down ? r.top < rowTop : r.top > rowTop)) rowTop = r.top;
    }
  }
  if (rowTop === null) return i;
  let best = i;
  let dist = Infinity;
  rects.forEach((r, k) => {
    if (Math.abs(r.top - rowTop!) > 1) return;
    const d = Math.abs(r.left + r.width / 2 - cx);
    if (d < dist) {
      dist = d;
      best = k;
    }
  });
  return best;
}
