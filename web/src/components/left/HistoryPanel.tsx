// Edit history: this session's undo stack (instant, jump anywhere) and every saved revision of the project
// (persists across reloads; each shows when, what and who; restoring creates a new revision, nothing is lost).
import { useCallback, useEffect, useState } from 'react';
import { Bot, CircleDot, FileCode2, History as HistoryIcon, Layers3, RefreshCw, RotateCcw, Undo2, User } from 'lucide-react';
import { api } from '../../api';
import type { RevisionInfo } from '../../api/types';
import { jumpToHistory } from '../../state/actions';
import { restoreRevision } from '../../state/sync';
import { useEditor } from '../../state/store';

function ago(at: number | string | undefined): string {
  if (at === undefined) return '';
  const t = typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(t)) return String(at);
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const WHO: Record<string, { label: string; icon: React.ReactNode }> = {
  editor: { label: 'You (editor)', icon: <User size={13} /> },
  api: { label: 'AI / API', icon: <Bot size={13} /> },
  mcp: { label: 'AI (MCP)', icon: <Bot size={13} /> },
  file: { label: 'File edit', icon: <FileCode2 size={13} /> },
  revert: { label: 'Restore', icon: <RotateCcw size={13} /> },
  undo: { label: 'Undo', icon: <Undo2 size={13} /> },
  version: { label: 'Version', icon: <Layers3 size={13} /> },
};

function who(source: string | undefined) {
  return WHO[source ?? ''] ?? { label: source ? source : 'Saved', icon: <HistoryIcon size={13} /> };
}

function tidy(summary: string | undefined): string {
  if (!summary) return 'Saved';
  if (summary === 'initial') return 'Project as first opened';
  return summary.replace(/^file edit: /, '');
}

export function HistoryPanel() {
  const history = useEditor((s) => s.history);
  const id = useEditor((s) => s.projectId);
  const saveAt = useEditor((s) => s.save.at);
  const version = useEditor((s) => s.versions?.active);
  const [revs, setRevs] = useState<RevisionInfo[] | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((x) => x + 1), 30000);
    return () => window.clearInterval(t);
  }, []);
  const load = useCallback(() => {
    if (!id) return;
    api().history(id).then(setRevs).catch(() => setRevs([]));
    api().historyState(id).then((st) => setCursor(st?.cursor ?? null)).catch(() => {});
  }, [id]);
  // after every save (and version switch) the list grows
  useEffect(load, [load, saveAt, version]);

  const session = history.entries.map((e, i) => ({ e, i })).reverse();
  const saved = (revs ?? []).slice().sort((a, b) => Number(b.rev) - Number(a.rev));
  const mine = saved.filter((r) => !version || !r.version || r.version === version);

  return (
    <div className="history">
      <h3 className="form-title">This session</h3>
      <ol className="hist-list">
        {session.map(({ e, i }) => (
          <li key={`${i}-${e.at}`}>
            <button
              className={`hist-item ${i === history.index ? 'current' : ''} ${i > history.index ? 'future' : ''}`}
              onClick={() => jumpToHistory(i)}
              title={`${new Date(e.at).toLocaleTimeString()}${i > history.index ? ' - undone (click to redo up to here)' : ''}`}
            >
              {e.source === 'external' ? <Bot size={13} /> : e.source === 'init' ? <CircleDot size={13} /> : <User size={13} />}
              <span className="grow ellipsis">{e.label}</span>
              <span className="muted small">{ago(e.at)}</span>
            </button>
          </li>
        ))}
      </ol>

      <h3 className="form-title row between">
        Saved history
        <button className="icon-btn" onClick={load} title="Refresh">
          <RefreshCw size={13} />
        </button>
      </h3>
      <p className="muted small hist-note">Kept on the server: survives reloads. Ctrl+Z walks back into it once this session's steps run out. Restoring adds a new step, so nothing is lost.</p>
      {!revs && <div className="muted small">Loading…</div>}
      {revs && !mine.length && <div className="muted small">Nothing saved yet.</div>}
      <ol className="hist-list">
        {mine.slice(0, 200).map((r) => {
          const w = who(r.source);
          const current = cursor !== null && Number(r.rev) === cursor;
          return (
            <li key={String(r.rev)} className={`rev-row ${current ? 'current' : ''}`}>
              <span className="rev-who" title={w.label}>
                {w.icon}
              </span>
              <div className="grow rev-main">
                <div className="rev-summary" title={tidy(r.summary)}>
                  {tidy(r.summary)}
                </div>
                <div className="muted small">
                  {ago(r.at)} · {w.label}
                  {r.files?.length ? ` · ${r.files.map((f) => (f === 'edl' ? 'cut' : 'transcript')).join(', ')}` : ''}
                  {current ? ' · current' : ''}
                </div>
              </div>
              {!current && (
                <button className="icon-btn" title={`Restore revision ${r.rev} (as a new step)`} onClick={() => void restoreRevision(r.rev).then(load)}>
                  <RotateCcw size={13} />
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
