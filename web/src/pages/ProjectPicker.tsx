// Dashboard: start projects by dropping or opening video or audio files (resumable uploads), and browse every
// project with its versions. Projects can be deleted (to a trash, restorable for 14 days); a project whose analysis
// failed says why and offers Retry. No paths to type; importing a path already on the server is an advanced option.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ArchiveRestore, ChevronDown, Copy, Download, FolderOpen, Loader2, Pencil, Plus, RefreshCw, RotateCcw, Search, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { api, MOCK } from '../api';
import { NotSupportedError } from '../api/api';
import { asVersionList } from '../api/http';
import type { DeletePreview, Job, ProjectSummary, TrashEntry, VersionItem, VersionList } from '../api/types';
import { Imagotype } from '../brand/Brand';
import { EmptyProjects, EmptySearch } from '../brand/Illustrations';
import { Checkbox, ConfirmDialog } from '../components/ConfirmDialog';
import { DropLayer } from '../components/upload/DropLayer';
import { pickFiles, type Picked } from '../components/upload/files';
import { UploadCard } from '../components/upload/UploadCard';
import { jobActivity, jobFraction, jobLabel } from '../lib/jobs';
import { linkProps, navigate, projectHref } from '../lib/router';
import { thumbnail } from '../lib/thumbnails';
import { addFiles, baseName, formatBytes, isVideo, useUploads } from '../lib/uploads';
import { formatTime } from '../model/time';
import { toast } from '../state/store';
import { onReconnect, useConnection } from '../state/connection';

function when(u: string | number | undefined): string {
  if (u === undefined || u === null || u === '') return '';
  const d = new Date(typeof u === 'number' ? u : Date.parse(u));
  if (Number.isNaN(d.getTime())) return '';
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

function daysLeft(iso: string): string {
  const d = Math.ceil((Date.parse(iso) - Date.now()) / 86400_000);
  return d <= 0 ? 'removed soon' : d === 1 ? 'removed in 1 day' : `removed in ${d} days`;
}

function versionHref(projectId: string, versionId?: string) {
  return projectHref(projectId) + (versionId ? `&version=${encodeURIComponent(versionId)}` : '');
}

function startUploads(p: Picked) {
  const ok = p.files.map((f, i) => ({ f, h: p.handles[i] ?? null })).filter((x) => isVideo(x.f));
  const skipped = p.files.length - ok.length;
  if (skipped) toast(`${skipped} file${skipped > 1 ? 's' : ''} skipped: a project starts from a video or an audio file`, 'error');
  if (ok.length) addFiles(ok.map((x) => x.f), { purpose: 'project', handles: ok.map((x) => x.h) });
}

const errText = (e: unknown) => (e instanceof NotSupportedError ? e.message : (e as Error).message);

function Thumb({ projectId, v }: { projectId: string; v: VersionItem | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    setFailed(false);
    if (v?.thumb) setUrl(api().mediaUrl(projectId, v.thumb));
    else
      thumbnail(api().mediaUrl(projectId, 'cut.mp4'), 1, 180).then((u) => {
        if (!on) return;
        if (u) setUrl(u);
        else setFailed(true);
      });
    return () => {
      on = false;
    };
  }, [projectId, v?.thumb]);
  return (
    <div className="v-thumb">
      {url && !failed ? <img src={url} alt="" onError={() => setFailed(true)} draggable={false} /> : <div className="v-thumb-empty" />}
    </div>
  );
}

