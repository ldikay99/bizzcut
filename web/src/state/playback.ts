// Playback clock, outside React. The playhead, time display and overlay subscribe directly and update the DOM
// in requestAnimationFrame, so playing never re-renders the component tree.
import { DEFAULT_FPS, clamp, frameAt, seekTimeForFrame } from '../model/time';

type TimeFn = (t: number) => void;
type StateFn = (s: PlaybackState) => void;

export interface PlaybackState {
  playing: boolean;
  rate: number;
  loop: boolean;
  loopIn: number;
  loopOut: number;
  hasVideo: boolean;
}

class Playback {
  private t = 0;
  private dur = 0;
  fps = DEFAULT_FPS;
  video: HTMLVideoElement | null = null;
  private raf = 0;
  private last = 0;
  private timeSubs = new Set<TimeFn>();
  private stateSubs = new Set<StateFn>();
  private pendingSeek: number | null = null;
  private seeking = false;
  st: PlaybackState = { playing: false, rate: 1, loop: false, loopIn: 0, loopOut: 0, hasVideo: false };

  get time() {
    return this.t;
  }
  get duration() {
    return this.dur;
  }
  get playing() {
    return this.st.playing;
  }

  setDuration(d: number) {
    this.dur = Math.max(0, d);
    if (this.st.loopOut <= 0 || this.st.loopOut > this.dur) this.patch({ loopOut: this.dur });
    if (this.t > this.dur) this.seek(this.dur);
  }

  attach(video: HTMLVideoElement | null) {
    if (this.video === video) return;
    if (this.video) {
      this.video.removeEventListener('seeked', this.onSeeked);
      this.video.removeEventListener('ended', this.onEnded);
    }
    this.video = video;
    if (video) {
      video.addEventListener('seeked', this.onSeeked);
      video.addEventListener('ended', this.onEnded);
      this.applySeek(this.t);
    }
    this.patch({ hasVideo: !!video });
  }

  private onSeeked = () => {
    this.seeking = false;
    if (this.pendingSeek !== null) {
      const p = this.pendingSeek;
      this.pendingSeek = null;
      this.applySeek(p);
    }
  };

  private onEnded = () => {
    if (this.st.loop) this.seek(this.st.loopIn, true);
    else this.pause();
  };

  private patch(p: Partial<PlaybackState>) {
    this.st = { ...this.st, ...p };
    this.stateSubs.forEach((f) => f(this.st));
  }

  private emit() {
    const t = this.t;
    this.timeSubs.forEach((f) => f(t));
  }

  /** coalesce seeks: while the decoder is busy keep only the latest target (smooth scrubbing) */
  private applySeek(t: number) {
    const v = this.video;
    if (!v || !Number.isFinite(v.duration || NaN)) {
      if (v) this.pendingSeek = t;
      return;
    }
    if (this.seeking) {
      this.pendingSeek = t;
      return;
    }
    this.seeking = true;
    const target = Math.min(seekTimeForFrame(frameAt(t, this.fps), this.fps), Math.max(0, (v.duration || 0) - 0.001));
    if (Math.abs(v.currentTime - target) < 1e-4) {
      this.seeking = false;
      return;
    }
    v.currentTime = target;
  }

  /** call when the video element has metadata (applies a seek requested before it was ready) */
  videoReady() {
    this.seeking = false;
    const p = this.pendingSeek ?? this.t;
    this.pendingSeek = null;
    this.applySeek(p);
  }

  seek(t: number, keepPlaying = false) {
    const nt = clamp(t, 0, this.dur || t);
    const frameT = frameAt(nt, this.fps) / this.fps;
    this.t = this.st.playing && keepPlaying ? nt : frameT;
    if (this.video) {
      if (this.st.playing && keepPlaying && this.st.rate > 0) this.video.currentTime = nt;
      else this.applySeek(this.t);
    }
    this.emit();
  }

  stepFrames(n: number) {
    if (this.st.playing) this.pause();
    this.seek((frameAt(this.t, this.fps) + n) / this.fps);
  }

  play(rate = 1) {
    if (this.dur <= 0) return;
    if (this.t >= this.dur - 1 / this.fps && rate > 0) this.seek(this.st.loop ? this.st.loopIn : 0);
    this.patch({ playing: true, rate });
    const v = this.video;
    if (v) {
      if (rate > 0) {
        v.playbackRate = rate;
        v.play().catch(() => this.patch({ playing: false }));
      } else v.pause();
    }
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
  }

  pause() {
    if (!this.st.playing) return;
    cancelAnimationFrame(this.raf);
    const forward = this.st.rate > 0;
    this.video?.pause();
    this.patch({ playing: false, rate: 1 });
    // settle on a frame boundary so the paused picture and the still frame match
    const v = this.video;
    const t = v && forward ? v.currentTime : this.t;
    this.seek(t);
  }

  toggle() {
    if (this.st.playing) this.pause();
    else this.play();
  }

  /** J/K/L shuttle: L = forward (1x, 2x, 4x), J = reverse (stepped), K = stop */
  shuttle(dir: -1 | 0 | 1) {
    if (dir === 0) return this.pause();
    const r = this.st.rate;
    const same = this.st.playing && Math.sign(r) === dir;
    const next = same ? Math.min(8, Math.abs(r) * 2) * dir : dir;
    this.play(next);
  }

  setLoop(p: { loop?: boolean; loopIn?: number; loopOut?: number }) {
    const loopIn = clamp(p.loopIn ?? this.st.loopIn, 0, this.dur);
    const loopOut = clamp(p.loopOut ?? this.st.loopOut, 0, this.dur);
    this.patch({ ...p, loopIn: Math.min(loopIn, loopOut), loopOut: Math.max(loopIn, loopOut) });
  }

  private tick = (now: number) => {
    if (!this.st.playing) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const v = this.video;
    const { rate, loop, loopIn, loopOut } = this.st;
    let t: number;
    if (v && rate > 0) t = v.currentTime;
    else t = this.t + dt * rate;
    const end = loop && loopOut > loopIn ? loopOut : this.dur;
    const startBound = loop && loopOut > loopIn ? loopIn : 0;
    if (t >= end) {
      if (loop) {
        t = startBound;
        if (v) v.currentTime = t;
      } else {
        t = this.dur;
        this.t = t;
        this.pause();
        this.emit();
        return;
      }
    } else if (t <= startBound && rate < 0) {
      if (loop) t = end;
      else {
        this.t = startBound;
        this.pause();
        this.emit();
        return;
      }
    }
    if (v && rate < 0) this.applySeek(t);
    this.t = t;
    this.emit();
    this.raf = requestAnimationFrame(this.tick);
  };

  onTime(fn: TimeFn): () => void {
    this.timeSubs.add(fn);
    fn(this.t);
    return () => void this.timeSubs.delete(fn);
  }

  onState(fn: StateFn): () => void {
    this.stateSubs.add(fn);
    fn(this.st);
    return () => void this.stateSubs.delete(fn);
  }

  reset() {
    this.pause();
    this.attach(null);
    this.t = 0;
    this.patch({ loop: false, loopIn: 0, loopOut: this.dur });
    this.emit();
  }
}

export const playback = new Playback();
