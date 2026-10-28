import type { Job } from '../api/types';

export function jobFraction(j: Job): number {
  if (j.state === 'done') return 1;
  const p = j.progress;
  if (typeof p === 'number') return p > 1 ? p / 100 : p;
  if (p && typeof p === 'object' && p.total) return Math.min(1, (p.done ?? 0) / p.total);
  return 0;
}

export function jobStage(j: Job): string {
  const p = j.progress;
  return (p && typeof p === 'object' && (p.stage || p.msg)) || j.stage || j.msg || '';
}

const KIND: Record<string, string> = {
  preview: 'Preview',
  render: 'Final render',
  export: 'Export',
  analyze: 'Analyse',
  cut: 'Cut',
  still: 'Still',
};

export function jobLabel(j: Job): string {
  const k = KIND[j.kind] ?? j.kind;
  if (j.state === 'done') return `${k}: done`;
  if (j.state === 'error') return `${k}: failed`;
  if (j.state === 'cancelled') return `${k}: cancelled`;
  if (j.state === 'queued') return `${k}: queued`;
  const st = jobStage(j);
  return `${k}: ${Math.round(jobFraction(j) * 100)}%${st ? ` · ${st}` : ''}`;
}

export function isActive(j: Job): boolean {
  return j.state === 'queued' || j.state === 'running';
}

/** URL of a job's output file if the server gave one. */
export function jobResultUrl(j: Job, mediaUrl: (f: string) => string | null): string | null {
  const r = (j.result ?? {}) as Record<string, unknown>;
  if (typeof r.url === 'string') return r.url;
  if (typeof r.out === 'string') return mediaUrl(r.out);
  return null;
}
