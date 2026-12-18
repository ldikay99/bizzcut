import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { EmptyTranscript } from '../../brand/Illustrations';
import { AudioLines, Captions, Scissors, Type, Wand2 } from 'lucide-react';
import type { Word } from '../../api/types';
import { isActive, jobFraction } from '../../lib/jobs';
import { formatTime, lowerBound } from '../../model/time';
import { editWord, sealHistory, transcribe, wordsToClip } from '../../state/actions';
import { playback } from '../../state/playback';
import { useEditor, useWords } from '../../state/store';
import { Select } from '../fields/Select';
import { RetakesPanel } from './RetakesPanel';

interface Range {
  a: number;
  b: number;
}

const WordList = memo(function WordList({
  words, range, editing, struck, onWordDown, onEdit,
}: {
  words: Word[];
  range: Range | null;
  /** words a ticked suggested cut would remove */
  struck: Set<number>;
  editing: number | null;
  onWordDown(i: number, shift: boolean): void;
  onEdit(i: number | null): void;
}) {
  const lo = range ? Math.min(range.a, range.b) : -1;
  const hi = range ? Math.max(range.a, range.b) : -2;
  return (
    <>
      {words.map((w, i) =>
        editing === i ? (
          <input
            key={i}
            className="word-edit"
            defaultValue={w.w}
            autoFocus
            size={Math.max(3, w.w.length + 1)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const v = (e.target as HTMLInputElement).value.trim();
                if (v && v !== w.w) editWord(i, { w: v });
                sealHistory();
                onEdit(null);
              } else if (e.key === 'Escape') onEdit(null);
              e.stopPropagation();
            }}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v && v !== w.w) editWord(i, { w: v });
              sealHistory();
              onEdit(null);
            }}
          />
        ) : (
          <span
            key={i}
            className={`word ${i >= lo && i <= hi ? 'sel' : ''} ${struck.has(i) ? 'struck' : ''}`}
            data-i={i}
            onMouseDown={(e) => {
              e.preventDefault();
              onWordDown(i, e.shiftKey);
            }}
            onDoubleClick={() => onEdit(i)}
            title={`${formatTime(w.s)} - ${formatTime(w.e)} · double-click to edit`}
          >
            {w.w}
          </span>
        ),
      )}
    </>
  );
});

/** The words are still being decoded (a transcribe job): how far it got, in seconds of the video. */
function Transcribing() {
  const job = useEditor((s) => Object.values(s.jobs).find((j) => j.kind === 'transcribe' && j.project === s.projectId && isActive(j)));
  if (!job) return null;
  const p = job.progress && typeof job.progress === 'object' ? job.progress : null;
  const f = jobFraction(job);
  const sec = p?.stage === 'transcribe' && p.total ? ` ${formatTime(p.done ?? 0)} / ${formatTime(p.total)}` : '';
  return (
    <div className="transcribing small" role="status">
      <div className="row between">
        <span>{job.state === 'queued' ? 'Transcript queued' : `Transcribing${sec}`}</span>
        <span className="mono muted">{Math.round(f * 100)}%</span>
      </div>
      <div className="progress thin">
        <div className="progress-bar processing" style={{ width: `${Math.max(2, f * 100)}%` }} />
      </div>
      <div className="muted">Words, captions and pause suggestions fill in as they arrive; you can edit meanwhile.</div>
    </div>
  );
}

/** No words yet: transcription is asked for, never started on import. */
function NoTranscript() {
  const busy = useEditor((s) => Object.values(s.jobs).some((j) => j.kind === 'transcribe' && j.project === s.projectId && isActive(j)));
  const a = useEditor((s) => (s.project?.analysis ?? null) as Record<string, unknown> | null);
  const silent = (a?.probe as { has_audio?: boolean } | undefined)?.has_audio === false;
  const tried = a?.transcript_state === 'done';
  if (busy) return null;
  return (
    <div className="empty-state">
      <EmptyTranscript />
      {silent ? (
        <div>This video has no sound to transcribe.</div>
      ) : tried ? (
        <div>No speech was found in this video.</div>
      ) : (
        <>
          <div>No transcript for this project yet.</div>
          <button className="btn btn-primary" onClick={() => void transcribe()} title="Transcribe the voice: words with their times, for captions and pause cuts">
            <AudioLines size={14} /> Transcribe
          </button>
          <div className="muted small">The words fill in as they are transcribed; you can keep editing meanwhile.</div>
        </>
      )}
    </div>
  );
}