function VersionCard({ projectId, projectName, v, active, list, onChanged, onDeleteProject }: {
  projectId: string;
  projectName: string;
  v: VersionItem;
  active: boolean;
  list: VersionList;
  onChanged(): void;
  onDeleteProject(): void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);
  const committed = useRef(false);
  const commitRename = (value: string) => {
    if (committed.current) return; // Enter then blur: only once
    committed.current = true;
    setRenaming(false);
    const name = value.trim();
    if (name && name !== v.name) void act(() => api().renameVersion(projectId, v.id, name));
  };
  const [busy, setBusy] = useState(false);
  const finalUrl = v.finalUrl ? api().mediaUrl(projectId, v.finalUrl) : null;
  const ro = !list.writable;
  const roTitle = 'Needs the server update for versions';
  const only = list.items.length < 2;
  const next = list.items.find((x) => x.id !== v.id);
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast(ok, 'success');
      onChanged();
    } catch (e) {
      toast(`Failed: ${errText(e)}`, 'error');
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    setDelError(null);
    try {
      const r = await api().deleteVersion(projectId, v.id);
      setConfirmDel(false);
      toast(r && r.reset ? `${v.name} deleted: ${projectName} starts over with an empty edit` : `${v.name} deleted`, 'success');
      onChanged();
    } catch (e) {
      setDelError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`v-card ${active ? 'active' : ''}`}>
      <a {...linkProps(versionHref(projectId, v.id))} className="v-open" title={`Open ${v.name}`}>
        <Thumb projectId={projectId} v={v} />
      </a>
      <div className="v-body">
        {renaming ? (
          <input
            className="input input-small"
            autoFocus
            defaultValue={v.name}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                committed.current = true;
                setRenaming(false);
              }
              if (e.key === 'Enter') commitRename((e.target as HTMLInputElement).value);
            }}
            onBlur={(e) => commitRename(e.target.value)}
            aria-label="Version name"
          />
        ) : (
          <a {...linkProps(versionHref(projectId, v.id))} className="v-name" title={v.name}>
            {v.name}
          </a>
        )}
        <div className="v-meta">
          <span className="muted small">{when(v.updated ?? v.created)}</span>
          {active && <span className="badge badge-ok">active</span>}
          {(v.final || v.finalUrl) && <span className="badge badge-final">final rendered</span>}
        </div>
        <div className="v-actions">
          <a className="btn btn-small btn-primary" {...linkProps(versionHref(projectId, v.id))}>
            Open
          </a>
          {finalUrl && (
            <a className="icon-btn" href={finalUrl} download title="Download the final render">
              <Download size={14} />
            </a>
          )}
          <button className="icon-btn" disabled={busy || ro} title={ro ? roTitle : 'Duplicate as a new version'} onClick={() => void act(() => api().duplicateVersion(projectId, v.id, `${v.name} (copy)`), 'Version duplicated')}>
            <Copy size={14} />
          </button>
          <button className="icon-btn" disabled={busy || ro} title={ro ? roTitle : 'Rename'} onClick={() => {
              committed.current = false;
              setRenaming(true);
            }}>
            <Pencil size={14} />
          </button>
          <button className="icon-btn danger-hover" disabled={busy || ro} title={ro ? roTitle : 'Delete this version'} onClick={() => setConfirmDel(true)}>
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      {confirmDel && (
        <ConfirmDialog
          title={only ? `Delete the only version of ${projectName}?` : `Delete ${v.name}?`}
          confirmLabel={only ? 'Delete and start over' : 'Delete version'}
          danger
          busy={busy}
          error={delError}
          onCancel={() => setConfirmDel(false)}
          onConfirm={() => void remove()}
          secondary={
            only
              ? {
                  label: 'Delete the whole project instead',
                  danger: true,
                  run: () => {
                    setConfirmDel(false);
                    onDeleteProject();
                  },
                }
              : undefined
          }
        >
          {only ? (
            <>
              <p>
                <strong>{v.name}</strong> is the only version. Deleting it starts {projectName} over with an <strong>empty edit</strong>: no effects, captions or
                music. The cut video, the transcript and the history stay, so Undo in the editor brings the edit back.
              </p>
              <p className="muted">To remove the project and its files instead, delete the whole project (it can be restored for 14 days).</p>
            </>
          ) : (
            <>
              <p>
                The edit of <strong>{v.name}</strong> (effects, captions, music and settings) is removed. The cut video and the other versions are not touched.
              </p>
              {active && next && (
                <p>
                  It is the active version: <strong>{next.name}</strong> becomes the active one.
                </p>
              )}
            </>
          )}
          {(v.final || v.finalUrl) && <p className="muted">Its final video stays in the project folder.</p>}
        </ConfirmDialog>
      )}
    </div>
  );
}

