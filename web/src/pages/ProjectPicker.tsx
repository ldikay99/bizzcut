// Dashboard: start projects by dropping or opening video files (resumable uploads), and browse every project
// with its versions. No paths to type; importing a path that already sits on the server is an advanced option.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ChevronDown, Copy, Download, FolderOpen, Loader2, Pencil, Plus, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { api, MOCK } from '../api';
import { NotSupportedError } from '../api/api';
import { asVersionList } from '../api/http';
import type { Job, ProjectSummary, VersionItem, VersionList } from '../api/types';
import { Imagotype } from '../brand/Brand';
import { EmptyProjects, EmptySearch } from '../brand/Illustrations';
import { DropLayer } from '../components/upload/DropLayer';
import { pickFiles, type Picked } from '../components/upload/files';
import { UploadCard } from '../components/upload/UploadCard';
import { jobFraction, jobLabel } from '../lib/jobs';
import { linkProps, navigate, projectHref } from '../lib/router';
import { thumbnail } from '../lib/thumbnails';
import { addFiles, baseName, isVideo, useUploads } from '../lib/uploads';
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

function versionHref(projectId: string, versionId?: string) {
  return projectHref(projectId) + (versionId ? `&version=${encodeURIComponent(versionId)}` : '');
}

function startUploads(p: Picked) {
  const ok = p.files.map((f, i) => ({ f, h: p.handles[i] ?? null })).filter((x) => isVideo(x.f));
  const skipped = p.files.length - ok.length;
  if (skipped) toast(`${skipped} file(s) skipped: a project starts from a video`, 'error');
  if (ok.length) addFiles(ok.map((x) => x.f), { purpose: 'project', handles: ok.map((x) => x.h) });
}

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

function VersionCard({ projectId, v, active, list, onChanged }: {
  projectId: string;
  v: VersionItem;
  active: boolean;
  list: VersionList;
  onChanged(): void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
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
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast(ok, 'success');
      onChanged();
    } catch (e) {
      toast(e instanceof NotSupportedError ? e.message : `Failed: ${(e as Error).message}`, 'error');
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
          {confirmDel ? (
            <button className="btn btn-small btn-danger" onClick={() => void act(() => api().deleteVersion(projectId, v.id), 'Version deleted')} onBlur={() => setConfirmDel(false)} autoFocus>
              Delete?
            </button>
          ) : (
            <button
              className="icon-btn"
              disabled={busy || ro || active || list.items.length < 2}
              title={ro ? roTitle : active ? 'The active version cannot be deleted (open another one first)' : list.items.length < 2 ? 'A project keeps at least one version' : 'Delete'}
              onClick={() => setConfirmDel(true)}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ProjectBlock({ p }: { p: ProjectSummary }) {
  // the list may already carry the versions ({active, versions: [...]} or {versions: {active, items}})
  const [versions, setVersions] = useState<VersionList | null | undefined>(
    () => asVersionList({ active: (p as { active?: string }).active, versions: p.versions }, true) ?? undefined,
  );
  const [open, setOpen] = useState(true);
  const load = useCallback(() => {
    api()
      .versions(p.id)
      .then(setVersions)
      .catch(() => setVersions(null));
  }, [p.id]);
  useEffect(load, [load]);
  const items = versions?.items ?? [];
  const active = versions?.active;
  return (
    <section className="p-block">
      <header className="p-head">
        <button className="icon-btn" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? 'Collapse' : 'Expand'}>
          <ChevronDown size={15} className={open ? '' : 'rot-90'} />
        </button>
        <div className="grow">
          <div className="p-name">{p.name}</div>
          <div className="muted small">
            {p.source ? baseName(p.source) : ''}
            {p.duration ? ` · ${formatTime(p.duration)}` : ''}
            {p.updated ? ` · edited ${when(p.updated)}` : ''}
            {items.length ? ` · ${items.length} version${items.length > 1 ? 's' : ''}` : ''}
          </div>
        </div>
        <a className="btn btn-small" {...linkProps(versionHref(p.id))}>
          Open
        </a>
      </header>
      {open && (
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
            items.map((v) => <VersionCard key={v.id} projectId={p.id} v={v} active={v.id === active} list={versions} onChanged={load} />)}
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
  const uploads = useUploads(useShallow((s) => s.items.filter((u) => u.purpose === 'project')));
  const seenDone = useRef(new Set<string>());

  const refresh = useCallback(() => {
    setError(null);
    api()
      .listProjects()
      .then(setList)
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    refresh();
    document.title = 'Projects - Reel Studio';
  }, [refresh]);
  useEffect(() => onReconnect(refresh), [refresh]);
  const online = useConnection((s) => s.online);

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

  const shown = useMemo(() => (list ?? []).filter((p) => !q || `${p.name} ${baseName(p.source)}`.toLowerCase().includes(q.toLowerCase())), [list, q]);
  const open = async () => startUploads(await pickFiles('video'));

  return (
    <div className="picker">
      <DropLayer title="Drop videos to start new projects" hint="Several at once is fine. Uploads resume if the connection drops." onFiles={startUploads} />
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
            <p className="muted">Drop one or more videos anywhere on this page, or click to choose files. They upload in the background and open when ready.</p>
          </div>
          <span className="btn">
            <FolderOpen size={15} /> Choose videos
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
              <ProjectBlock key={p.id} p={p} />
            ))}
          </div>
          <ServerPathImport
            onJob={(job, id) => {
              if (job) setPathJob({ job, id });
              else if (id) navigate(projectHref(id));
            }}
          />
        </section>
      </main>
    </div>
  );
}
