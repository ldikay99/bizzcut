import { useCallback, useEffect, useRef, useState } from 'react';
import { EmptyProjects, EmptySearch } from '../brand/Illustrations';
import { FolderOpen, Plus, RefreshCw, Search } from 'lucide-react';
import { Imagotype } from '../brand/Brand';
import { api, MOCK } from '../api';
import type { Job, ProjectSummary } from '../api/types';
import { linkProps, navigate, projectHref } from '../lib/router';
import { formatTime } from '../model/time';
import { jobFraction, jobLabel } from '../lib/jobs';

function when(u: ProjectSummary['updated']): string {
  if (!u) return '';
  const d = new Date(typeof u === 'number' ? u : Date.parse(u));
  return Number.isNaN(d.getTime()) ? String(u) : d.toLocaleString();
}

export default function ProjectPicker() {
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [source, setSource] = useState('');
  const [job, setJob] = useState<Job | null>(null);
  const pendingId = useRef<string | null>(null);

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

  // follow the creation job
  useEffect(() => {
    if (!job) return;
    const off = api().events.subscribe((e) => {
      if (e.type === 'job' && (e as { job: Job }).job.id === job.id) setJob((e as { job: Job }).job);
    });
    const poll = window.setInterval(() => {
      if (api().events.state() === 'open') return;
      api().job(job.id).then(setJob).catch(() => {});
    }, 1500);
    return () => {
      off();
      window.clearInterval(poll);
    };
  }, [job?.id]);

  useEffect(() => {
    if (job?.state !== 'done') return;
    const r = (job.result ?? {}) as Record<string, unknown>;
    const id = (r.id ?? r.project ?? job.project ?? pendingId.current) as string | undefined;
    if (id) navigate(projectHref(id));
    else refresh();
  }, [job?.state]);

  const create = async () => {
    const s = source.trim().replace(/^"|"$/g, '');
    if (!s) return;
    try {
      setError(null);
      const r = await api().createProject(s);
      if (r.job) {
        pendingId.current = r.id;
        setJob(r.job);
      } else if (r.id) navigate(projectHref(r.id));
      else refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const shown = (list ?? []).filter((p) => !q || `${p.name} ${p.source}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="picker">
      <header className="picker-head">
        <div className="brand">
          <Imagotype size={28} text={17} />
          {MOCK && <span className="badge badge-warn">mock data</span>}
        </div>
      </header>
      <main className="picker-main">
        <section className="picker-new card">
          <h2>New project</h2>
          <p className="muted">Path of a video on this machine. The server analyses it and makes a first cut.</p>
          <div className="row">
            <input
              className="input grow"
              placeholder="C:\Users\me\Videos\take1.mp4"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void create()}
              aria-label="Video path"
            />
            <button className="btn btn-primary" onClick={() => void create()} disabled={!source.trim() || (job !== null && job.state !== 'error' && job.state !== 'done')}>
              <Plus size={15} /> Create
            </button>
          </div>
          {job && (
            <div className="job-line">
              <div className="progress">
                <div className="progress-bar" style={{ width: `${Math.round(jobFraction(job) * 100)}%` }} />
              </div>
              <span className="muted">{jobLabel(job)}</span>
              {job.state === 'error' && <span className="error">{job.error}</span>}
            </div>
          )}
        </section>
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
          {error && <div className="error">{error}</div>}
          {!list && !error && <div className="muted pad">Loading…</div>}
          {list && !shown.length && (
            <div className="empty-state">
              {q ? <EmptySearch /> : <EmptyProjects />}
              <div>{q ? 'No project matches the search.' : 'No projects yet.'}</div>
              {!q && <div className="muted small">Create one from a video path above.</div>}
            </div>
          )}
          <ul className="project-list">
            {shown.map((p) => (
              <li key={p.id}>
                <a className="project-item" {...linkProps(projectHref(p.id))}>
                  <FolderOpen size={18} className="muted" />
                  <div className="grow">
                    <div className="project-name">{p.name}</div>
                    <div className="muted small ellipsis" title={p.source}>
                      {p.source}
                    </div>
                  </div>
                  {p.duration ? <span className="mono small">{formatTime(p.duration)}</span> : null}
                  <span className="muted small">{when(p.updated)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
