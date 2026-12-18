// Top-bar version switcher: the version this tab edits, the others to open here, duplicate as a new version, rename,
// make it the project default. Switching only changes this tab: other tabs, people and the AI keep their version.
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, Home, Layers3, Loader2, Pencil } from 'lucide-react';
import { linkProps, pickerHref } from '../lib/router';
import { duplicateAsNewVersion, renameActiveVersion, setDefaultVersion, switchVersion } from '../state/sync';
import { useEditor } from '../state/store';

function ago(u: string | number | undefined) {
  if (u === undefined) return '';
  const t = typeof u === 'number' ? u : Date.parse(u);
  if (!Number.isFinite(t)) return '';
  const s = (Date.now() - t) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
}

export function VersionSwitcher() {
  const versions = useEditor((s) => s.versions);
  const switching = useEditor((s) => s.switchingVersion);
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      setRenaming(false);
    };
    const off = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', off, true);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', off, true);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  if (!versions) return null;
  const active = versions.items.find((v) => v.id === versions.active);
  const def = versions.default ?? versions.active;
  const ro = !versions.writable;
  const roTitle = 'Needs the server update for versions';
  return (
    <div className="popover-wrap version-switch" ref={ref}>
      <button className={`vs-trigger ${open ? 'open' : ''}`} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} title="Versions of this project">
        {switching ? <Loader2 size={14} className="spin" /> : <Layers3 size={14} />}
        <span className="ellipsis">{active?.name ?? versions.active}</span>
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="popover vs-pop" role="menu">
          <div className="vs-head muted small" title="Switching opens another version in this tab only">Versions</div>
          {versions.items.map((v) => (
            <button
              key={v.id}
              role="menuitemradio"
              aria-checked={v.id === versions.active}
              className={`vs-item ${v.id === versions.active ? 'current' : ''}`}
              disabled={switching || (ro && v.id !== versions.active)}
              title={ro && v.id !== versions.active ? roTitle : v.name}
              onClick={() => {
                setOpen(false);
                void switchVersion(v.id);
              }}
            >
              <span className="vs-check">{v.id === versions.active && <Check size={13} />}</span>
              <span className="grow vs-name">{v.name}</span>
              {v.id === def && versions.items.length > 1 && (
                <span className="badge" title="Opens by default (home page, links without a version)">default</span>
              )}
              {(v.final || v.finalUrl) && <span className="badge badge-final">final</span>}
              <span className="muted small vs-time">{ago(v.updated)}</span>
            </button>
          ))}
          <div className="vs-sep" />
          {renaming ? (
            <div className="vs-rename">
              <input
                className="input input-small"
                autoFocus
                defaultValue={active?.name ?? ''}
                aria-label="Version name"
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    const name = (e.target as HTMLInputElement).value.trim();
                    if (name) void renameActiveVersion(name);
                    setRenaming(false);
                  }
                }}
              />
            </div>
          ) : (
            <>
              <button
                className="vs-item"
                role="menuitem"
                disabled={ro || switching}
                title={ro ? roTitle : 'Copy this version and continue editing the copy'}
                onClick={() => {
                  setOpen(false);
                  void duplicateAsNewVersion();
                }}
              >
                <span className="vs-check">
                  <Copy size={13} />
                </span>
                <span className="grow">Duplicate as new version</span>
              </button>
              <button className="vs-item" role="menuitem" disabled={ro} title={ro ? roTitle : undefined} onClick={() => setRenaming(true)}>
                <span className="vs-check">
                  <Pencil size={13} />
                </span>
                <span className="grow">Rename this version</span>
              </button>
              {versions.active !== def && (
                <button
                  className="vs-item"
                  role="menuitem"
                  disabled={ro || switching}
                  title={ro ? roTitle : 'Open this version when the project is opened without one (home page). Nobody else changes version.'}
                  onClick={() => {
                    setOpen(false);
                    void setDefaultVersion();
                  }}
                >
                  <span className="vs-check">
                    <Home size={13} />
                  </span>
                  <span className="grow">Set as default version</span>
                </button>
              )}
              <a className="vs-item" role="menuitem" {...linkProps(pickerHref())}>
                <span className="vs-check" />
                <span className="grow">All projects and versions</span>
              </a>
            </>
          )}
          {ro && <div className="vs-note small muted">This server shows versions read-only for now.</div>}
        </div>
      )}
    </div>
  );
}
