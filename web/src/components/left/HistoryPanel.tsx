import { useEffect, useState } from 'react';
import { Bot, CircleDot, RefreshCw, RotateCcw, User } from 'lucide-react';
import { api } from '../../api';
import type { RevisionInfo } from '../../api/types';
import { normalizePlan } from '../../model/plan';
import { commitPlan, jumpToHistory } from '../../state/actions';
import { toast, useEditor } from '../../state/store';

function ago(at: number | string | undefined): string {
  if (at === undefined) return '';
  const t = typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(t)) return String(at);
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(t).toLocaleString();
}

export function HistoryPanel() {
  const history = useEditor((s) => s.history);
  const id = useEditor((s) => s.projectId);
  const [revs, setRevs] = useState<RevisionInfo[] | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((x) => x + 1), 15000);
    return () => window.clearInterval(t);
  }, []);
  const loadRevs = () => {
    if (!id) return;
    api().history(id).then(setRevs).catch(() => setRevs([]));
  };
  useEffect(loadRevs, [id]);

  const entries = history.entries.map((e, i) => ({ e, i })).reverse();
  return (
    <div className="history">
      <h3 className="form-title">Undo history</h3>
      <ol className="hist-list">
        {entries.map(({ e, i }) => (
          <li key={`${i}-${e.at}`}>
            <button
              className={`hist-item ${i === history.index ? 'current' : ''} ${i > history.index ? 'future' : ''}`}
              onClick={() => jumpToHistory(i)}
              title={new Date(e.at).toLocaleTimeString()}
            >
              {e.source === 'external' ? <Bot size={13} /> : e.source === 'init' ? <CircleDot size={13} /> : <User size={13} />}
              <span className="grow ellipsis">{e.label}</span>
              <span className="muted small">{ago(e.at)}</span>
            </button>
          </li>
        ))}
      </ol>
      <h3 className="form-title row between">
        Saved revisions (server)
        <button className="icon-btn" onClick={loadRevs} title="Refresh">
          <RefreshCw size={13} />
        </button>
      </h3>
      {!revs && <div className="muted small">Loading…</div>}
      {revs && !revs.length && <div className="muted small">No revisions yet.</div>}
      <ol className="hist-list">
        {(revs ?? []).slice(0, 50).map((r) => (
          <li key={String(r.rev)} className="row between rev-row">
            <span className="small">
              <b>#{String(r.rev)}</b> {r.summary ?? ''} <span className="muted">{ago(r.at)}</span>
            </span>
            <button
              className="icon-btn"
              title="Restore this revision (as a new undoable step)"
              onClick={async () => {
                if (!id) return;
                try {
                  const plan = await api().revision(id, r.rev);
                  const norm = normalizePlan(plan, useEditor.getState().catalog);
                  commitPlan(() => norm, `Restore revision #${r.rev}`);
                } catch (err) {
                  toast(`Could not load revision: ${(err as Error).message}`, 'error');
                }
              }}
            >
              <RotateCcw size={13} />
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
