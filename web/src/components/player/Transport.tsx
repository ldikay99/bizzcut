import { useEffect, useRef, useState } from 'react';
import { ChevronFirst, ChevronLast, Pause, Play, Repeat, SkipBack, SkipForward, StepBack, StepForward } from 'lucide-react';
import { formatTime } from '../../model/time';
import type { PlaybackState } from '../../state/playback';
import { playback } from '../../state/playback';
import { useEditor } from '../../state/store';

/** Current time, written straight to the DOM every frame (no React render). */
export function TimeReadout({ className = 'timecode' }: { className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let last = '';
    return playback.onTime((t) => {
      const s = formatTime(t, playback.fps);
      if (s !== last && ref.current) {
        ref.current.textContent = s;
        last = s;
      }
    });
  }, []);
  return <span ref={ref} className={`mono ${className}`} />;
}

export function usePlaybackState(): PlaybackState {
  const [st, setSt] = useState(playback.st);
  useEffect(() => playback.onState(setSt), []);
  return st;
}

export function Transport({ children }: { children?: React.ReactNode }) {
  const st = usePlaybackState();
  const duration = useEditor((s) => s.duration);
  const cuts = useEditor((s) => s.project?.timeline?.cuts);
  const fps = useEditor((s) => s.fps);
  const jumpCut = (dir: 1 | -1) => {
    const t = playback.time;
    const list = [0, ...(cuts ?? []), duration];
    const next = dir > 0 ? list.find((c) => c > t + 1e-3) : [...list].reverse().find((c) => c < t - 1e-3);
    if (next !== undefined) {
      playback.pause();
      playback.seek(next);
    }
  };
  return (
    <div className="transport">
      <div className="transport-left">
        <TimeReadout />
        <span className="muted mono small duration"> / {formatTime(duration, fps)}</span>
        {st.playing && st.rate !== 1 && <span className="badge">{st.rate}×</span>}
      </div>
      <div className="transport-center">
        <button className="icon-btn opt-edge" title="Start (Home)" onClick={() => (playback.pause(), playback.seek(0))}>
          <ChevronFirst size={16} />
        </button>
        <button className="icon-btn opt-cut" title="Previous cut" onClick={() => jumpCut(-1)}>
          <SkipBack size={15} />
        </button>
        <button className="icon-btn" title="Previous frame (←)" onClick={() => playback.stepFrames(-1)}>
          <StepBack size={16} />
        </button>
        <button className="icon-btn play" title="Play / pause (Space)" onClick={() => playback.toggle()}>
          {st.playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <button className="icon-btn" title="Next frame (→)" onClick={() => playback.stepFrames(1)}>
          <StepForward size={16} />
        </button>
        <button className="icon-btn opt-cut" title="Next cut" onClick={() => jumpCut(1)}>
          <SkipForward size={15} />
        </button>
        <button className="icon-btn opt-edge" title="End (End)" onClick={() => (playback.pause(), playback.seek(duration))}>
          <ChevronLast size={16} />
        </button>
      </div>
      <div className="transport-right">
        <button
          className={`icon-btn ${st.loop ? 'on' : ''}`}
          title={`Loop ${formatTime(st.loopIn)} - ${formatTime(st.loopOut)} (R; I / O set in / out)`}
          onClick={() => playback.setLoop({ loop: !st.loop })}
        >
          <Repeat size={15} />
        </button>
        <button className="btn btn-small loop-io" title="Loop in at playhead (I)" onClick={() => playback.setLoop({ loopIn: playback.time, loop: true })}>
          In
        </button>
        <button className="btn btn-small loop-io" title="Loop out at playhead (O)" onClick={() => playback.setLoop({ loopOut: playback.time, loop: true })}>
          Out
        </button>
        {children}
      </div>
    </div>
  );
}
