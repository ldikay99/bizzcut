import { memo, useEffect, useState } from 'react';
import { FolderOpen, Pause, Play, RotateCcw, X } from 'lucide-react';
import { FileKindIcon } from '../../brand/FileIcons';
import { jobActivity, jobElapsed, jobFraction } from '../../lib/jobs';
import type { UploadItem } from '../../lib/uploads';
import { assetKind, cancel, dismiss, formatBytes, formatEta, pause, provideFile, resume, retry } from '../../lib/uploads';
import { pickFiles } from './files';

export const STATE_TEXT: Record<UploadItem['state'], string> = {
  queued: 'Waiting…',
  uploading: 'Uploading',
  paused: 'Paused',
  offline: 'Connection lost - retrying',
  'needs-file': 'Interrupted - select the file again to resume',
  processing: 'Analyzing…',
  done: 'Ready',
  error: 'Failed',
  cancelled: 'Cancelled',
  unsupported: 'This server cannot receive uploads yet',
};

/** One upload: progress, speed, time left, pause / resume / cancel, then the analysis job. */
export const UploadCard = memo(function UploadCard({ u, onOpen, compact = false }: { u: UploadItem; onOpen?(projectId: string): void; compact?: boolean }) {
  const pct = u.state === 'processing' && u.job ? jobFraction(u.job) : u.size ? u.offset / u.size : 0;
  // the bytes all arrived and the server's analysis failed: say so, with the reason, and offer to analyse again
  const analysisFailed = u.state === 'error' && u.purpose === 'project' && !!u.projectId && u.offset >= u.size;
  const now = useTicker(u.state === 'processing');
  const active = u.state === 'uploading' || u.state === 'queued' || u.state === 'offline';
  const sub =
    u.state === 'uploading'
      ? `${Math.floor((u.offset / u.size) * 100)}% · ${formatBytes(u.offset)} of ${formatBytes(u.size)}${u.speed ? ` · ${formatBytes(u.speed)}/s` : ''}${u.eta !== null ? ` · ${formatEta(u.eta)}` : ''}`
      : u.state === 'processing'
        ? `${Math.round(pct * 100)}%${u.job ? ` · ${jobActivity(u.job) || 'Analyzing'}` : ''}${u.job && jobElapsed(u.job, now) ? ` · ${jobElapsed(u.job, now)}` : ''}`
        : u.state === 'paused' || u.state === 'needs-file'
          ? `${Math.floor((u.offset / Math.max(1, u.size)) * 100)}% · ${formatBytes(u.offset)} of ${formatBytes(u.size)}`
          : formatBytes(u.size);
  return (
    <div className={`upload-card state-${u.state} ${compact ? 'compact' : ''}`} role="group" aria-label={`Upload ${u.name}`}>
      <FileKindIcon kind={assetKind(u)} size={compact ? 22 : 30} />
      <div className="grow upload-main">
        <div className="row between">
          <span className="upload-name ellipsis" title={u.name}>
            {u.name}
          </span>
          <span className={`upload-state small ${u.state}`}>{analysisFailed ? 'Analysis failed' : STATE_TEXT[u.state]}</span>
        </div>
        <div className={`progress ${compact ? 'thin' : ''}`} aria-valuenow={Math.round(pct * 100)} role="progressbar" aria-valuemin={0} aria-valuemax={100}>
          <div className={`progress-bar ${u.state === 'error' ? 'bad' : ''} ${u.state === 'processing' ? 'processing' : ''}`} style={{ width: `${Math.max(2, pct * 100)}%` }} />
        </div>
        {analysisFailed && u.error && <div className="upload-fail small">{u.error}</div>}
        <div className="row between">
          <span className="muted small mono ellipsis">{sub}</span>
          {u.error && u.state !== 'offline' && !analysisFailed && <span className="error small ellipsis">{u.error}</span>}
        </div>
      </div>
      <div className="upload-actions">
        {u.state === 'uploading' && (
          <button className="icon-btn" title="Pause" onClick={() => pause(u.key)}>
            <Pause size={14} />
          </button>
        )}
        {u.state === 'paused' && (
          <button className="icon-btn" title="Resume" onClick={() => void resume(u.key)}>
            <Play size={14} />
          </button>
        )}
        {u.state === 'needs-file' && (
          <>
            <button className="icon-btn" title="Resume" onClick={() => void resume(u.key)}>
              <Play size={14} />
            </button>
            <button
              className="btn btn-small"
              title={`Select ${u.name} again`}
              onClick={async () => {
                const p = await pickFiles(u.purpose === 'project' ? 'video' : 'any', false);
                if (p.files[0]) provideFile(u.key, p.files[0]);
              }}
            >
              <FolderOpen size={12} /> Select file
            </button>
          </>
        )}
        {u.state === 'error' && (
          <button className="icon-btn" title={analysisFailed ? 'Analyse again' : 'Retry'} onClick={() => retry(u.key)}>
            <RotateCcw size={14} />
          </button>
        )}
        {u.state === 'done' && u.projectId && onOpen && (
          <button className="btn btn-small btn-primary" onClick={() => onOpen(u.projectId!)}>
            Open
          </button>
        )}
        {(active || u.state === 'paused' || u.state === 'needs-file') && (
          <button className="icon-btn" title="Cancel upload" onClick={() => void cancel(u.key)}>
            <X size={14} />
          </button>
        )}
        {(u.state === 'done' || u.state === 'cancelled' || u.state === 'error' || u.state === 'unsupported') && (
          <button className="icon-btn" title="Dismiss" onClick={() => dismiss(u.key)}>
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
});

/** Re-render once a second while on, so the elapsed time keeps moving between progress events. */
export function useTicker(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}
