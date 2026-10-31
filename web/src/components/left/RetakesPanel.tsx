// Suggested cuts of a raw take, under the transcript: the server lists retakes, false starts, fillers, talking to
// yourself and alternate hooks (find_retakes); the user ticks the ones to cut, reads how each join will sound and cuts
// them in one step (cut_retakes, one undo step on the server). Nothing is cut until the user presses Cut.
import { useMemo, useState } from 'react';
import { Check, Scissors, X } from 'lucide-react';
import { api } from '../../api';
import type { RetakeCandidate, RetakeCut, RetakeList } from '../../api/api';
import type { Word } from '../../api/types';
import { formatTime } from '../../model/time';
import { chosenSeconds, struckWords } from '../../model/retakes';
import { playback } from '../../state/playback';
import { flushSave } from '../../state/sync';
import { toast, useEditor } from '../../state/store';
import './retakes.css';

const KIND: Record<RetakeCandidate['kind'], string> = {
  retake: 'Retake',
  false_start: 'False start',
  filler: 'Filler',
  meta: 'Aside',
  alt_hook: 'Extra hook',
};

const list = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

export function RetakesPanel({ words, onStruck, onClose }: { words: Word[]; onStruck(s: Set<number>): void; onClose(): void }) {
  const projectId = useEditor((s) => s.projectId);
  const [found, setFound] = useState<RetakeList | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [joins, setJoins] = useState<RetakeCut | null>(null);
  const [busy, setBusy] = useState(false);
  const [fillers, setFillers] = useState('');
  const [asides, setAsides] = useState('');
  const opts = () => ({ extra_fillers: list(fillers), extra_meta: list(asides) });
  const seconds = useMemo(() => (found ? chosenSeconds(found.candidates, chosen) : 0), [found, chosen]);

  const choose = (next: Set<string>, all = found) => {
    setChosen(next);
    setJoins(null);
    onStruck(all ? struckWords(words, all.candidates, next) : new Set());
  };

  const find = async () => {
    if (!projectId) return;
    setBusy(true);
    try {
      await flushSave();
      const r = await api().retakes(projectId, opts());
      setFound(r);
      // hesitation sounds are pre-ticked; every other suggestion waits for the user
      choose(new Set(r.candidates.filter((c) => !c.check && c.kind !== 'alt_hook').map((c) => c.id)), r);
    } catch (e) {
      toast(`Could not read the take: ${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const run = async (mode: 'suggest' | 'apply') => {
    if (!projectId || !chosen.size) return;
    setBusy(true);
    try {
      await flushSave();
      const r = await api().cutRetakes(projectId, [...chosen], { ...opts(), mode });
      if (mode === 'suggest') setJoins(r);
      else {
        toast(`Cut ${chosen.size} suggestion${chosen.size === 1 ? '' : 's'} (${(r.removed_seconds ?? 0).toFixed(1)} s). Undo brings them back.`);
        setFound(null);
        choose(new Set(), null);
      }
    } catch (e) {
      toast(`${mode === 'apply' ? 'Cut' : 'Preview'} failed: ${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="retakes" aria-label="Suggested cuts">
      <div className="retakes-head row between">
        <span className="retakes-title">
          <Scissors size={13} /> Suggested cuts
        </span>
        <button className="icon-btn" title="Close" onClick={() => { onStruck(new Set()); onClose(); }}>
          <X size={13} />
        </button>
      </div>
      {!found ? (
        <div className="retakes-body col">
          <div className="muted small">Finds retakes, false starts, fillers and asides in this take. Nothing is cut until you choose.</div>
          <input className="input input-small" placeholder="Fillers in your language (comma separated)" value={fillers} onChange={(e) => setFillers(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <input className="input input-small" placeholder="Asides like sorry, again (comma separated)" value={asides} onChange={(e) => setAsides(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <button className="btn btn-small btn-primary" disabled={busy || !words.length} onClick={() => void find()}>
            {busy ? 'Reading the take…' : 'Find suggestions'}
          </button>
        </div>
      ) : (
        <div className="retakes-body col">
          {!found.candidates.length && <div className="muted small">Nothing to suggest: the take reads clean.</div>}
          {found.candidates.length > 0 && (
            <div className="row between small">
              <span className="muted">
                {found.candidates.length} suggestion{found.candidates.length === 1 ? '' : 's'}
              </span>
              <span className="row">
                <button className="link small" onClick={() => choose(new Set(found.candidates.filter((c) => c.kind !== 'alt_hook').map((c) => c.id)))}>
                  all
                </button>
                <button className="link small" onClick={() => choose(new Set())}>
                  none
                </button>
              </span>
            </div>
          )}
          <ul className="retakes-list">
            {found.candidates.map((c) => (
              <li key={c.id} className={`retake ${chosen.has(c.id) ? 'on' : ''}`}>
                <div className="retake-top">
                  <label className="retake-pick">
                    <input
                      type="checkbox"
                      checked={chosen.has(c.id)}
                      onChange={(e) => {
                        const next = new Set(chosen);
                        if (e.target.checked) next.add(c.id);
                        else next.delete(c.id);
                        choose(next);
                      }}
                    />
                    <span className={`retake-kind k-${c.kind}`}>{KIND[c.kind]}</span>
                    <span className={`retake-conf c-${c.confidence}`} title={`${c.confidence} confidence`} />
                  </label>
                  <button className="retake-time mono small" title="Play from here" onClick={() => playback.seek(Math.max(0, c.start - 0.5))}>
                    {formatTime(c.start)}
                  </button>
                </div>
                <s className="retake-text">{c.text}</s>
                {c.said_again && <div className="retake-note muted small">said again: {c.said_again.split(' ').slice(0, 12).join(' ')}…</div>}
                <div className="retake-note muted small">{c.why}</div>
              </li>
            ))}
          </ul>
          {joins && (
            <div className="retakes-joins small">
              <div className="muted">How the joins read:</div>
              {joins.joins.map((j) => (
                <div key={j.at} className="retake-join">
                  <span className="mono muted">{formatTime(j.at)}</span> {j.reads}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {found && (
          <div className="row retakes-actions">
            <button className="btn btn-small" disabled={busy || !chosen.size} onClick={() => void run('suggest')} title="Read every join before cutting">
              Preview joins
            </button>
            <button className="btn btn-small btn-primary" disabled={busy || !chosen.size} onClick={() => void run('apply')} title="Cut the ticked suggestions (one undo step)">
              <Check size={12} /> Cut {chosen.size} ({seconds.toFixed(1)} s)
            </button>
            <button className="link small" disabled={busy} onClick={() => void find()}>
              find again
            </button>
          </div>
      )}
    </div>
  );
}
