// Playback clock, outside React. The playhead, time display and overlay subscribe directly and update the DOM
// in requestAnimationFrame, so playing never re-renders the component tree.
import type { EdlMap } from '../model/edlMap';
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
  /** the attached video is the SOURCE played through the edited EDL (the cut is being rebuilt) */
  mapped: boolean;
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
  /** edit time <-> media time when the video is the source played piece by piece (null: media time = edit time) */
  map: EdlMap | null = null;
  /** piece the source video is playing (in a gap: the piece after it, where the video waits) */
  private piece = 0;
  /**
   * playing through a gap of the mapped footage: the video waits paused on the next piece's first frame (black
   * picture and silence are drawn) and the clock runs on its own until the piece starts
   */
  private inGap = false;
  st: PlaybackState = { playing: false, rate: 1, loop: false, loopIn: 0, loopOut: 0, hasVideo: false, mapped: false };

  get time() {
    return this.t;
  }
  /**
   * The edit time the picture is at right now, read from the video (the rAF-sampled `time` can be a frame old):
   * the live soundtrack places its sound on this.
   */
  get preciseTime(): number {
    const v = this.video;
    if (!v || !this.st.playing || this.st.rate <= 0 || v.seeking || this.inGap) return this.t;
    const m = this.map;
    if (!m) return v.currentTime;
    const p = m.pieces[this.piece];
    return p && v.currentTime >= p.srcStart - 0.25 && v.currentTime < p.srcEnd ? m.toEdit(v.currentTime, this.piece) : this.t;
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

  /**
   * Play the attached (source) video through the edited EDL: edit time t shows source time map.toMedia(t), and
   * playing jumps from piece to piece. Set it before attaching the source; null for a cut / draft video.
   */
  setMap(map: EdlMap | null) {
    if (this.map === map) return;
    this.map = map;
    if (map) this.piece = map.pieceAt(this.t);
    const v = this.video;
    if (v && Number.isFinite(v.duration || NaN)) {
      if (this.st.playing && this.st.rate > 0) {
        v.currentTime = this.mediaTime(this.t);
        this.syncGap(this.t);
      } else {
        this.seeking = false;
        this.applySeek(this.t);
      }
    }
    if (this.st.mapped !== !!map) this.patch({ mapped: !!map });
  }

  /** where the video must be to show edit time t */
  private mediaTime(t: number): number {
    const m = this.map;
    if (!m) return t;
    this.piece = m.pieceAt(t);
    return m.toMedia(t);
  }

  /** playing at edit time t: in a gap the video waits paused, out of it it plays */
  private syncGap(t: number) {
    const v = this.video;
    const gap = !!this.map && this.st.playing && this.st.rate > 0 && this.map.gapAt(t);
    if (gap === this.inGap) return;
    this.inGap = gap;
    if (!v) return;
    if (gap) v.pause();
    else if (this.st.playing && this.st.rate > 0) v.play().catch(() => this.patch({ playing: false }));
  }

  /** the clock is in a gap of the footage (the picture is black, the voice silent) */
  get gap(): boolean {
    return this.map ? this.map.gapAt(this.t) : false;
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
      this.seeking = false;
      this.applySeek(this.t);
      // a hot swap (the rebuilt cut replacing the source, or the reverse) keeps playing where it was
      this.inGap = false;
      if (this.st.playing && this.st.rate > 0) {
        video.playbackRate = this.st.rate;
        video.play().catch(() => this.patch({ playing: false }));
        this.syncGap(this.t);
      }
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
    const target = this.map
      ? Math.min(this.mediaTime(seekTimeForFrame(frameAt(t, this.fps), this.fps)), Math.max(0, (v.duration || 0) - 0.001))
      : Math.min(seekTimeForFrame(frameAt(t, this.fps), this.fps), Math.max(0, (v.duration || 0) - 0.001));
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
      if (this.st.playing && keepPlaying && this.st.rate > 0) {
        this.video.currentTime = this.mediaTime(nt);
        this.syncGap(nt);
      } else this.applySeek(this.t);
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
    this.inGap = false;
    if (v) {
      if (rate > 0) {
        v.playbackRate = rate;
        if (this.map?.gapAt(this.t)) {
          // starting in a gap: the clock runs, the video waits for the next piece
          this.inGap = true;
          this.piece = this.map.pieceAt(this.t);
          v.pause();
        } else v.play().catch(() => this.patch({ playing: false }));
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
    this.inGap = false;
    this.video?.pause();
    this.patch({ playing: false, rate: 1 });
    // settle on a frame boundary so the paused picture and the still frame match
    const v = this.video;
    const t = v && forward && !this.map ? v.currentTime : this.t;
    this.seek(t);
  }

  toggle() {
    if (this.st.playing) this.pause();
    else this.play();
  }

  /** J/K/L shuttle: L = forward (1x, 2x, 4x), J = reverse (stepped), K = stop */
  /** playing the source through the EDL: edit time from the video, jumping to the next piece at a piece's end */
  private mappedTime(v: HTMLVideoElement): number {
    const m = this.map!;
    let k = Math.max(0, Math.min(m.pieces.length - 1, this.piece));
    const p = m.pieces[k];
    if (!p) return v.currentTime;
    if (v.seeking) return this.t;
    const mt = v.currentTime;
    if (mt >= p.srcEnd - 0.5 / m.fps) {
      if (k + 1 >= m.pieces.length) return m.duration;
      k += 1;
      this.piece = k;
      v.currentTime = m.pieces[k].srcStart;
      if (m.pieces[k].gapBefore > 0) {
        // a gap before the next piece: black and silence until it starts (the clock runs on its own)
        this.inGap = true;
        v.pause();
        return p.outEnd;
      }
      return m.pieces[k].outStart;
    }
    // a jump the clock did not make: find the piece again
    if (mt < p.srcStart - 0.25) {
      this.piece = m.pieceAt(this.t);
      return this.t;
    }
    return m.toEdit(mt, k);
  }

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
    if (v && rate > 0 && this.map && this.inGap) {
      // crossing a gap: the clock runs; at the next piece the video plays on from its first frame
      t = this.t + dt * rate;
      const p = this.map.pieces[this.piece];
      if (!p || t >= p.outStart - 1e-6) {
        if (p) t = p.outStart;
        this.inGap = false;
        if (p) v.currentTime = p.srcStart;
        v.play().catch(() => this.patch({ playing: false }));
      }
    } else if (v && rate > 0) t = this.map ? this.mappedTime(v) : v.currentTime;
    else t = this.t + dt * rate;
    const end = loop && loopOut > loopIn ? loopOut : this.dur;
    const startBound = loop && loopOut > loopIn ? loopIn : 0;
    if (t >= end) {
      if (loop) {
        t = startBound;
        if (v) {
          v.currentTime = this.mediaTime(t);
          this.syncGap(t);
        }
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
