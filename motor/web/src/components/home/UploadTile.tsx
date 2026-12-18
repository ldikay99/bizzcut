// An upload (or a server-path import) as a card in the dashboard grid: the file's own tile with live progress -
// bytes, speed and time left while uploading, then the analysis activity and elapsed time - and its controls
// (pause, resume, select the file again, retry, cancel, dismiss, open).
import { memo } from 'react';
import { FolderOpen, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { Job } from '../../api/types';
import { FileKindIcon } from '../../brand/FileIcons';
import type { HomeView } from '../../lib/dashboard';
import { jobActivity, jobElapsed, jobFraction } from '../../lib/jobs';
import type { UploadItem } from '../../lib/uploads';
import { assetKind, cancel, dismiss, formatBytes, formatEta, pause, provideFile, resume, retry, stopAnalysis } from '../../lib/uploads';
import { pickFiles } from '../upload/files';
import { STATE_TEXT, useTicker } from '../upload/UploadCard';
import { ProgressRing, StatePill } from './Status';

type PillState = 'uploading' | 'processing' | 'paused' | 'offline' | 'error' | 'ready';

function pillOf(u: UploadItem, analysisFailed: boolean): PillState {
  if (u.state === 'processing') return 'processing';
  if (u.state === 'done') return 'ready';
  if (u.state === 'paused' || u.state === 'needs-file' || u.state === 'cancelled') return 'paused';
  if (u.state === 'offline') return 'offline';
  if (u.state === 'error' || u.state === 'unsupported' || analysisFailed) return 'error';
  return 'uploading';
}

export const UploadTile = memo(function UploadTile({ u, view, onOpen }: { u: UploadItem; view: HomeView; onOpen(projectId: string): void }) {
  const processing = u.state === 'processing';
  const pct = processing && u.job ? jobFraction(u.job) : u.size ? u.offset / u.size : 0;
  const analysisFailed = u.state === 'error' && !!u.projectId && u.offset >= u.size;
  const now = useTicker(processing);
  const active = u.state === 'uploading' || u.state === 'queued' || u.state === 'offline';
  const label = analysisFailed ? 'Analysis failed' : u.state === 'uploading' ? `Uploading ${Math.floor(pct * 100)}%` : processing ? `${(u.job && jobActivity(u.job)) || 'Analyzing'}` : STATE_TEXT[u.state];
  const sub =
    u.state === 'uploading'
      ? `${formatBytes(u.offset)} of ${formatBytes(u.size)}${u.speed ? ` · ${formatBytes(u.speed)}/s` : ''}${u.eta !== null ? ` · ${formatEta(u.eta)}` : ''}`
      : processing
        ? `${Math.round(pct * 100)}%${u.job && jobElapsed(u.job, now) ? ` · ${jobElapsed(u.job, now)}` : ''}`
        : u.state === 'paused' || u.state === 'needs-file'
          ? `${Math.floor((u.offset / Math.max(1, u.size)) * 100)}% · ${formatBytes(u.offset)} of ${formatBytes(u.size)}`
          : formatBytes(u.size);
  const pill = pillOf(u, analysisFailed);
  const controls = (
    <div className="ut-actions">
      {u.state === 'uploading' && (
        <button className="icon-btn" title="Pause" aria-label={`Pause ${u.name}`} onClick={() => pause(u.key)}>
          <Pause size={14} />
        </button>
      )}
      {u.state === 'paused' && (
        <button className="icon-btn" title="Resume" aria-label={`Resume ${u.name}`} onClick={() => void resume(u.key)}>
          <Play size={14} />
        </button>
      )}
      {u.state === 'needs-file' && (
        <>
          <button className="icon-btn" title="Resume" aria-label={`Resume ${u.name}`} onClick={() => void resume(u.key)}>
            <Play size={14} />
          </button>
          <button
            className="btn btn-small"
            title={`Select ${u.name} again`}
            onClick={async () => {
              const p = await pickFiles('video', false);
              if (p.files[0]) provideFile(u.key, p.files[0]);
            }}
          >
            <FolderOpen size={12} /> Select file
          </button>
        </>
      )}
      {u.state === 'error' && (
        <button className="btn btn-small" title={analysisFailed ? 'Analyse again' : 'Retry the upload'} onClick={() => retry(u.key)}>
          <RotateCcw size={12} /> Retry
        </button>
      )}
      {u.state === 'done' && u.projectId && (
        <button className="btn btn-small btn-primary" onClick={() => onOpen(u.projectId!)}>
          Open
        </button>
      )}
      {(active || u.state === 'paused' || u.state === 'needs-file') && (
        <button className="icon-btn" title="Cancel upload" aria-label={`Cancel ${u.name}`} onClick={() => void cancel(u.key)}>
          <X size={14} />
        </button>
      )}
      {processing && (
        <button className="icon-btn" title="Stop the analysis" aria-label={`Stop analysing ${u.name}`} onClick={() => void stopAnalysis(u.key)}>
          <X size={14} />
        </button>
      )}
      {(u.state === 'done' || u.state === 'cancelled' || u.state === 'error' || u.state === 'unsupported') && (
        <button className="icon-btn" title="Dismiss" aria-label={`Dismiss ${u.name}`} onClick={() => dismiss(u.key)}>
          <X size={14} />
        </button>
      )}
    </div>
  );
  const err = u.error && u.state !== 'offline' ? u.error : null;

  if (view === 'list')
    return (
      <div className={`prow upload state-${u.state}`} role="listitem" aria-label={`Upload ${u.name}`}>
        <span className="prow-main">
          <span className="prow-thumb ut-thumb">
            <FileKindIcon kind={assetKind(u)} size={22} />
          </span>
          <span className="prow-name">
            <span className="prow-title ellipsis" title={u.name}>
              {u.name}
            </span>
            <span className={`small ellipsis ${err ? 'error' : 'muted'}`}>{err ?? sub}</span>
          </span>
        </span>
        <span className="prow-status">
          <StatePill state={pill} label={label} />
          <span className="progress thin prow-bar" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
            <span className={`progress-bar ${u.state === 'error' ? 'bad' : ''} ${processing ? 'processing' : ''}`} style={{ width: `${Math.max(2, pct * 100)}%` }} />
          </span>
        </span>
        <span className="prow-actions wide">{controls}</span>
      </div>
    );

  return (
    <article className={`pcard upload state-${u.state}`} aria-label={`Upload ${u.name}`}>
      <div className="pc-media">
        <div className="poster loaded ut-poster">
          <div className="ut-art" aria-hidden>
            <FileKindIcon kind={assetKind(u)} size={30} />
          </div>
          <div className="pc-top">
            <StatePill state={pill} label={label} />
          </div>
          <div className="pc-progress">
            <ProgressRing fraction={pct} indeterminate={u.state === 'queued'} label={label} />
            <div className="pc-progress-text">
              <span className="mono muted ellipsis">{sub}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="pc-body">
        <div className="pc-title-row">
          <span className="pc-title ellipsis" title={u.name}>
            {u.name}
          </span>
        </div>
        {err && (
          <div className="pc-fail-reason small error" title={err}>
            {err}
          </div>
        )}
        {controls}
      </div>
    </article>
  );
});

/** A project being made from a file already on the server (Advanced import): its analysis job as a card. */
export function ImportTile({ job, name, view }: { job: Job; name: string; view: HomeView }) {
  const f = jobFraction(job);
  const now = useTicker(job.state === 'running');
  const act = jobActivity(job) || 'Analyzing';
  const el = jobElapsed(job, now);
  if (view === 'list')
    return (
      <div className="prow upload" role="listitem">
        <span className="prow-main">
          <span className="prow-thumb ut-thumb">
            <FolderOpen size={20} />
          </span>
          <span className="prow-name">
            <span className="prow-title ellipsis">{name}</span>
            <span className="muted small">{`${Math.round(f * 100)}%${el ? ` · ${el}` : ''}`}</span>
          </span>
        </span>
        <span className="prow-status">
          <StatePill state="processing" label={act} />
        </span>
      </div>
    );
  return (
    <article className="pcard upload state-processing" aria-label={`Importing ${name}`}>
      <div className="pc-media">
        <div className="poster loaded ut-poster">
          <div className="ut-art" aria-hidden>
            <FolderOpen size={28} />
          </div>
          <div className="pc-top">
            <StatePill state="processing" label={act} />
          </div>
          <div className="pc-progress">
            <ProgressRing fraction={f} label={act} />
            <div className="pc-progress-text">{el && <span className="mono muted">{el}</span>}</div>
          </div>
        </div>
      </div>
      <div className="pc-body">
        <div className="pc-title-row">
          <span className="pc-title ellipsis" title={name}>
            {name}
          </span>
        </div>
        <div className="pc-meta small muted">Importing from the server</div>
      </div>
    </article>
  );
}
