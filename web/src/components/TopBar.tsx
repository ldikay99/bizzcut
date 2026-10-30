import { useEffect, useState } from 'react';
import {
  AlertTriangle, Check, ChevronDown, ChevronLeft, CircleDot, Download, Keyboard, Loader2, Redo2, Undo2, Wifi, WifiOff, X,
} from 'lucide-react';
import { api, MOCK } from '../api';
import type { ConnectionState } from '../api/api';
import { SHORTCUT_GROUPS } from '../hooks/useShortcuts';
import { isActive, jobFraction, jobLabel, jobResultUrl } from '../lib/jobs';
import * as A from '../state/actions';
import { flushSave } from '../state/sync';
import { activeVersionName, useEditor } from '../state/store';
import { BrandMark } from '../brand/Brand';
import { playback } from '../state/playback';
import { VersionSwitcher } from './VersionSwitcher';
import { linkProps, pickerHref } from '../lib/router';

function SaveBadge() {
  const save = useEditor((s) => s.save);
  const map = {
    saved: { icon: <Check size={13} />, text: 'Saved', cls: 'ok' },
    dirty: { icon: <CircleDot size={13} />, text: 'Unsaved', cls: 'warn' },
    saving: { icon: <Loader2 size={13} className="spin" />, text: 'Saving…', cls: '' },
    error: { icon: <AlertTriangle size={13} />, text: 'Save failed - retrying', cls: 'err' },
  } as const;
  const m = map[save.state];
  return (
    <button
      className={`save-badge ${m.cls}`}
      title={save.error ?? (save.at ? `Last saved ${new Date(save.at).toLocaleTimeString()}` : '')}
      onClick={() => void flushSave()}
    >
      {m.icon}
      {m.text}
    </button>
  );
}

function Connection() {
  const [st, setSt] = useState<ConnectionState>(api().events.state());
  // a socket that is (re)connecting is not an outage: only a few seconds without it count as disconnected
  const [down, setDown] = useState(false);
  useEffect(() => api().events.onState(setSt), []);
  const open = st === 'open';
  useEffect(() => {
    if (open) {
      setDown(false);
      return;
    }
    const t = window.setTimeout(() => setDown(true), 2500);
    return () => window.clearTimeout(t);
  }, [open]);
  if (MOCK) return <span className="badge badge-warn" title="VITE_MOCK=1: in-browser mock API">mock</span>;
  const shown = st === 'open' ? 'open' : down ? 'closed' : 'connecting';
  const title = shown === 'open' ? 'Live: changes from files / AI appear here' : shown === 'closed' ? 'Live updates paused: reconnecting to the server…' : 'Connecting…';
  return (
    <span className={`conn conn-${shown}`} title={title}>
      {shown === 'closed' ? <WifiOff size={14} /> : <Wifi size={14} />}
    </span>
  );
}

