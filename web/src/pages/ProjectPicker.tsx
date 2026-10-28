// Dashboard: every project as a card in a responsive grid (or a list), with its poster, hover scrub, status and
// versions. New projects start by dropping or choosing video or audio files anywhere (resumable uploads); while
// they upload and analyse they are cards in the same grid with live progress. Projects can be deleted (to a trash,
// restorable for 14 days); a project whose analysis failed says why and offers Retry. Importing a path that is
// already on the server is an advanced option.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FolderInput, LayoutGrid, List, Loader2, Plus, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import { api, MOCK } from '../api';
import type { DeletePreview, Job, ProjectSummary, TrashEntry } from '../api/types';
import { BrandMark, Imagotype } from '../brand/Brand';
import { EmptySearch } from '../brand/Illustrations';
import { Checkbox, ConfirmDialog } from '../components/ConfirmDialog';
import { Select } from '../components/fields/Select';
import { errText } from '../components/home/common';
import { ProjectCard, SkeletonCard, type CardActions } from '../components/home/ProjectCard';
import { ProjectPanel } from '../components/home/ProjectPanel';
import { TrashDrawer } from '../components/home/TrashDrawer';
import { ImportTile, UploadTile } from '../components/home/UploadTile';
import { DropLayer } from '../components/upload/DropLayer';
import { pickFiles, type Picked } from '../components/upload/files';
import { filterCounts, filterProjects, gridMove, jobForProject, sortProjects, uploadsToShow, type HomeFilter, type HomeSort, type HomeView } from '../lib/dashboard';
import { navigate, projectHref } from '../lib/router';
import { addFiles, baseName, formatBytes, isVideo, useUploads } from '../lib/uploads';
import { toast } from '../state/store';
import { onReconnect, useConnection } from '../state/connection';
import '../styles/home.css';

const PREFS = 'reel.home.v1';
const VIDEO_FORMATS = ['MP4', 'MOV', 'HEVC', 'MKV', 'WebM', 'AVI', 'MTS'];
const AUDIO_FORMATS = ['MP3', 'WAV', 'M4A'];
const FILTERS: { id: HomeFilter; label: string; short: string }[] = [
  { id: 'all', label: 'All', short: 'All' },
  { id: 'progress', label: 'In progress', short: 'Active' },
  { id: 'ready', label: 'Ready', short: 'Ready' },
  { id: 'attention', label: 'Needs attention', short: 'Issues' },
];
const SORTS = [
  { value: 'updated', label: 'Last edited' },
  { value: 'name', label: 'Name' },
  { value: 'duration', label: 'Longest first' },
];

function loadPrefs(): { view: HomeView; sort: HomeSort } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}') as { view?: string; sort?: string };
    return { view: p.view === 'list' ? 'list' : 'grid', sort: p.sort === 'name' || p.sort === 'duration' ? p.sort : 'updated' };
  } catch {
    return { view: 'grid', sort: 'updated' };
  }
}