/** Shown instead of the versions when the analysis is running, failed, or never finished. */
function StatusPanel({ p, job, onRetry, onDelete, busy }: { p: ProjectSummary; job: Job | null; onRetry(): void; onDelete(): void; busy: boolean }) {
  if (p.state === 'processing') {
    const j = (job ?? p.job) as Job | null;
    const f = j ? jobFraction(j) : 0;
    return (
      <div className="p-status processing">
        <Loader2 size={16} className="spin" />
        <div className="grow">
          <div className="small">{j ? `${jobActivity(j) || 'Analysing'} · ${Math.round(f * 100)}%` : 'Analysing…'}</div>
          <div className="progress thin">
            <div className="progress-bar processing" style={{ width: `${Math.max(2, f * 100)}%` }} />
          </div>
        </div>
      </div>
    );
  }
  const failed = p.state === 'failed';
  return (
    <div className="p-status failed" role="alert">
      <TriangleAlert size={18} className="p-status-icon" />
      <div className="grow">
        <div className="p-status-title">{failed ? `${p.failedStage === 'cut' ? 'Cut' : 'Analysis'} failed` : 'Analysis not finished'}</div>
        <div className="small p-status-reason">{p.error || 'The analysis did not finish.'}</div>
      </div>
      <div className="p-status-actions">
        <button className="btn btn-small btn-primary" onClick={onRetry} disabled={busy || !p.source}>
          {busy ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />} Retry
        </button>
        <button className="btn btn-small btn-danger" onClick={onDelete} disabled={busy}>
          <Trash2 size={13} /> Delete
        </button>
      </div>
    </div>
  );
}

function ProjectBlock({ p, job, words, onDelete, onChanged }: { p: ProjectSummary; job: Job | null; words: Job | null; onDelete(): void; onChanged(): void }) {
  // the list may already carry the versions ({active, versions: [...]} or {versions: {active, items}})
  const [versions, setVersions] = useState<VersionList | null | undefined>(
    () => asVersionList({ active: (p as { active?: string }).active, versions: p.versions }, true) ?? undefined,
  );
  const [open, setOpen] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const state = p.state ?? (p.hasCut === false ? 'incomplete' : 'ready');
  const ready = state === 'ready';
  const load = useCallback(() => {
    api()
      .versions(p.id)
      .then(setVersions)
      .catch(() => setVersions(null));
  }, [p.id]);
  useEffect(load, [load]);
  const retry = async () => {
    setRetrying(true);
    try {
      await api().retryProject(p.id);
      toast(`Analysing ${p.name} again`, 'info');
      onChanged();
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      setRetrying(false);
    }
  };
  const items = versions?.items ?? [];
  const active = versions?.active;
  return (
    <section className={`p-block state-${state}`}>
      <header className="p-head">
        <button className="icon-btn" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? 'Collapse' : 'Expand'}>
          <ChevronDown size={15} className={open ? '' : 'rot-90'} />
        </button>
        <div className="grow p-title">
          <div className="p-name">
            {p.name}
            {state === 'failed' && <span className="badge badge-err">failed</span>}
            {state === 'incomplete' && <span className="badge badge-warn">not finished</span>}
            {state === 'processing' && <span className="badge badge-accent">analysing</span>}
            {ready && (job?.kind === 'cut' || job?.kind === 'scan') && (job.state === 'running' || job.state === 'queued') && (
              <span
                className="badge"
                title={job.kind === 'scan' ? 'The project can be edited; silences and shots (the cut lines) are being read in the background' : 'The project can be edited; the cut video is being encoded in the background'}
              >
                {job.kind === 'scan' ? 'reading' : 'cutting'} {Math.round(jobFraction(job) * 100)}%
              </span>
            )}
            {state !== 'processing' && words && (
              <span className="badge badge-accent" title="The project can be edited; the words, captions and pause suggestions fill in as they are transcribed">
                transcribing {Math.round(jobFraction(words) * 100)}%
              </span>
            )}
          </div>
          <div className="muted small ellipsis">
            {p.source ? baseName(p.source) : ''}
            {p.duration ? ` · ${formatTime(p.duration)}` : ''}
            {p.updated ? ` · edited ${when(p.updated)}` : ''}
            {ready && items.length ? ` · ${items.length} version${items.length > 1 ? 's' : ''}` : ''}
          </div>
        </div>
        {(ready || p.hasCut) && (
          <a className="btn btn-small" {...linkProps(versionHref(p.id))}>
            Open
          </a>
        )}
        <button className="icon-btn danger-hover" onClick={onDelete} title="Delete project" aria-label={`Delete ${p.name}`}>
          <Trash2 size={15} />
        </button>
      </header>
      {open && !ready && <StatusPanel p={{ ...p, state }} job={job} onRetry={() => void retry()} onDelete={onDelete} busy={retrying} />}
      {open && ready && (
        <div className="v-grid">
          {versions === undefined && <div className="muted small pad">Loading versions…</div>}
          {versions === null && (
            <div className="v-card">
              <a {...linkProps(versionHref(p.id))} className="v-open">
                <Thumb projectId={p.id} v={null} />
              </a>
              <div className="v-body">
                <a {...linkProps(versionHref(p.id))} className="v-name">
                  Main edit
                </a>
                <div className="v-actions">
                  <a className="btn btn-small btn-primary" {...linkProps(versionHref(p.id))}>
                    Open
                  </a>
                </div>
              </div>
            </div>
          )}
          {versions &&
            items.map((v) => (
              <VersionCard key={v.id} projectId={p.id} projectName={p.name} v={v} active={v.id === active} list={versions} onChanged={load} onDeleteProject={onDelete} />
            ))}
        </div>
      )}
    </section>
  );
}