function Jobs() {
  const jobs = useEditor((s) => s.jobs);
  const id = useEditor((s) => s.projectId);
  const [open, setOpen] = useState(false);
  // the player's exact frames are not work the user started: they show as a badge on the player, not here
  const list = Object.values(jobs).filter((j) => j.kind !== 'still').sort((a, b) => String(b.created ?? b.id).localeCompare(String(a.created ?? a.id)));
  const active = list.filter(isActive);
  if (!list.length) return null;
  return (
    <div className="popover-wrap">
      <button className={`btn btn-ghost ${active.length ? 'pulse' : ''}`} onClick={() => setOpen(!open)} title="Jobs">
        {active.length ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
        {active.length ? `${Math.round(jobFraction(active[0]) * 100)}%` : 'Jobs'}
      </button>
      {open && (
        <div className="popover jobs-pop" onMouseLeave={() => setOpen(false)}>
          {list.slice(0, 12).map((j) => {
            const url = jobResultUrl(j, (f) => (id ? api().mediaUrl(id, f) : null));
            return (
              <div key={j.id} className="job-row">
                <div className="grow">
                  <div className="small">{jobLabel(j)}</div>
                  <div className="progress thin">
                    <div className={`progress-bar ${j.state === 'error' ? 'bad' : ''}`} style={{ width: `${jobFraction(j) * 100}%` }} />
                  </div>
                  {j.error && <div className="error small">{j.error}</div>}
                </div>
                {isActive(j) && (
                  <button className="icon-btn" title="Cancel" onClick={() => void A.cancelJob(j.id)}>
                    <X size={14} />
                  </button>
                )}
                {j.state === 'done' && url && (
                  <a className="icon-btn" href={url} target="_blank" rel="noreferrer" title="Open result">
                    <Download size={14} />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Shortcuts() {
  const [open, setOpen] = useState(false);
  return (
    <div className="popover-wrap">
      <button className="icon-btn" onClick={() => setOpen(!open)} title="Keyboard shortcuts">
        <Keyboard size={16} />
      </button>
      {open && (
        <div className="popover shortcuts-pop" onMouseLeave={() => setOpen(false)}>
          {SHORTCUT_GROUPS.map((g) => (
            <table key={g.title}>
              <thead>
                <tr>
                  <th colSpan={2}>{g.title}</th>
                </tr>
              </thead>
              <tbody>
                {g.items.map(([k, d]) => (
                  <tr key={k}>
                    <td>
                      <kbd>{k}</kbd>
                    </td>
                    <td>{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      )}
    </div>
  );
}

/** One primary action (Export) plus, in its menu, the checks that ask the engine for exact pixels. */
function ExportButton({ previewing, versionName }: { previewing: boolean; versionName: string | null }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const t = window.setTimeout(() => window.addEventListener('pointerdown', close, { once: true }), 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pointerdown', close);
    };
  }, [open]);
  const item = (label: string, hint: string, fn: () => void, disabled = false) => (
    <button
      className="menu-item"
      disabled={disabled}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => {
        setOpen(false);
        fn();
      }}
    >
      <span className="col menu-text">
        <span>{label}</span>
        <span className="muted small">{hint}</span>
      </span>
    </button>
  );
  return (
    <div className="popover-wrap split-btn">
      <button className="btn btn-primary split-main" onClick={() => useEditor.setState({ exportOpen: true })} title={`Export ${versionName ?? 'the edit'} (final quality)`}>
        <Download size={15} />
        <span className="btn-label">Export</span>
      </button>
      <button className="btn btn-primary split-more" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} title="Check exact output">
        {previewing ? <Loader2 size={14} className="spin" /> : <ChevronDown size={14} />}
      </button>
      {open && (
        <div className="popover export-menu" role="menu" onPointerDown={(e) => e.stopPropagation()}>
          {item('Render exact frame', 'the engine draws the frame at the playhead, pixel-exact', () => {
            playback.pause();
            useEditor.setState((s) => ({ stillRequest: s.stillRequest + 1 }));
          })}
          {item('Draft render of the whole edit', 'a fast, lower-resolution video of everything - takes a while', () => void A.startPreview(), previewing)}
          <div className="menu-sep" />
          {item('Export…', 'final video, formats and sizes', () => useEditor.setState({ exportOpen: true }))}
        </div>
      )}
    </div>
  );
}

export function TopBar() {
  const name = useEditor((s) => s.project?.name ?? s.projectId ?? '');
  // past the session's first entry, undo walks the saved (server) history
  const canUndo = true;
  const canRedo = useEditor((s) => s.history.index < s.history.entries.length - 1 || s.serverUndoDepth > 0);
  const undoLabel = useEditor((s) => (s.history.index > 0 ? s.history.entries[s.history.index].label : 'from the saved history'));
  const redoLabel = useEditor((s) => s.history.entries[s.history.index + 1]?.label ?? (s.serverUndoDepth > 0 ? 'from the saved history' : ''));
  const previewing = useEditor((s) => Object.values(s.jobs).some((j) => j.kind === 'preview' && isActive(j)));
  const versionName = useEditor(activeVersionName);
  return (
    <header className="topbar">
      <a className="brand-link" {...linkProps(pickerHref())} title="All projects" aria-label="Back to all projects">
        <ChevronLeft size={20} className="brand-back" />
        <BrandMark size={24} />
        <span className="brand-link-text">Projects</span>
      </a>
      <div className="project-title ellipsis" title={name}>
        {name}
      </div>
      <VersionSwitcher />
      <SaveBadge />
      <Connection />
      <div className="sep" />
      <button className="icon-btn" disabled={!canUndo} onClick={A.undo} title={`Undo ${undoLabel} (Ctrl+Z)`}>
        <Undo2 size={16} />
      </button>
      <button className="icon-btn" disabled={!canRedo} onClick={A.redo} title={`Redo ${redoLabel} (Ctrl+Y)`}>
        <Redo2 size={16} />
      </button>
      <div className="grow" />
      <Jobs />
      <Shortcuts />
      <ExportButton previewing={previewing} versionName={versionName} />
    </header>
  );
}
