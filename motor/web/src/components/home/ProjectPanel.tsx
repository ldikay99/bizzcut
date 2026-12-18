// Details of one project in a side sheet: a large poster with hover scrub, what the project is (source, length,
// format, last edit), why it failed with Retry, and every version with its final render - open, download,
// duplicate, rename, delete.
import { useEffect, useRef, useState } from 'react';
import { Copy, Download, ExternalLink, Loader2, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { api } from '../../api';
import type { Job, ProjectSummary, VersionItem, VersionList } from '../../api/types';
import { ConfirmDialog } from '../ConfirmDialog';
import { aspectOf, clock, hasFinal, projectStatus, relTime, versionChip } from '../../lib/dashboard';
import { jobElapsed } from '../../lib/jobs';
import { linkProps } from '../../lib/router';
import { baseName, downloadHref } from '../../lib/uploads';
import { toast } from '../../state/store';
import { useTicker } from '../upload/UploadCard';
import { activeVersion, errText, listVersions, media, versionHref } from './common';
import { Drawer } from './Drawer';
import { Poster } from './Poster';
import { ProgressRing, StatePill } from './Status';

function VersionRow({ projectId, projectName, v, active, list, onChanged, onDeleteProject }: {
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
  const [busy, setBusy] = useState(false);
  const committed = useRef(false);
  const finalUrl = v.finalUrl ? media(projectId, v.finalUrl) : null;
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
  const commitRename = (value: string) => {
    if (committed.current) return; // Enter then blur: only once
    committed.current = true;
    setRenaming(false);
    const name = value.trim();
    if (name && name !== v.name) void act(() => api().renameVersion(projectId, v.id, name));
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
    <li className={`vrow ${active ? 'active' : ''}`}>
      <a {...linkProps(versionHref(projectId, v.id))} className="vrow-thumb" title={`Open ${v.name}`} aria-label={`Open ${v.name}`}>
        <Poster src={media(projectId, v.thumb)} sheet={media(projectId, v.sheet)} scrub={false} />
        <span className="vrow-letter">{versionChip(v)}</span>
      </a>
      <div className="vrow-body">
        {renaming ? (
          <input
            className="input input-small"
            autoFocus
            defaultValue={v.name}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                committed.current = true;
                setRenaming(false);
              }
              if (e.key === 'Enter') commitRename((e.target as HTMLInputElement).value);
            }}
            onBlur={(e) => commitRename(e.target.value)}
            aria-label="Version name"
          />
        ) : (
          <a {...linkProps(versionHref(projectId, v.id))} className="vrow-name" title={v.name}>
            {v.name}
          </a>
        )}
        <div className="vrow-meta small">
          <span className="muted">{relTime(v.updated ?? v.created)}</span>
          {active && <span className="badge badge-accent" title="Opens when the project is opened without a version">default</span>}
          {hasFinal(v) && <span className="badge badge-final">final rendered</span>}
        </div>
        <div className="vrow-actions">
          <a className="btn btn-small btn-primary" {...linkProps(versionHref(projectId, v.id))}>
            Open
          </a>
          {finalUrl && (
            <a className="icon-btn" href={downloadHref(finalUrl)} download title="Download the final video" aria-label={`Download the final video of ${v.name}`}>
              <Download size={14} />
            </a>
          )}
          <button className="icon-btn" disabled={busy || ro} title={ro ? roTitle : 'Duplicate as a new version'} aria-label={`Duplicate ${v.name}`} onClick={() => void act(() => api().duplicateVersion(projectId, v.id, `${v.name} (copy)`), 'Version duplicated')}>
            <Copy size={14} />
          </button>
          <button
            className="icon-btn"
            disabled={busy || ro}
            title={ro ? roTitle : 'Rename'}
            aria-label={`Rename ${v.name}`}
            onClick={() => {
              committed.current = false;
              setRenaming(true);
            }}
          >
            <Pencil size={14} />
          </button>
          <button className="icon-btn danger-hover" disabled={busy || ro} title={ro ? roTitle : 'Delete this version'} aria-label={`Delete ${v.name}`} onClick={() => setConfirmDel(true)}>
            <Trash2 size={14} />
          </button>
          {busy && <Loader2 size={13} className="spin muted" />}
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
                  It is the default version: <strong>{next.name}</strong> becomes the default one.
                </p>
              )}
            </>
          )}
          {hasFinal(v) && <p className="muted">Its final video stays in the project folder.</p>}
        </ConfirmDialog>
      )}
    </li>
  );
}

