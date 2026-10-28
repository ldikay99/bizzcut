// Recently deleted projects in a side sheet: what each entry holds, when it goes for good, Restore and Delete for good.
import { useState } from 'react';
import { ArchiveRestore, Loader2, Trash2 } from 'lucide-react';
import type { TrashEntry } from '../../api/types';
import { relTime } from '../../lib/dashboard';
import { formatBytes } from '../../lib/uploads';
import { Drawer } from './Drawer';

export function daysLeft(iso: string, now = Date.now()): string {
  const d = Math.ceil((Date.parse(iso) - now) / 86400_000);
  return d <= 0 ? 'removed soon' : d === 1 ? 'removed in 1 day' : `removed in ${d} days`;
}

/** "project, video, 2 renders" */
export function trashContents(t: Pick<TrashEntry, 'items'>): string {
  const n = (k: string) => t.items.filter((i) => i.kind === k).length;
  const parts = ['project'];
  if (n('source')) parts.push('video');
  const r = n('final') + n('export');
  if (r) parts.push(`${r} render${r > 1 ? 's' : ''}`);
  return parts.join(', ');
}

export function TrashDrawer({ entries, onRestore, onPurge, onClose }: { entries: TrashEntry[]; onRestore(t: TrashEntry): Promise<void>; onPurge(t: TrashEntry): void; onClose(): void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const total = entries.reduce((a, t) => a + t.size, 0);
  return (
    <Drawer title="Recently deleted" sub={entries.length ? `${entries.length} project${entries.length > 1 ? 's' : ''} · ${formatBytes(total)} · kept 14 days, then removed` : 'Kept 14 days, then removed'} onClose={onClose}>
      {!entries.length && (
        <div className="trash-empty">
          <Trash2 size={22} />
          <div>Nothing here</div>
          <div className="muted small">Deleted projects stay here for 14 days and can be restored with everything they had.</div>
        </div>
      )}
      <ul className="trash-rows">
        {entries.map((t) => (
          <li className="trash-item" key={t.trashId}>
            <div className="trash-item-main">
              <div className="trash-item-name ellipsis" title={t.name}>
                {t.name}
              </div>
              <div className="muted small">
                Deleted {relTime(t.deletedAt)} · {trashContents(t)} · {formatBytes(t.size)}
              </div>
              <div className="trash-item-left small">{daysLeft(t.expiresAt)}</div>
            </div>
            <div className="trash-item-actions">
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
          </li>
        ))}
      </ul>
    </Drawer>
  );
}
