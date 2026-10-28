import type { Job } from '../api/types';

export function jobFraction(j: Job): number {
  if (j.state === 'done') return 1;
  const p = j.progress;
  if (typeof p === 'number') return p > 1 ? p / 100 : p;
  if (p && typeof p === 'object' && typeof p.fraction === 'number') return Math.max(0, Math.min(1, p.fraction));
  if (p && typeof p === 'object' && p.total) return Math.min(1, (p.done ?? 0) / p.total);
  return 0;
}

export function jobStage(j: Job): string {
  const p = j.progress;
  return (p && typeof p === 'object' && (p.stage || p.msg)) || j.stage || j.msg || '';
}

const STAGE_TEXT: Record<string, string> = { analyze: 'Analyzing', proxy: 'Making a playable copy', transcribe: 'Transcribing', audio: 'Cleaning the voice', cut: 'Cutting', render: 'Rendering', export: 'Exporting' };

/** What the job is doing right now, for people: the engine's message when it has one ("transcribing 0:32 / 1:00"). */
export function jobActivity(j: Job): string {
  const p = j.progress && typeof j.progress === 'object' ? j.progress : null;
  const msg = (p?.msg || j.msg || '').trim();
  if (msg && msg.length <= 60 && !/[\/]/.test(msg)) return msg.charAt(0).toUpperCase() + msg.slice(1);
  const st = p?.stage || j.stage || '';
  return STAGE_TEXT[st] ?? (st ? st.charAt(0).toUpperCase() + st.slice(1) : '');
}

/** "1:05" since the job started (empty if unknown). */
export function jobElapsed(j: Job, now = Date.now()): string {
  const t = j.started ?? j.created;
  const ms = typeof t === 'number' ? t : t ? Date.parse(t) : NaN;
  if (!Number.isFinite(ms)) return '';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const KIND: Record<string, string> = {
  preview: 'Preview',
  render: 'Final render',
  export: 'Export',
  analyze: 'Analyse',
  scan: 'Read video',
  transcribe: 'Transcript',
  cut: 'Cut',
  still: 'Still',
};

export function jobLabel(j: Job): string {
  const k = KIND[j.kind] ?? j.kind;
  if (j.state === 'done') return `${k}: done`;
  if (j.state === 'error') return `${k}: failed`;
  if (j.state === 'cancelled') return `${k}: cancelled`;
  if (j.state === 'queued') return `${k}: queued`;
  const st = jobActivity(j);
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