export function ProjectPanel({ p, job, onClose, onChanged, onDelete }: { p: ProjectSummary; job: Job | null; onClose(): void; onChanged(): void; onDelete(): void }) {
  const fromList = listVersions(p);
  const [fetched, setFetched] = useState<VersionList | null | undefined>(undefined);
  const status = projectStatus(p, job);
  const { state } = status;
  const openable = state === 'ready' || (state !== 'processing' && !!p.hasCut);
  // an older server lists no versions: ask for them (read-only from versions.json when it has no endpoints)
  const load = () => {
    if (fromList || !openable) return;
    api()
      .versions(p.id)
      .then(setFetched)
      .catch(() => setFetched(null));
  };
  useEffect(load, [p.id, !!fromList, openable]);
  const vl = fromList ?? fetched ?? null;
  const active = activeVersion(vl);
  const aspect = aspectOf(p.width, p.height);
  const now = useTicker(state === 'processing');
  const [retrying, setRetrying] = useState(false);
  const changed = () => {
    onChanged();
    if (!fromList) load();
  };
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
  const facts: [string, string][] = [
    ['Source', p.source ? baseName(p.source) : '-'],
    ['Length', clock(p.duration) || '-'],
    ['Format', aspect ? `${aspect.label}${p.width && p.height ? ` · ${p.width} x ${p.height}` : ''}` : '-'],
    ['Last edit', relTime(p.updated) || '-'],
    ['Versions', vl ? String(vl.items.length) : '-'],
    ['Final videos', vl ? String(vl.items.filter(hasFinal).length) : '-'],
  ];
  return (
    <Drawer
      title={p.name}
      sub={p.source ? baseName(p.source) : undefined}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost btn-danger" onClick={onDelete}>
            <Trash2 size={14} /> Delete project
          </button>
          <div className="grow" />
          {openable && (
            <a className="btn btn-primary" {...linkProps(versionHref(p.id))}>
              <ExternalLink size={14} /> Open
            </a>
          )}
        </>
      }
    >
      <div className="panel-poster">
        <Poster src={openable || p.hasCut ? media(p.id, active?.thumb) : null} grab={!active && openable ? media(p.id, 'cut.mp4') : null} sheet={openable ? media(p.id, active?.sheet) : null} ratio={aspect?.ratio} eager>
          <div className="pc-top">{state !== 'ready' && <StatePill state={state} label={status.label} />}</div>
          {state === 'processing' && (
            <div className="pc-progress">
              <ProgressRing fraction={status.fraction} size={64} />
              <div className="pc-progress-text">
                <span>{status.activity}</span>
                {job && jobElapsed(job, now) && <span className="mono muted">{jobElapsed(job, now)}</span>}
              </div>
            </div>
          )}
          <div className="pc-bottom">
            {aspect && <span className="pbadge">{aspect.label}</span>}
            {clock(p.duration) && <span className="pbadge mono">{clock(p.duration)}</span>}
          </div>
        </Poster>
      </div>
      {(state === 'failed' || state === 'incomplete') && (
        <div className="panel-fail" role="alert">
          <div className="panel-fail-title">{status.title}</div>
          <div className="small panel-fail-reason">{status.reason}</div>
          <div className="row">
            <button className="btn btn-small btn-primary" onClick={() => void retry()} disabled={retrying || !p.source}>
              {retrying ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />} Retry
            </button>
          </div>
        </div>
      )}
      <dl className="panel-facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="muted small">{k}</dt>
            <dd className="ellipsis" title={v}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      {openable && (
        <section className="panel-versions">
          <h3 className="panel-h">Versions</h3>
          {vl === null && fetched === undefined && !fromList && (
            <div className="muted small">
              <Loader2 size={13} className="spin" /> Loading versions…
            </div>
          )}
          {vl && (
            <ul className="vrows">
              {vl.items.map((v) => (
                <VersionRow key={v.id} projectId={p.id} projectName={p.name} v={v} active={v.id === vl.active} list={vl} onChanged={changed} onDeleteProject={onDelete} />
              ))}
            </ul>
          )}
          {!vl && fetched === null && (
            <a className="btn btn-small" {...linkProps(versionHref(p.id))}>
              Open the main edit
            </a>
          )}
        </section>
      )}
    </Drawer>
  );
}