export function TranscriptPanel() {
  const words = useWords();
  const effects = useEditor((s) => s.effects);
  const [range, setRange] = useState<Range | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [follow, setFollow] = useState(true);
  const [fx, setFx] = useState('split-headline');
  const [cuts, setCuts] = useState(false);
  const [struck, setStruck] = useState<Set<number>>(() => new Set());
  const box = useRef<HTMLDivElement>(null);
  const starts = useMemo(() => Float64Array.from(words, (w) => w.s), [words]);
  const textFx = useMemo(
    () => effects.filter((e) => e.name !== 'kinetic' && e.name !== 'captions' && e.params.some((p) => p.key === 'text' && p.type === 'text')),
    [effects],
  );

  // highlight the spoken word without re-rendering the list
  useEffect(() => {
    let cur = -1;
    return playback.onTime((t) => {
      const el = box.current;
      if (!el) return;
      const i = Math.max(0, lowerBound(starts, t + 1e-4) - 1);
      const idx = words[i] && t <= words[i].e + 0.15 ? i : -1;
      if (idx === cur) return;
      el.querySelector('.word.now')?.classList.remove('now');
      cur = idx;
      if (idx < 0) return;
      const span = el.querySelector(`[data-i="${idx}"]`);
      span?.classList.add('now');
      if (follow && playback.playing && span) (span as HTMLElement).scrollIntoView({ block: 'nearest' });
    });
  }, [starts, words, follow]);

  if (!words.length)
    return (
      <div className="transcript">
        <Transcribing />
        <NoTranscript />
      </div>
    );

  const lo = range ? Math.min(range.a, range.b) : -1;
  const hi = range ? Math.max(range.a, range.b) : -1;
  const sel = range ? words.slice(lo, hi + 1) : [];

  return (
    <div className="transcript">
      <Transcribing />
      <div className="transcript-bar">
        {sel.length ? (
          <>
            <div className="small">
              <b>{sel.length}</b> word{sel.length > 1 ? 's' : ''} · <span className="mono">{formatTime(sel[0].s)}</span> –{' '}
              <span className="mono">{formatTime(sel[sel.length - 1].e)}</span>
            </div>
            <div className="row wrap">
              <button className="btn btn-small" onClick={() => wordsToClip('captions', sel)} title="Captions clip over these words">
                <Captions size={14} /> Captions
              </button>
              <button className="btn btn-small" onClick={() => wordsToClip('kinetic', sel)} title="Kinetic text landing on the spoken times">
                <Wand2 size={14} /> Kinetic
              </button>
              <span className="join">
                <Select small ariaLabel="Text effect" value={fx} options={textFx.map((e) => ({ value: e.name, label: e.label }))} onChange={setFx} />
                <button className="btn btn-small" onClick={() => wordsToClip(fx, sel)} title="Text effect with these words">
                  <Type size={14} /> Add
                </button>
              </span>
            </div>
          </>
        ) : (
          <div className="muted small">Click a word to seek · shift-click to select a phrase · double-click to fix a word</div>
        )}
        <div className="row between">
          <label className="check small">
            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow playback
          </label>
          {!cuts && (
            <button className="btn btn-small" onClick={() => setCuts(true)} title="Retakes, false starts and fillers of this take, as suggestions to tick">
              <Scissors size={13} /> Suggested cuts
            </button>
          )}
        </div>
      </div>
      <div className="words" ref={box}>
        <WordList
          words={words}
          range={range}
          editing={editing}
          struck={struck}
          onEdit={setEditing}
          onWordDown={(i, shift) => {
            if (shift && range) setRange({ a: range.a, b: i });
            else {
              setRange({ a: i, b: i });
              playback.pause();
              playback.seek(words[i].s);
            }
          }}
        />
      </div>
      {cuts && <RetakesPanel words={words} onStruck={setStruck} onClose={() => setCuts(false)} />}
      {sel.length === 1 && (
        <div className="word-times row small">
          <span className="muted">Word timing</span>
          <label>
            s{' '}
            <input
              className="input input-small mono"
              type="number"
              step={0.01}
              value={sel[0].s}
              onChange={(e) => editWord(lo, { s: Number(e.target.value) })}
              onBlur={sealHistory}
            />
          </label>
          <label>
            e{' '}
            <input
              className="input input-small mono"
              type="number"
              step={0.01}
              value={sel[0].e}
              onChange={(e) => editWord(lo, { e: Number(e.target.value) })}
              onBlur={sealHistory}
            />
          </label>
          <button className="btn btn-small" onClick={() => editWord(lo, { s: +playback.time.toFixed(3) })}>
            s = playhead
          </button>
        </div>
      )}
    </div>
  );
}