/** Confirm a project delete: says exactly what goes to the trash; the source and the renders are opt-in. */
function DeleteProjectDialog({ p, onClose, onDeleted }: { p: ProjectSummary; onClose(): void; onDeleted(r: { trashId: string; name: string }): void }) {
  const [plan, setPlan] = useState<DeletePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [delSource, setDelSource] = useState(false);
  const [delFinals, setDelFinals] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api()
      .deletePreview(p.id)
      .then(setPlan)
      .catch((e) => setLoadError(errText(e)));
  }, [p.id]);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      onDeleted(await api().deleteProject(p.id, { deleteSource: delSource, deleteFinals: delFinals }));
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };
  const finals = plan?.finals ?? [];
  const finalSize = finals.reduce((a, f) => a + f.size, 0);
  return (
    <ConfirmDialog
      title={`Delete ${p.name}?`}
      confirmLabel="Move to Recently deleted"
      danger
      busy={busy}
      error={error ?? loadError}
      confirmDisabled={!plan}
      onCancel={onClose}
      onConfirm={() => void go()}
    >
      {!plan && !loadError && (
        <div className="muted small">
          <Loader2 size={13} className="spin" /> Checking what belongs to this project…
        </div>
      )}
      {plan && (
        <>
          <p>It moves to <strong>Recently deleted</strong>, where it can be restored for 14 days. This goes:</p>
          <ul className="del-list">
            <li>
              <span>
                The project <strong>{plan.project.folder}</strong>: every version, the history, the cut and the transcript
              </span>
              <span className="mono muted">{formatBytes(plan.project.size)}</span>
            </li>
            {delSource && plan.source && (
              <li>
                <span>
                  The uploaded video <strong>{plan.source.name}</strong>
                </span>
                <span className="mono muted">{formatBytes(plan.source.size)}</span>
              </li>
            )}
            {delFinals &&
              finals.map((f) => (
                <li key={f.name}>
                  <span>
                    {f.kind === 'final' ? 'Final video' : 'Export'} <strong>{f.name}</strong>
                  </span>
                  <span className="mono muted">{formatBytes(f.size)}</span>
                </li>
              ))}
          </ul>
          <div className="del-options">
            {plan.source && plan.source.deletable && (
              <Checkbox checked={delSource} onChange={setDelSource}>
                Also delete the uploaded video <strong>{plan.source.name}</strong> ({formatBytes(plan.source.size)})
              </Checkbox>
            )}
            {plan.source && !plan.source.deletable && (
              <div className="del-note small">
                <strong>{plan.source.name}</strong> is your own file outside the uploads folder. It is never deleted.
              </div>
            )}
            {finals.length > 0 ? (
              <Checkbox checked={delFinals} onChange={setDelFinals}>
                Also delete {finals.length} rendered video{finals.length > 1 ? 's' : ''} ({formatBytes(finalSize)})
              </Checkbox>
            ) : (
              <div className="del-note small muted">No final videos or exports have been rendered.</div>
            )}
            {!delFinals && finals.length > 0 && <div className="del-note small muted">Rendered videos stay where they are.</div>}
          </div>
          {plan.activeJobs.length > 0 && <p className="warn small">Work running on this project ({plan.activeJobs.join(', ')}) is stopped first.</p>}
        </>
      )}
    </ConfirmDialog>
  );
}