function startUploads(p: Picked) {
  const ok = p.files.map((f, i) => ({ f, h: p.handles[i] ?? null })).filter((x) => isVideo(x.f));
  const skipped = p.files.length - ok.length;
  if (skipped) toast(`${skipped} file${skipped > 1 ? 's' : ''} skipped: a project starts from a video or an audio file`, 'error');
  if (ok.length) addFiles(ok.map((x) => x.f), { purpose: 'project', handles: ok.map((x) => x.h) });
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

/** Advanced: start a project from a file that is already on the server machine. */
function ServerPathImport({ onJob, onClose }: { onJob(job: Job | null, id: string | null, name: string): void; onClose(): void }) {
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    const s = source.trim().replace(/^"|"$/g, '');
    if (!s) return;
    setBusy(true);
    try {
      const r = await api().createProject(s);
      onJob(r.job, r.id, baseName(s));
      setSource('');
      onClose();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="path-import" onClick={(e) => e.stopPropagation()}>
      <FolderInput size={15} className="muted" />
      <input
        className="input grow"
        autoFocus
        placeholder="Path of a video on the server machine"
        value={source}
        onChange={(e) => setSource(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void go();
          if (e.key === 'Escape') onClose();
        }}
        aria-label="Server path"
      />
      <button className="btn btn-small btn-primary" onClick={() => void go()} disabled={!source.trim() || busy}>
        {busy && <Loader2 size={12} className="spin" />} Import
      </button>
      <button className="icon-btn" onClick={onClose} aria-label="Close" title="Close">
        <X size={14} />
      </button>
    </div>
  );
}

/** Three reel frames fanned out, the front one taking an upload: the empty dashboard. */
function HeroArt() {
  return (
    <svg className="hero-art" width="220" height="150" viewBox="0 0 220 150" aria-hidden>
      <defs>
        <linearGradient id="hero-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2c2c36" />
          <stop offset="1" stopColor="#1a1a20" />
        </linearGradient>
      </defs>
      <g transform="rotate(-12 70 92)">
        <rect x="40" y="30" width="58" height="104" rx="10" fill="url(#hero-g)" stroke="#3a3a46" strokeWidth="1.5" />
        <rect x="50" y="112" width="30" height="5" rx="2.5" fill="#3a3a46" />
      </g>
      <g transform="rotate(12 150 92)">
        <rect x="122" y="30" width="58" height="104" rx="10" fill="url(#hero-g)" stroke="#3a3a46" strokeWidth="1.5" />
        <rect x="132" y="112" width="30" height="5" rx="2.5" fill="#3a3a46" />
      </g>
      <rect x="78" y="14" width="64" height="116" rx="11" fill="#141418" stroke="#FFD60A" strokeWidth="1.8" />
      <circle cx="110" cy="62" r="17" fill="rgba(255,214,10,0.12)" />
      <path d="M110 72V53M102 60l8-8 8 8" fill="none" stroke="#FFD60A" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="92" y="98" width="36" height="5" rx="2.5" fill="#FFD60A" opacity="0.85" />
      <rect x="98" y="108" width="24" height="4" rx="2" fill="#3a3a46" />
    </svg>
  );
}

function Formats() {
  return (
    <div className="formats" aria-label="Supported formats">
      {VIDEO_FORMATS.map((f) => (
        <span key={f} className="fmt">
          {f}
        </span>
      ))}
      <span className="fmt more">and more</span>
      <span className="fmt-sep" aria-hidden />
      {AUDIO_FORMATS.map((f) => (
        <span key={f} className="fmt audio">
          {f}
        </span>
      ))}
      <span className="fmt-note muted small">audio becomes a voice-over project</span>
    </div>
  );
}

export default function ProjectPicker() {
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<HomeFilter>('all');
  const [{ view, sort }, setPrefs] = useState(loadPrefs);
  const [pathJob, setPathJob] = useState<{ job: Job; id: string | null; name: string } | null>(null);
  const [showPath, setShowPath] = useState(false);
  const [trash, setTrash] = useState<TrashEntry[]>([]);
  const [trashOpen, setTrashOpen] = useState(false);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [purging, setPurging] = useState<TrashEntry | null>(null);
  const [purgeBusy, setPurgeBusy] = useState(false);
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const uploads = useUploads(useShallow((s) => s.items.filter((u) => u.purpose === 'project')));
  const seenDone = useRef(new Set<string>());
  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const setView = (v: HomeView) => setPrefs((p) => ({ ...p, view: v }));
  const setSort = (s: HomeSort) => setPrefs((p) => ({ ...p, sort: s }));
  useEffect(() => localStorage.setItem(PREFS, JSON.stringify({ view, sort })), [view, sort]);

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
        // background work on an editable project (reading, cutting, transcribing) only reloads the list when it fails
        if ((job.state === 'done' || job.state === 'error' || job.state === 'cancelled') && (job.kind === 'analyze' || job.state !== 'done')) refresh();
      }),
    [refresh],
  );

  // a new upload's project shows up as soon as the server lists it (its analysis then runs on the card)
  const processingKeys = uploads
    .filter((u) => u.state === 'processing' && u.projectId)
    .map((u) => u.projectId)
    .join(',');
  useEffect(() => {
    if (processingKeys) refresh();
  }, [processingKeys, refresh]);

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
      if (job.state === 'error' || job.state === 'cancelled') {
        setPathJob(null);
        refresh();
      }
    });
    return off;
  }, [pathJob?.job.id]);

  // "/" focuses the search (anywhere but in a field)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || t.closest('input, textarea, [contenteditable="true"]') || document.querySelector('.modal-back, .drawer-back')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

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
    const id = deleting?.id;
    setDeleting(null);
    if (details === id) setDetails(null);
    // hide it at once; the server list follows
    setList((l) => (l ? l.filter((p) => p.id !== id) : l));
    toast(`${r.name} moved to Recently deleted`, 'info', 9000, { label: 'Undo', run: () => void restore(r.trashId, r.name) });
    refresh();
  };

  const open = async () => startUploads(await pickFiles('video'));

  // stable for the memoised cards
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const actions = useMemo<CardActions>(
    () => ({
      onDelete: (p) => setDeleting(p),
      onDetails: (p) => setDetails(p.id),
      onChanged: () => refreshRef.current(),
    }),
    [],
  );

  const all = list ?? [];
  const ids = useMemo(() => new Set(all.map((p) => p.id)), [list]);
  const counts = useMemo(() => filterCounts(all, q), [list, q]);
  const shown = useMemo(() => sortProjects(filterProjects(all, q, filter), sort), [list, q, filter, sort]);
  const tiles = useMemo(() => uploadsToShow(uploads, ids), [uploads, ids]);
  const showTiles = !q && (filter === 'all' || filter === 'progress');
  const empty = !!list && !all.length && !tiles.length && !pathJob;
  const detailsP = details ? all.find((p) => p.id === details) ?? null : null;

  // arrow keys move between cards (rows in the list view); Enter opens
  const gridKeys = (e: React.KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const t = e.target as HTMLElement;
    if (!t.matches('[data-card-link]')) return;
    const links = [...(gridRef.current?.querySelectorAll<HTMLElement>('[data-card-link]') ?? [])];
    const i = links.indexOf(t);
    if (i < 0) return;
    const rects = links.map((l) => (l.closest('[data-card]') ?? l).getBoundingClientRect());
    const k = gridMove(rects, i, e.key);
    if (k >= 0 && k !== i) {
      e.preventDefault();
      links[k].focus();
      links[k].scrollIntoView({ block: 'nearest' });
    }
  };

  const uploadBar = (
    <section
      className={`upbar ${showPath ? 'with-path' : ''}`}
      role="button"
      tabIndex={0}
      aria-label="New project: choose video or audio files"
      onClick={() => void open()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), void open())}
    >
      <span className="upbar-icon" aria-hidden>
        <Upload size={18} />
      </span>
      <div className="upbar-text">
        <div className="upbar-title">Drop videos anywhere to start a project</div>
        <div className="upbar-sub muted small">
          {VIDEO_FORMATS.join(', ')} and more · audio becomes a voice-over · uploads resume if the connection drops
        </div>
      </div>
      <div className="upbar-actions">
        <button
          className="btn btn-ghost btn-small upbar-path"
          onClick={(e) => {
            e.stopPropagation();
            setShowPath(!showPath);
          }}
          title="Advanced: import a video that is already on the server"
          aria-expanded={showPath}
        >
          <FolderInput size={14} /> <span className="upbar-path-text">Server path</span>
        </button>
        <span className="btn upbar-choose">
          <Plus size={14} /> Choose files
        </span>
      </div>
      {showPath && (
        <ServerPathImport
          onClose={() => setShowPath(false)}
          onJob={(job, id, name) => {
            if (job) setPathJob({ job, id, name });
            else if (id) navigate(projectHref(id));
          }}
        />
      )}
    </section>
  );

  return (
    <div className="home">
      <DropLayer title="Drop videos or audio to start new projects" hint="Any video format, or an audio file for a voice-over. Uploads resume if the connection drops." onFiles={startUploads} />
      <header className="home-head">
        <a className="home-brand" href={location.pathname} onClick={(e) => e.preventDefault()} aria-label="Reel Studio">
          <span className="home-brand-full">
            <Imagotype size={28} text={17} />
          </span>
          <span className="home-brand-mark">
            <BrandMark size={28} />
          </span>
          {MOCK && <span className="badge badge-warn">mock data</span>}
        </a>
        <label className="home-search">
          <Search size={15} />
          <input
            ref={searchRef}
            placeholder="Search projects"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQ('');
                (e.target as HTMLInputElement).blur();
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                gridRef.current?.querySelector<HTMLElement>('[data-card-link]')?.focus();
              }
            }}
            aria-label="Search projects"
          />
          {q ? (
            <button className="icon-btn home-search-clear" onClick={() => setQ('')} aria-label="Clear search" title="Clear">
              <X size={13} />
            </button>
          ) : (
            <kbd className="home-search-kbd" aria-hidden>
              /
            </kbd>
          )}
        </label>
        <div className="home-head-actions">
          <button className={`btn btn-ghost home-trash ${trash.length ? '' : 'none'}`} onClick={() => setTrashOpen(true)} title="Recently deleted (kept 14 days)" aria-label={`Recently deleted, ${trash.length}`}>
            <Trash2 size={15} />
            <span className="home-trash-text">Recently deleted</span>
            {trash.length > 0 && <span className="count">{trash.length}</span>}
          </button>
          <button className="btn btn-primary home-new" onClick={() => void open()}>
            <Upload size={15} />
            <span className="home-new-text">Upload</span>
          </button>
        </div>
      </header>

      <main className="home-main">
        {empty ? (
          <section
            className="hero-drop"
            role="button"
            tabIndex={0}
            aria-label="Start your first project: choose video or audio files"
            onClick={() => void open()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), void open())}
          >
            <HeroArt />
            <h1 className="hero-title">Start your first project</h1>
            <p className="hero-text muted">
              Drop a video here or anywhere on this page. It uploads in the background, gets analysed and opens in the editor when it is ready.
            </p>
            <span className="btn btn-primary btn-large">
              <Upload size={16} /> Choose files
            </span>
            <Formats />
            <div className="hero-foot small muted" onClick={(e) => e.stopPropagation()}>
              Uploads resume if the connection drops.
              <button className="link" onClick={() => setShowPath(!showPath)}>
                Import a video already on the server
              </button>
            </div>
            {showPath && (
              <div className="hero-path">
                <ServerPathImport
                  onClose={() => setShowPath(false)}
                  onJob={(job, id, name) => {
                    if (job) setPathJob({ job, id, name });
                    else if (id) navigate(projectHref(id));
                  }}
                />
              </div>
            )}
          </section>
        ) : (
          <>
            <div className="home-toolbar">
              <h1 className="home-title">
                Projects
                {list && <span className="home-count">{all.length}</span>}
              </h1>
              <div className="seg home-filters" role="tablist" aria-label="Show">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    role="tab"
                    aria-selected={filter === f.id}
                    className={`seg-btn ${filter === f.id ? 'on' : ''} ${f.id === 'attention' && counts.attention ? 'warn' : ''}`}
                    onClick={() => setFilter(f.id)}
                    disabled={f.id !== 'all' && !counts[f.id] && filter !== f.id}
                  >
                    <span className="seg-long">{f.label}</span>
                    <span className="seg-short">{f.short}</span>
                    <span className="seg-count">{counts[f.id]}</span>
                  </button>
                ))}
              </div>
              <div className="home-tools">
                <Select small value={sort} options={SORTS} onChange={(v) => setSort(v as HomeSort)} ariaLabel="Sort projects" className="home-sort" />
                <div className="seg seg-icons" role="group" aria-label="View">
                  <button className={`seg-btn ${view === 'grid' ? 'on' : ''}`} aria-pressed={view === 'grid'} onClick={() => setView('grid')} title="Grid" aria-label="Grid view">
                    <LayoutGrid size={15} />
                  </button>
                  <button className={`seg-btn ${view === 'list' ? 'on' : ''}`} aria-pressed={view === 'list'} onClick={() => setView('list')} title="List" aria-label="List view">
                    <List size={15} />
                  </button>
                </div>
                <button className="icon-btn home-refresh" onClick={refresh} title="Refresh" aria-label="Refresh">
                  <RefreshCw size={15} />
                </button>
              </div>
            </div>

            {uploadBar}

            {error && !online && (
              <div className="home-notice">
                <Loader2 size={18} className="spin" />
                <div>
                  <div>Reconnecting to the server…</div>
                  <div className="muted small">The projects load as soon as it answers.</div>
                </div>
              </div>
            )}
            {error && online && (
              <div className="home-notice error">
                <span className="grow">{error}</span>
                <button className="btn btn-small" onClick={refresh}>
                  Retry
                </button>
              </div>
            )}

            {view === 'list' && (shown.length > 0 || (showTiles && (tiles.length > 0 || pathJob))) && (
              <div className="prow-head small muted" aria-hidden>
                <span>Name</span>
                <span>Status</span>
                <span className="prow-versions">Versions</span>
                <span className="prow-num prow-len">Length</span>
                <span className="prow-num prow-fmt">Format</span>
                <span className="prow-when">Edited</span>
                <span />
              </div>
            )}
            <div ref={gridRef} className={`home-grid view-${view}`} onKeyDown={gridKeys} role={view === 'list' ? 'list' : undefined} aria-label="Projects" aria-busy={!list}>
              {showTiles && pathJob && <ImportTile job={pathJob.job} name={pathJob.name} view={view} />}
              {showTiles && tiles.map((u) => <UploadTile key={u.key} u={u} view={view} onOpen={(id) => navigate(projectHref(id))} />)}
              {!list && !error && Array.from({ length: 8 }, (_, i) => <SkeletonCard key={i} view={view} />)}
              {shown.map((p, i) => (
                <ProjectCard key={p.id} p={p} job={jobForProject(p, jobs, uploads)} view={view} index={i} actions={actions} />
              ))}
            </div>

            {list && all.length > 0 && !shown.length && (
              <div className="home-empty">
                <EmptySearch />
                <div>{q ? `No project matches "${q}".` : 'No project here.'}</div>
                <button
                  className="btn btn-small"
                  onClick={() => {
                    setQ('');
                    setFilter('all');
                  }}
                >
                  Show all projects
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {detailsP && <ProjectPanel p={detailsP} job={jobForProject(detailsP, jobs, uploads)} onClose={() => setDetails(null)} onChanged={refresh} onDelete={() => setDeleting(detailsP)} />}
      {trashOpen && <TrashDrawer entries={trash} onRestore={(t) => restore(t.trashId, t.name)} onPurge={setPurging} onClose={() => setTrashOpen(false)} />}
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
          <p>Everything in this entry is removed from the disk now ({formatBytes(purging.size)}). This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
