// One project on the dashboard, as a grid card or a list row: poster with hover scrub, aspect and duration,
// status (live analysis progress, failed with the reason and Retry), versions as chips with their finals, last
// edit, and the quick actions in an overflow menu.
import { memo, useMemo, useState } from 'react';
import { Copy, Download, ExternalLink, Layers, Loader2, PanelRight, RotateCcw, Trash2, TriangleAlert } from 'lucide-react';
import { api } from '../../api';
import type { Job, ProjectSummary, VersionList } from '../../api/types';
import { aspectOf, backgroundLabel, clock, hasFinal, projectStatus, relTime, versionChip, type HomeView } from '../../lib/dashboard';
import { jobElapsed } from '../../lib/jobs';
import { linkProps } from '../../lib/router';
import { baseName, downloadHref } from '../../lib/uploads';
import { toast } from '../../state/store';
import { useTicker } from '../upload/UploadCard';
import { activeVersion, errText, listVersions, media, versionHref } from './common';
import { MenuButton, type MenuEntry } from './Menu';
import { Poster } from './Poster';
import { ProgressRing, StatePill } from './Status';

export interface CardActions {
  onDelete(p: ProjectSummary): void;
  onDetails(p: ProjectSummary): void;
  onChanged(): void;
}

/** Version chips: each opens that version (in that tab only); the default one is outlined, a dot marks a rendered final. */
function VersionChips({ p, vl, max }: { p: ProjectSummary; vl: VersionList; max: number }) {
  const shown = vl.items.slice(0, max);
  const more = vl.items.length - shown.length;
  return (
    <div className="vchips" role="list" aria-label="Versions">
      {shown.map((v) => (
        <a
          key={v.id}
          role="listitem"
          className={`vchip ${v.id === vl.active ? 'active' : ''} ${hasFinal(v) ? 'final' : ''}`}
          {...linkProps(versionHref(p.id, v.id))}
          title={`${v.name}${v.id === vl.active ? ' (default)' : ''}${hasFinal(v) ? ' - final rendered' : ''}`}
          aria-label={`Open ${v.name}`}
          tabIndex={-1}
        >
          {versionChip(v)}
          {hasFinal(v) && <span className="vchip-dot" aria-hidden />}
        </a>
      ))}
      {more > 0 && (
        <span className="vchip more" title={`${more} more version${more > 1 ? 's' : ''}`}>
          +{more}
        </span>
      )}
    </div>
  );
}

function useCardMenu(p: ProjectSummary, vl: VersionList | null, openable: boolean, a: CardActions, retry: () => void): MenuEntry[] {
  const active = activeVersion(vl);
  const st = projectStatus(p, null).state;
  const items: MenuEntry[] = [];
  if (openable) items.push({ label: 'Open', icon: <ExternalLink size={14} />, href: versionHref(p.id), hint: 'Enter' });
  if (openable && vl && vl.items.length > 1) {
    items.push({ heading: 'Open version' });
    for (const v of vl.items)
      items.push({ label: v.name, icon: <span className="menu-letter">{versionChip(v)}</span>, href: versionHref(p.id, v.id), hint: hasFinal(v) ? 'Final' : v.id === vl.active ? 'Default' : undefined, title: v.name });
    items.push('sep');
  }
  if (openable && active)
    items.push({
      label: `Duplicate version ${versionChip(active)}`,
      icon: <Copy size={14} />,
      title: `A new version starting from ${active.name}`,
      run: () =>
        void api()
          .duplicateVersion(p.id, active.id, `${active.name} (copy)`)
          .then(() => {
            toast(`${active.name} duplicated`, 'success');
            a.onChanged();
          })
          .catch((e) => toast(`Failed: ${errText(e)}`, 'error')),
    });
  if (active?.finalUrl) items.push({ label: 'Download final video', icon: <Download size={14} />, href: downloadHref(media(p.id, active.finalUrl)!), download: '' });
  if (st === 'failed' || st === 'incomplete') items.push({ label: 'Analyse again', icon: <RotateCcw size={14} />, run: retry, disabled: !p.source });
  items.push({ label: 'Versions and details', icon: <PanelRight size={14} />, run: () => a.onDetails(p) });
  items.push('sep');
  items.push({ label: 'Delete project', icon: <Trash2 size={14} />, danger: true, run: () => a.onDelete(p), hint: 'Del' });
  return items;
}