function TrashSection({ entries, onRestore, onPurge }: { entries: TrashEntry[]; onRestore(t: TrashEntry): Promise<void>; onPurge(t: TrashEntry): void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  if (!entries.length) return null;
  const what = (t: TrashEntry) => {
    const n = (k: string) => t.items.filter((i) => i.kind === k).length;
    const parts = ['project'];
    if (n('source')) parts.push('video');
    if (n('final') + n('export')) parts.push(`${n('final') + n('export')} render${n('final') + n('export') > 1 ? 's' : ''}`);
    return parts.join(', ');
  };
  return (
    <section className="trash">
      <button className="trash-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <ChevronDown size={14} className={open ? '' : 'rot-90'} />
        <Trash2 size={14} />
        <span>Recently deleted</span>
        <span className="badge">{entries.length}</span>
        <span className="muted small grow-right">kept 14 days, then removed</span>
      </button>
      {open && (
        <div className="trash-list">
          {entries.map((t) => (
            <div className="trash-row" key={t.trashId}>
              <div className="grow trash-main">
                <div className="trash-name ellipsis">{t.name}</div>
                <div className="muted small">
                  deleted {when(t.deletedAt)} · {what(t)} · {formatBytes(t.size)} · {daysLeft(t.expiresAt)}
                </div>
              </div>
              <button
                className="btn btn-small"
                disabled={busy === t.trashId}
                onClick={async () => {
                  setBusy(t.trashId);
                  try {
                    await onRestore(t);
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {busy === t.trashId ? <Loader2 size={13} className="spin" /> : <ArchiveRestore size={13} />} Restore
              </button>
              <button className="icon-btn danger-hover" title="Delete for good" aria-label={`Delete ${t.name} for good`} onClick={() => onPurge(t)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ServerPathImport({ onJob }: { onJob(job: Job | null, id: string | null): void }) {
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    const s = source.trim().replace(/^"|"$/g, '');
    if (!s) return;
    setBusy(true);
    try {
      const r = await api().createProject(s);
      onJob(r.job, r.id);
      setSource('');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="advanced">
      <summary className="small muted">Advanced: import a video that is already on the server</summary>
      <div className="row">
        <input
          className="input grow"
          placeholder="path on the server machine"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void go()}
          aria-label="Server path"
        />
        <button className="btn" onClick={() => void go()} disabled={!source.trim() || busy}>
          Import
        </button>
      </div>
    </details>
  );
}

export default function ProjectPicker() {
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [pathJob, setPathJob] = useState<{ job: Job; id: string | null } | null>(null);
  const [trash, setTrash] = useState<TrashEntry[]>([]);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const [purging, setPurging] = useState<TrashEntry | null>(null);
  const [purgeBusy, setPurgeBusy] = useState(false);
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const uploads = useUploads(useShallow((s) => s.items.filter((u) => u.purpose === 'project')));
  const seenDone = useRef(new Set<string>());

  const loadTrash = useCallback(() => {
    api()
      .listTrash()
      .then(setTrash)
      .catch(() => setTrash([]));
  }, []);
  const refresh = useCallback(() => {
    setError(null);
    api()
      .listProjects()
      .then(setList)
      .catch((e: Error) => setError(e.message));
    loadTrash();
  }, [loadTrash]);

  useEffect(() => {
    refresh();
    document.title = 'Projects - Reel Studio';
  }, [refresh]);
  useEffect(() => onReconnect(refresh), [refresh]);
  const online = useConnection((s) => s.online);

  // live analysis progress on the cards; the list is reloaded when an analysis ends or a project is deleted elsewhere
  useEffect(
    () =>
      api().events.subscribe((e) => {
        if (e.type === 'trash') return refresh();
        if (e.type !== 'job') return;
        const job = (e as { job: Job }).job;
        if (job.kind !== 'analyze' && job.kind !== 'scan' && job.kind !== 'cut' && job.kind !== 'transcribe') return;
        setJobs((m) => ({ ...m, [job.id]: job }));
        if ((job.state === 'done' || job.state === 'error' || job.state === 'cancelled') && (job.kind === 'analyze' || job.state !== 'done')) refresh();
      }),
    [refresh],
  );
  const jobFor = (p: ProjectSummary): Job | null => {
    const id = p.job?.id;
    return (id && jobs[id]) || Object.values(jobs).find((j) => j.project === p.id && j.kind !== 'transcribe' && (j.state === 'running' || j.state === 'queued')) || null;
  };
  /** the words of an editable project, still being decoded */
  const wordsFor = (p: ProjectSummary): Job | null => {
    const j = (p.transcribing?.id && jobs[p.transcribing.id]) || Object.values(jobs).find((x) => x.project === p.id && x.kind === 'transcribe');
    if (j) return j.state === 'running' || j.state === 'queued' ? j : null;
    return (p.transcribing as Job | null | undefined) ?? null;
  };

  // an upload finished its analysis: refresh the list; open it when it was the only one in flight
  useEffect(() => {
    const done = uploads.filter((u) => u.state === 'done' && u.projectId && !seenDone.current.has(u.key));
    if (!done.length) return;
    done.forEach((u) => seenDone.current.add(u.key));
    refresh();
    const inFlight = uploads.filter((u) => ['queued', 'uploading', 'processing', 'offline', 'paused'].includes(u.state));
    if (done.length === 1 && !inFlight.length) {
      toast(`${done[0].name} is ready`, 'success');
      navigate(projectHref(done[0].projectId!));
    }
  }, [uploads, refresh]);

  // a project started from a server path: follow its job, then open it
  useEffect(() => {
    if (!pathJob) return;
    const off = api().events.subscribe((e) => {
      if (e.type !== 'job') return;
      const job = (e as { job: Job }).job;
      if (job.id !== pathJob.job.id) return;
      setPathJob((p) => (p ? { ...p, job } : p));
      if (job.state === 'done') {
        const r = (job.result ?? {}) as Record<string, unknown>;
        const id = (r.id ?? r.project ?? job.project ?? pathJob.id) as string | undefined;
        if (id) navigate(projectHref(id));
      }
    });
    return off;
  }, [pathJob?.job.id]);

  const restore = async (trashId: string, name: string) => {
    try {
      await api().restoreProject(trashId);
      toast(`${name} restored`, 'success');
    } catch (e) {
      toast(errText(e), 'error', 7000);
    }
    refresh();
  };

  const onDeleted = (r: { trashId: string; name: string }) => {
    setDeleting(null);
    // hide it at once; the server list follows
    setList((l) => (l ? l.filter((p) => p.id !== deleting?.id) : l));
    toast(`${r.name} moved to Recently deleted`, 'info', 9000, { label: 'Undo', run: () => void restore(r.trashId, r.name) });
    refresh();
  };

  const shown = useMemo(() => (list ?? []).filter((p) => !q || `${p.name} ${baseName(p.source)}`.toLowerCase().includes(q.toLowerCase())), [list, q]);
  const open = async () => startUploads(await pickFiles('video'));

  return (
    <div className="picker">
      <DropLayer title="Drop videos or audio to start new projects" hint="Any video format, or an audio file for a voice-over. Uploads resume if the connection drops." onFiles={startUploads} />
      <header className="picker-head">
        <div className="brand">
          <Imagotype size={28} text={17} />
          {MOCK && <span className="badge badge-warn">mock data</span>}
        </div>
        <div className="grow" />
        <button className="btn btn-primary" onClick={() => void open()}>
          <Upload size={15} /> Open file
        </button>
      </header>
      <main className="picker-main">
        <section className="card drop-hero" onClick={() => void open()} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && void open()}>
          <div className="drop-hero-art" aria-hidden>
            <EmptyProjects />
          </div>
          <div className="grow">
            <h2>New project</h2>
            <p className="muted">
              Drop one or more videos anywhere on this page, or click to choose files. Any format works (MP4, MOV, HEVC, MKV, WebM, AVI, MTS and more); an
              audio file becomes a voice-over project. They upload in the background and open when ready.
            </p>
          </div>
          <span className="btn">
            <FolderOpen size={15} /> Choose files
          </span>
        </section>

        {(uploads.length > 0 || pathJob) && (
          <section className="uploads">
            {uploads.map((u) => (
              <UploadCard key={u.key} u={u} onOpen={(id) => navigate(projectHref(id))} />
            ))}
            {pathJob && (
              <div className="upload-card">
                <FolderOpen size={22} className="muted" />
                <div className="grow upload-main">
                  <div className="small">{jobLabel(pathJob.job)}</div>
                  <div className="progress">
                    <div className="progress-bar processing" style={{ width: `${Math.max(2, jobFraction(pathJob.job) * 100)}%` }} />
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        <section className="card">
          <div className="row between">
            <h2>Projects</h2>
            <div className="row">
              <label className="search">
                <Search size={14} />
                <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" />
              </label>
              <button className="btn btn-ghost" onClick={refresh} title="Refresh">
                <RefreshCw size={15} />
              </button>
            </div>
          </div>
          {error && !online && (
            <div className="empty-state">
              <Loader2 size={20} className="spin" />
              <div>Reconnecting to the server…</div>
              <div className="muted small">The list loads as soon as it answers.</div>
            </div>
          )}
          {error && online && (
            <div className="row error">
              {error}
              <button className="btn btn-small" onClick={refresh}>
                Retry
              </button>
            </div>
          )}
          {!list && !error && <div className="muted pad">Loading…</div>}
          {list && !shown.length && (
            <div className="empty-state">
              {q ? <EmptySearch /> : <EmptyProjects />}
              <div>{q ? 'No project matches the search.' : 'No projects yet.'}</div>
              {!q && (
                <button className="btn btn-primary" onClick={() => void open()}>
                  <Plus size={14} /> Open a video
                </button>
              )}
            </div>
          )}
          <div className="p-list">
            {shown.map((p) => (
              <ProjectBlock key={p.id} p={p} job={jobFor(p)} words={wordsFor(p)} onDelete={() => setDeleting(p)} onChanged={refresh} />
            ))}
          </div>
          <TrashSection entries={trash} onRestore={(t) => restore(t.trashId, t.name)} onPurge={setPurging} />
          <ServerPathImport
            onJob={(job, id) => {
              if (job) setPathJob({ job, id });
              else if (id) navigate(projectHref(id));
            }}
          />
        </section>
      </main>
      {deleting && <DeleteProjectDialog p={deleting} onClose={() => setDeleting(null)} onDeleted={onDeleted} />}
      {purging && (
        <ConfirmDialog
          title={`Delete ${purging.name} for good?`}
          confirmLabel="Delete for good"
          danger
          busy={purgeBusy}
          onCancel={() => setPurging(null)}
          onConfirm={async () => {
            setPurgeBusy(true);
            try {
              await api().purgeTrash(purging.trashId);
              toast(`${purging.name} deleted for good`, 'success');
              setPurging(null);
            } catch (e) {
              toast(errText(e), 'error');
            } finally {
              setPurgeBusy(false);
              loadTrash();
            }
          }}
        >
          <p>
            Everything in this entry is removed from the disk now ({formatBytes(purging.size)}). This cannot be undone.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