export const ProjectCard = memo(function ProjectCard({ p, job, view, index, actions }: { p: ProjectSummary; job: Job | null; view: HomeView; index: number; actions: CardActions }) {
  const vl = useMemo(() => listVersions(p), [p]);
  const active = activeVersion(vl);
  const status = projectStatus(p, job);
  const { state } = status;
  const openable = state === 'ready' || (state !== 'processing' && !!p.hasCut);
  const aspect = aspectOf(p.width, p.height);
  const now = useTicker(state === 'processing');
  const elapsed = job ? jobElapsed(job, now) : '';
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await api().retryProject(p.id);
      toast(`Analysing ${p.name} again`, 'info');
      actions.onChanged();
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      setRetrying(false);
    }
  };
  const menu = useCardMenu(p, vl, openable, actions, () => void retry());
  const poster = p.hasCut || state === 'ready' ? media(p.id, active?.thumb) : null;
  const grab = !active && openable ? media(p.id, 'cut.mp4') : null;
  const sheet = openable ? media(p.id, active?.sheet) : null;
  const edited = relTime(p.updated);
  const nVersions = vl?.items.length ?? 0;
  const finals = vl?.items.filter(hasFinal).length ?? 0;

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      actions.onDelete(p);
    }
  };
  // the card's own focus target (arrow keys move between these): opens the project, else shows the details
  const primary = openable
    ? { as: 'a' as const, props: { ...linkProps(versionHref(p.id)), 'aria-label': `Open ${p.name}` } }
    : { as: 'button' as const, props: { type: 'button' as const, onClick: () => actions.onDetails(p), 'aria-label': `${p.name}: ${status.title || status.activity || 'details'}` } };

  const overlay = (
    <>
      <div className="pc-top">
        {state !== 'ready' && <StatePill state={state} label={status.label} />}
        {state === 'ready' && backgroundLabel(job) && (
          <span className="pbadge" title="The project can be edited; this runs in the background">
            {backgroundLabel(job)}
          </span>
        )}
        {state === 'ready' && active && hasFinal(active) && (
          <span className="pbadge final" title="The default version has a final render">
            Final
          </span>
        )}
      </div>
      {state === 'processing' && (
        <div className="pc-progress">
          <ProgressRing fraction={status.fraction} indeterminate={!job && !p.job} label={`${status.activity} ${Math.round(status.fraction * 100)}%`} />
          <div className="pc-progress-text">
            <span className="ellipsis">{status.activity}</span>
            {elapsed && <span className="mono muted">{elapsed}</span>}
          </div>
        </div>
      )}
      {(state === 'failed' || state === 'incomplete') && !poster && (
        <div className="pc-fail-art" aria-hidden>
          <TriangleAlert size={26} />
        </div>
      )}
      <div className="pc-bottom">
        {aspect && <span className="pbadge">{aspect.label}</span>}
        {clock(p.duration) && <span className="pbadge mono">{clock(p.duration)}</span>}
      </div>
    </>
  );

  if (view === 'list') {
    const Primary = primary.as;
    return (
      <div className={`prow state-${state}`} data-card onKeyDown={keys} role="listitem">
        <Primary className="prow-main" data-card-link {...(primary.props as Record<string, unknown>)}>
          <Poster src={poster} grab={grab} sheet={sheet} ratio={aspect?.ratio} className="prow-thumb" scrub={false} />
          <span className="prow-name">
            <span className="prow-title ellipsis" title={p.name}>
              {p.name}
            </span>
            <span className="muted small ellipsis">{p.source ? baseName(p.source) : status.reason}</span>
          </span>
        </Primary>
        <span className="prow-status">
          {state === 'ready' ? <span className="muted small">{finals ? `${finals} final${finals > 1 ? 's' : ''}` : 'Ready'}</span> : <StatePill state={state} label={status.label} />}
          {state === 'processing' && (
            <span className="progress thin prow-bar">
              <span className="progress-bar processing" style={{ width: `${Math.max(2, status.fraction * 100)}%` }} />
            </span>
          )}
        </span>
        <span className="prow-versions">{vl && openable ? <VersionChips p={p} vl={vl} max={6} /> : <span className="muted small">-</span>}</span>
        <span className="prow-num prow-len mono muted">{clock(p.duration) || '-'}</span>
        <span className="prow-num prow-fmt muted">{aspect?.label ?? '-'}</span>
        <span className="prow-when muted small">{edited}</span>
        <span className="prow-actions">
          {(state === 'failed' || state === 'incomplete') && (
            <button className="btn btn-small" onClick={() => void retry()} disabled={retrying || !p.source}>
              {retrying ? <Loader2 size={12} className="spin" /> : <RotateCcw size={12} />} Retry
            </button>
          )}
          <MenuButton items={menu} label={`Actions for ${p.name}`} />
        </span>
      </div>
    );
  }

  const Primary = primary.as;
  return (
    <article className={`pcard state-${state}`} data-card onKeyDown={keys} style={{ '--i': Math.min(index, 18) } as React.CSSProperties} aria-label={p.name}>
      <Primary className="pc-media" data-card-link {...(primary.props as Record<string, unknown>)}>
        <Poster src={poster} grab={grab} sheet={sheet} ratio={aspect?.ratio} eager={index < 8}>
          {overlay}
        </Poster>
      </Primary>
      <div className="pc-body">
        <div className="pc-title-row">
          {openable ? (
            <a className="pc-title ellipsis" {...linkProps(versionHref(p.id))} title={p.name} tabIndex={-1}>
              {p.name}
            </a>
          ) : (
            <span className="pc-title ellipsis" title={p.name}>
              {p.name}
            </span>
          )}
          <MenuButton items={menu} label={`Actions for ${p.name}`} />
        </div>
        {state === 'failed' || state === 'incomplete' ? (
          <div className="pc-fail" role="alert">
            <div className="pc-fail-reason small" title={status.reason}>
              <strong>{status.title}.</strong> {status.reason}
            </div>
            <div className="pc-fail-actions">
              <button className="btn btn-small btn-primary" onClick={() => void retry()} disabled={retrying || !p.source} title={p.source ? 'Run the analysis again' : 'The source video is missing'}>
                {retrying ? <Loader2 size={12} className="spin" /> : <RotateCcw size={12} />} Retry
              </button>
              <button className="btn btn-small btn-ghost btn-danger" onClick={() => actions.onDelete(p)}>
                <Trash2 size={12} /> Delete
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="pc-meta small">
              {state === 'processing' ? (
                <span className="ellipsis">{p.source && baseName(p.source).replace(/\.[^.]+$/, '') !== p.name ? baseName(p.source) : 'Preparing the first cut'}</span>
              ) : (
                <>
                  <span>{edited ? `Edited ${edited}` : 'Ready'}</span>
                  {nVersions > 0 && (
                    <>
                      <span className="dotsep" aria-hidden />
                      <span>
                        <Layers size={11} className="pc-meta-icon" />
                        {nVersions}
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
            {vl && openable && <VersionChips p={p} vl={vl} max={5} />}
          </>
        )}
      </div>
    </article>
  );
});

/** Placeholder card while the list loads. */
export function SkeletonCard({ view }: { view: HomeView }) {
  if (view === 'list')
    return (
      <div className="prow skeleton" aria-hidden>
        <span className="prow-main">
          <span className="prow-thumb sk" />
          <span className="prow-name">
            <span className="sk sk-line" style={{ width: '60%' }} />
            <span className="sk sk-line" style={{ width: '35%' }} />
          </span>
        </span>
      </div>
    );
  return (
    <div className="pcard skeleton" aria-hidden>
      <div className="pc-media">
        <div className="poster sk" />
      </div>
      <div className="pc-body">
        <span className="sk sk-line" style={{ width: '70%' }} />
        <span className="sk sk-line" style={{ width: '45%' }} />
      </div>
    </div>
  );
}

