// The player's soundtrack (WebAudio), on the playback clock (state/playback.ts):
//
//   <video> (the cut's voice) -> voice curve (the export's gain on the voice, 10 ms) -> voice bed --\
//   stem chunks (4-ch FLAC: bed L/R, fx L/R) -> splitter -> bed gain / fx gain ---------------------+-> limiter -> volume -> out
//   instant layer: sound-effect samples scheduled from the plan as it is now ----------------------/
//
// The stem is the export's music + sound design + media sound with the export's gains (studio/soundtrack.py), so voice
// + stem = the exported audio. While a newer stem is being made the previous one keeps playing; when the plan's sound
// effects moved, the stem's fx channels are swapped for the instant layer (the engine's events, ported to
// events.ts, played from a bank of canonical samples), so a moved clip is heard at its new place at once.
// Decoding happens in the AudioContext (off the main thread); decoded chunks are kept in a byte-bounded LRU around the
// playhead, so a long video never holds its whole soundtrack in memory.
import type { SoundEvent } from './events';
import { createLimiter } from './limiter';
import { soundKey } from './events';
import type { Anchor, StemManifest } from './sync';
import { ByteLru, chunkAt, chunkStarts, ctxTimeOf, curveAt, curvePoints, driftOf, editTimeOf, effectStarts } from './sync';

/** how far ahead sources and ramps are scheduled (s of context time) */
const HORIZON = 2.5;
/** the sound may be this far off the picture before it is re-placed (s); hysteresis over a few frames */
const MAX_DRIFT = 0.028;
const FADE = 0.012;
const SCRUB_LEN = 0.08;

export interface Clock {
  readonly time: number;
  /** the picture's edit time read from the video now (not a frame old) */
  readonly preciseTime: number;
  readonly playing: boolean;
  readonly st: { rate: number };
  readonly video: HTMLVideoElement | null;
}

export type VoiceMode = 'cut' | 'mapped' | 'preview';

interface Gen {
  out: GainNode;
  bed: GainNode;
  fx: GainNode;
  live: GainNode;
  sources: Set<AudioScheduledSourceNode>;
  /** chunk index -> context time it was started at (no double starts) */
  started: Set<number>;
  liveStarted: Set<SoundEvent>;
  anchor: Anchor;
  /** edit time up to which chunks / effects / ramps are scheduled */
  until: number;
  curveUntil: number;
}

export interface SoundtrackStats {
  running: boolean;
  manifest: string | null;
  decodedBytes: number;
  fetchedBytes: number;
  chunksDecoded: number;
  resyncs: number;
  live: boolean;
  lastDrift: number;
  /** median over the last quarter second (what corrections act on) */
  medianDrift: number;
  scheduledChunks: number;
  outputLatency: number;
  baseLatency: number;
  limiter: string;
  mode: VoiceMode;
}

export class SoundtrackPlayer {
  ctx: AudioContext | null = null;
  private limiter!: AudioNode;
  /** output of the limiter (the tap listens here) */
  private trim!: GainNode;
  private master!: GainNode;
  private sum!: GainNode;
  private voiceCurve!: GainNode;
  private voiceBed!: GainNode;
  private routed = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private current: HTMLMediaElement | null = null;
  private gen: Gen | null = null;
  private man: StemManifest | null = null;
  private manUrl: string | null = null;
  private next: { man: StemManifest; url: string } | null = null;
  private decoded = new ByteLru<AudioBuffer>(64 * 1024 * 1024);
  private fetched = new ByteLru<ArrayBuffer>(32 * 1024 * 1024);
  private inflight = new Map<string, Promise<AudioBuffer | null>>();
  private bank = new Map<string, AudioBuffer>();
  private bankInflight = new Map<string, Promise<AudioBuffer | null>>();
  private bankIndex: Record<string, { file: string; moment: number; frames: number }> | null = null;
  private raf = 0;
  private drifts: number[] = [];
  private medianDrift = 0;
  private resyncs = 0;
  private lastDrift = 0;
  private lastScrub = 0;
  private waitFrom: { t: number; at: number } | null = null;
  private volume = 1;
  private muted = false;
  /** gains of the beds relative to the stem (bedGains) */
  private beds = { voice: 1, bed: 1, fx: 1 };
  /** the plan's sound effects now, and whether they differ from the stem's (-> instant layer) */
  private events: SoundEvent[] = [];
  private liveFx = false;
  private mode: VoiceMode = 'cut';
  /** fetch a stem / bank file (tokenised url) */
  fetcher: (url: string) => Promise<ArrayBuffer> = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.arrayBuffer();
  };
  /** url of a bank file / chunk file */
  urlOf: (u: string) => string = (u) => u;
  /** the bank's index, with the given sounds made if missing */
  bankLoader: ((sounds: [string, Record<string, unknown>][]) => Promise<Record<string, { file: string; moment: number; frames: number }>>) | null = null;

  constructor(private clock: Clock) {}

  /** Make the context once (a user gesture lets it run: play, a key, a click). */
  ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return this.ctx;
    }
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as typeof AudioContext | undefined;
    if (!AC) return null;
    const ctx = new AC({ latencyHint: 'interactive', sampleRate: 48000 });
    this.ctx = ctx;
    this.sum = ctx.createGain();
    // the live mix's ceiling (limiter.ts): a fast compressor at once, the look-ahead brick wall as soon as it loads
    this.trim = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -1.7;
    comp.knee.value = 0;
    comp.ratio.value = 20;
    comp.attack.value = 0.001;
    comp.release.value = 0.08;
    this.limiter = comp;
    void createLimiter(ctx).then((node) => {
      if (this.ctx !== ctx || node instanceof DynamicsCompressorNode) return;
      this.sum.disconnect();
      this.limiter.disconnect();
      this.sum.connect(node).connect(this.trim);
      this.limiter = node;
      // a worklet that fails outputs silence: the compressor takes over again
      (node as AudioWorkletNode).onprocessorerror = () => {
        if (this.ctx !== ctx || this.limiter !== node) return;
        this.sum.disconnect();
        node.disconnect();
        this.sum.connect(comp).connect(this.trim);
        this.limiter = comp;
      };
    });
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.voiceCurve = ctx.createGain();
    this.voiceBed = ctx.createGain();
    this.voiceCurve.connect(this.voiceBed).connect(this.sum);
    this.sum.connect(this.limiter).connect(this.trim).connect(this.master).connect(ctx.destination);
    ctx.onstatechange = () => this.routeVideo();
    void ctx.resume().catch(() => undefined);
    return ctx;
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** The <video> sound goes through the graph only once the context runs (else it would go silent). */
  routeVideo() {
    const v = this.clock.video;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !v || v === this.current) return;
    let src = this.routed.get(v);
    try {
      if (!src) {
        src = ctx.createMediaElementSource(v);
        this.routed.set(v, src);
      }
    } catch {
      return; // another context owns it, or the browser refuses: the element keeps its own output
    }
    if (this.current) this.routed.get(this.current)?.disconnect();
    src.connect(this.voiceCurve);
    this.current = v;
    v.volume = 1;
    v.muted = false;
    this.applyVoice();
  }

  /** true when the element's sound is ours (the player must not set its volume) */
  owns(v: HTMLMediaElement | null): boolean {
    return !!v && v === this.current;
  }

  setVolume(volume: number, muted: boolean) {
    this.volume = volume;
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : volume, this.ctx.currentTime, 0.01);
  }

  setMode(mode: VoiceMode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.resync();
  }

  setBeds(b: { voice: number; bed: number; fx: number }) {
    if (b.voice === this.beds.voice && b.bed === this.beds.bed && b.fx === this.beds.fx) return;
    this.beds = b;
    this.applyGains();
  }

  /** The plan's sound effects now; `stale`: they are not the stem's (the instant layer plays them). */
  setEvents(events: SoundEvent[], stale: boolean) {
    const changed = events !== this.events || stale !== this.liveFx;
    this.events = events;
    this.liveFx = stale;
    if (!changed) return;
    if (stale) void this.loadBank(events);
    // live effects already started keep playing; new times are picked up by the next schedule pass
    const g = this.gen;
    if (g) {
      for (const s of [...g.sources]) if ((s as { _live?: boolean })._live) this.stopSource(s, g);
      g.liveStarted.clear();
      this.schedule(true);
    }
    this.applyGains();
  }

  get manifest(): StemManifest | null {
    return this.man;
  }

  /** A new stem: the playhead's chunk is decoded first, then it replaces the old one with a short crossfade. */
  async setManifest(man: StemManifest | null, url: string | null) {
    if (!man || !url) {
      this.man = null;
      this.manUrl = null;
      this.resync();
      return;
    }
    if (url === this.manUrl) return;
    this.next = { man, url };
    const i = chunkAt(man.chunks, man.sr, this.clock.time);
    if (this.ctx && i >= 0) await this.chunk(man, url, i);
    if (this.next?.url !== url) return; // an even newer one came meanwhile
    this.next = null;
    this.man = man;
    this.manUrl = url;
    this.resync();
  }

  // ---------- decoding ----------
  private chunkUrl(manUrl: string, file: string) {
    return manUrl.replace(/manifest\.json(\?.*)?$/, file) + (manUrl.includes('?') ? manUrl.slice(manUrl.indexOf('?')) : '');
  }

  private chunk(man: StemManifest, manUrl: string, i: number): Promise<AudioBuffer | null> {
    const c = man.chunks[i];
    const ctx = this.ctx;
    if (!c || !ctx) return Promise.resolve(null);
    const url = this.chunkUrl(manUrl, c.file);
    const hit = this.decoded.get(url);
    if (hit) return Promise.resolve(hit);
    const run = this.inflight.get(url);
    if (run) return run;
    const p = (async () => {
      try {
        let bytes = this.fetched.get(url);
        if (!bytes) {
          bytes = await this.fetcher(url);
          this.fetched.set(url, bytes, bytes.byteLength);
        }
        const buf = await ctx.decodeAudioData(bytes.slice(0));
        this.decoded.set(url, buf, buf.length * buf.numberOfChannels * 4, (k) => this.keepDecoded(k));
        return buf;
      } catch {
        return null;
      } finally {
        this.inflight.delete(url);
      }
    })();
    this.inflight.set(url, p);
    return p;
  }

  /** decoded chunks next to the playhead stay */
  private keepDecoded(url: string): boolean {
    const m = this.man;
    if (!m || !this.manUrl) return false;
    const i = chunkAt(m.chunks, m.sr, this.clock.time);
    return [i, i + 1].some((k) => k >= 0 && k < m.chunks.length && this.chunkUrl(this.manUrl!, m.chunks[k]!.file) === url);
  }

  private async loadBank(events: SoundEvent[]) {
    if (!this.bankLoader || !this.ctx) return;
    const want = new Map<string, [string, Record<string, unknown>]>();
    for (const e of events) {
      if (e[1] === 'bank') continue; // sound-bank events are mixed into the stem only (no instant-layer sample)
      const k = soundKey(e[1], e[2]);
      if (!this.bank.has(k)) want.set(k, [e[1], Object.fromEntries(Object.entries(e[2]).filter(([p]) => p !== 'seed' && p !== 'vary'))]);
    }
    if (!want.size) return;
    try {
      if (!this.bankIndex || [...want.keys()].some((k) => !this.bankIndex![k])) this.bankIndex = { ...(this.bankIndex ?? {}), ...(await this.bankLoader([...want.values()])) };
    } catch {
      return;
    }
    await Promise.all([...want.keys()].map((k) => this.sample(k)));
    this.schedule(true);
  }

  private sample(key: string): Promise<AudioBuffer | null> {
    const have = this.bank.get(key);
    if (have) return Promise.resolve(have);
    const entry = this.bankIndex?.[key] ?? this.bankIndex?.[key.split('|')[0]!];
    const ctx = this.ctx;
    if (!entry || !ctx) return Promise.resolve(null);
    const run = this.bankInflight.get(key);
    if (run) return run;
    const p = (async () => {
      try {
        const buf = await ctx.decodeAudioData(await this.fetcher(this.urlOf(entry.file)));
        this.bank.set(key, buf);
        return buf;
      } catch {
        return null;
      } finally {
        this.bankInflight.delete(key);
      }
    })();
    this.bankInflight.set(key, p);
    return p;
  }

  // ---------- scheduling ----------
  private newGen(anchor: Anchor): Gen | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, ctx.currentTime);
    out.gain.linearRampToValueAtTime(1, ctx.currentTime + FADE);
    const bed = ctx.createGain();
    const fx = ctx.createGain();
    const live = ctx.createGain();
    bed.connect(out);
    fx.connect(out);
    live.connect(out);
    out.connect(this.sum);
    const g: Gen = { out, bed, fx, live, sources: new Set(), started: new Set(), liveStarted: new Set(), anchor, until: anchor.t, curveUntil: anchor.t };
    return g;
  }

  private dropGen(g: Gen | null) {
    const ctx = this.ctx;
    if (!g || !ctx) return;
    const now = ctx.currentTime;
    g.out.gain.cancelScheduledValues(now);
    g.out.gain.setValueAtTime(g.out.gain.value, now);
    g.out.gain.linearRampToValueAtTime(0, now + FADE);
    for (const s of g.sources) {
      try {
        s.stop(now + FADE + 0.005);
      } catch {
        /* not started */
      }
    }
    window.setTimeout(() => g.out.disconnect(), (FADE + 0.05) * 1000);
  }

  private stopSource(s: AudioScheduledSourceNode, g: Gen) {
    try {
      s.stop();
    } catch {
      /* already */
    }
    g.sources.delete(s);
  }

  private applyGains() {
    const ctx = this.ctx;
    const g = this.gen;
    if (!ctx) return;
    const now = ctx.currentTime;
    const preview = this.mode === 'preview';
    const set = (p: AudioParam, v: number) => p.setTargetAtTime(v, now, 0.008);
    set(this.voiceBed.gain, preview ? 1 : this.beds.voice);
    if (g) {
      set(g.bed.gain, preview ? 0 : this.beds.bed);
      set(g.fx.gain, preview || this.liveFx ? 0 : this.beds.fx);
      set(g.live.gain, preview || !this.liveFx ? 0 : 1);
    }
  }

  /** the voice: the export's gain curve on the cut's sound (cut mode), its average gain (source / no curve), unity (draft) */
  private applyVoice() {
    const ctx = this.ctx;
    if (!ctx) return;
    const p = this.voiceCurve.gain;
    const now = ctx.currentTime;
    p.cancelScheduledValues(now);
    const m = this.man;
    let v = 1;
    if (this.mode === 'preview' || !m) v = 1;
    else if (m.voice_muted) v = 1;
    else if (this.mode === 'mapped' || !m.voice_curve.length) v = 10 ** ((m.voice_gain_db ?? 0) / 20);
    else v = 10 ** (curveAt(m.voice_curve, m.curve_rate, this.clock.time) / 20);
    p.setValueAtTime(v, now);
    this.applyGains();
  }

  /** Start (again) from the playhead: everything re-placed on a fresh generation, crossfaded. */
  resync(correct = 0) {
    const ctx = this.ctx;
    const old = this.gen;
    this.gen = null;
    this.dropGen(old);
    this.applyVoice();
    if (!ctx || ctx.state !== 'running' || !this.clock.playing || this.clock.st.rate <= 0) return;
    const rate = this.clock.st.rate;
    // a little ahead so every source can start exactly on time
    const lead = 0.03;
    // a drift correction keeps the old placement and only takes the measured (median) drift out: a single clock
    // sample jitters by a frame, re-anchoring on it would move the sound off the voice
    const t = correct && old && old.anchor.rate === rate ? editTimeOf(ctx.currentTime + lead, old.anchor) - correct : this.clock.preciseTime + lead * rate;
    const anchor: Anchor = { ctx: ctx.currentTime + lead, t, rate };
    this.gen = this.newGen(anchor);
    this.drifts = [];
    this.applyGains();
    this.schedule(true);
  }

  /** Fill the schedule up to HORIZON ahead: stem chunks, voice ramps, instant effects. */
  private schedule(force = false) {
    const ctx = this.ctx;
    const g = this.gen;
    if (!ctx || !g) return;
    const a = g.anchor;
    const now = ctx.currentTime;
    const tNow = Math.max(a.t, a.t + (now - a.ctx) * a.rate);
    const until = tNow + HORIZON * a.rate;
    if (!force && until - g.until < 0.25 * a.rate) return;
    const m = this.man;
    const url = this.manUrl;
    if (m && url && this.mode !== 'preview') {
      for (const s of chunkStarts(m.chunks, m.sr, a, tNow, until)) {
        if (g.started.has(s.index)) continue;
        const buf = this.decoded.get(this.chunkUrl(url, m.chunks[s.index]!.file));
        if (!buf) {
          void this.chunk(m, url, s.index).then(() => this.gen === g && this.schedule(true));
          continue;
        }
        g.started.add(s.index);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = a.rate;
        const split = ctx.createChannelSplitter(4);
        const bedM = ctx.createChannelMerger(2);
        const fxM = ctx.createChannelMerger(2);
        src.connect(split);
        split.connect(bedM, 0, 0);
        split.connect(bedM, 1, 1);
        split.connect(fxM, 2, 0);
        split.connect(fxM, 3, 1);
        bedM.connect(g.bed);
        fxM.connect(g.fx);
        const late = Math.max(0, now - s.when);
        src.start(Math.max(now, s.when), s.offset + late * a.rate);
        g.sources.add(src);
        src.onended = () => {
          g.sources.delete(src);
          split.disconnect();
        };
      }
      // the next chunk, fetched and decoded before it is needed
      const ni = chunkAt(m.chunks, m.sr, until + 1);
      if (ni >= 0) void this.chunk(m, url, ni);
      // voice ramps
      if (this.mode === 'cut' && !m.voice_muted && m.voice_curve.length && until > g.curveUntil) {
        const from = Math.max(g.curveUntil, tNow);
        for (const [when, v] of curvePoints(m.voice_curve, m.curve_rate, a, from, until)) if (when > now) this.voiceCurve.gain.linearRampToValueAtTime(v, when);
        g.curveUntil = until;
      }
    }
    // the instant layer: the plan's effects from the bank
    if (this.liveFx && this.events.length) {
      const busDb = (t: number) => (m ? curveAt(m.bus_curve, m.curve_rate, t) : 0);
      const lengthOf = (e: SoundEvent) => (this.bank.get(soundKey(e[1], e[2]))?.duration ?? 2) / 1;
      for (const s of effectStarts(this.events, lengthOf, a, tNow, until)) {
        if (g.liveStarted.has(s.event)) continue;
        const buf = this.bank.get(soundKey(s.event[1], s.event[2]));
        if (!buf) continue;
        g.liveStarted.add(s.event);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = a.rate;
        const gain = ctx.createGain();
        gain.gain.value = 10 ** ((s.event[3] + busDb(s.event[0]) + (m?.sfx_bus_db ?? 0)) / 20) * this.beds.fx;
        src.connect(gain).connect(g.live);
        (src as unknown as { _live: boolean })._live = true;
        const late = Math.max(0, now - s.when);
        src.start(Math.max(now, s.when), s.offset + late * a.rate);
        g.sources.add(src);
        src.onended = () => {
          g.sources.delete(src);
          gain.disconnect();
        };
      }
    }
    g.until = until;
  }

  /** One frame of the playback loop: keep the sound on the picture, top up the schedule. */
  tick() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.clock.video !== this.current) this.routeVideo();
    const playing = this.clock.playing && this.clock.st.rate > 0;
    if (!playing) {
      this.waitFrom = null;
      if (this.gen) this.resync();
      return;
    }
    if (ctx.state !== 'running') return;
    const g = this.gen;
    if (!g) {
      // just started: wait for the picture to move (the video takes a moment to start) so both start together
      const now = performance.now();
      if (!this.waitFrom) this.waitFrom = { t: this.clock.preciseTime, at: now };
      if (this.clock.preciseTime > this.waitFrom.t + 1e-4 || now - this.waitFrom.at > 400 || !this.clock.video) {
        this.waitFrom = null;
        this.resync();
      }
      return;
    }
    if (g.anchor.rate !== this.clock.st.rate) return this.resync();
    const d = driftOf(g.anchor, ctx.currentTime, this.clock.preciseTime);
    this.lastDrift = d;
    // a jump (seek, loop, a piece boundary): stop, and start again once the picture moves from its new place
    if (Math.abs(d) > 0.25) {
      this.resyncs++;
      this.dropGen(this.gen);
      this.gen = null;
      this.waitFrom = null;
      this.applyVoice();
      return;
    }
    // a slow slide away from the picture: judged on the median of the last ~quarter second (one rAF sample of the
    // clocks jitters by a frame, more at high rates), corrected by exactly that median
    this.drifts.push(d);
    if (this.drifts.length > 15) this.drifts.shift();
    if (this.drifts.length === 15) {
      const m = [...this.drifts].sort((x, y) => x - y)[7]!;
      this.medianDrift = m;
      if (Math.abs(m) > MAX_DRIFT) {
        this.resyncs++;
        return this.resync(m);
      }
    }
    this.schedule();
  }

  /** A short bit of the stem at the playhead while scrubbing / stepping (paused). */
  scrub(t: number) {
    const ctx = this.ctx;
    const m = this.man;
    const url = this.manUrl;
    if (!ctx || ctx.state !== 'running' || !m || !url || this.clock.playing || this.mode === 'preview') return;
    const nowMs = performance.now();
    if (nowMs - this.lastScrub < 50) return;
    this.lastScrub = nowMs;
    const i = chunkAt(m.chunks, m.sr, t);
    if (i < 0) return;
    const buf = this.decoded.get(this.chunkUrl(url, m.chunks[i]!.file));
    if (!buf) {
      void this.chunk(m, url, i);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const env = ctx.createGain();
    const now = ctx.currentTime;
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(1, now + 0.005);
    env.gain.setValueAtTime(1, now + SCRUB_LEN - 0.01);
    env.gain.linearRampToValueAtTime(0, now + SCRUB_LEN);
    const split = ctx.createChannelSplitter(4);
    const mix = ctx.createChannelMerger(2);
    src.connect(split);
    split.connect(mix, 0, 0);
    split.connect(mix, 1, 1);
    if (!this.liveFx) {
      split.connect(mix, 2, 0);
      split.connect(mix, 3, 1);
    }
    mix.connect(env).connect(this.sum);
    src.start(now, Math.max(0, t - m.chunks[i]!.start), SCRUB_LEN);
    src.onended = () => env.disconnect();
  }

  stats(): SoundtrackStats {
    return {
      running: this.running,
      manifest: this.manUrl,
      decodedBytes: this.decoded.bytes,
      fetchedBytes: this.fetched.bytes,
      chunksDecoded: this.decoded.size,
      resyncs: this.resyncs,
      live: this.liveFx,
      lastDrift: this.lastDrift,
      medianDrift: this.medianDrift,
      scheduledChunks: this.gen?.started.size ?? 0,
      outputLatency: this.ctx?.outputLatency ?? 0,
      baseLatency: this.ctx?.baseLatency ?? 0,
      limiter: this.limiter ? this.limiter.constructor.name : '',
      mode: this.mode,
    };
  }

  /** context time at which edit time t sounds (tests / the parity tool) */
  ctxTimeOf(t: number): number | null {
    return this.gen ? ctxTimeOf(t, this.gen.anchor) : null;
  }

  /** a tap on the output (after the limiter, before the volume), for the parity check: interleaved stereo PCM */
  tapOutput(seconds: number, where: 'out' | 'in' = 'out'): Promise<{ pcm: Float32Array; sr: number; t0: number }> | null {
    const ctx = this.ctx;
    const point = where === 'in' ? this.sum : this.trim;
    if (!ctx || !ctx.audioWorklet) return null;
    const code = `class Tap extends AudioWorkletProcessor{constructor(){super();this.n=0}process(i){const c=i[0];if(c&&c.length){const l=c[0],r=c[1]||c[0];const b=new Float32Array(l.length*2);for(let k=0;k<l.length;k++){b[2*k]=l[k];b[2*k+1]=r[k]}this.port.postMessage(b,[b.buffer])}return true}}registerProcessor('rs-tap',Tap)`;
    const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
    return ctx.audioWorklet.addModule(url).then(
      () =>
        new Promise((resolve) => {
          const node = new AudioWorkletNode(ctx, 'rs-tap', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
          const total = Math.round(seconds * ctx.sampleRate) * 2;
          const pcm = new Float32Array(total);
          let at = 0;
          let t0 = -1;
          node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
            if (t0 < 0) t0 = this.clock.preciseTime;
            const b = ev.data;
            pcm.set(b.subarray(0, Math.min(b.length, total - at)), at);
            at += b.length;
            if (at >= total) {
              point.disconnect(node);
              node.port.onmessage = null;
              resolve({ pcm, sr: ctx.sampleRate, t0 });
            }
          };
          point.connect(node);
        }),
    );
  }

  close() {
    cancelAnimationFrame(this.raf);
    this.dropGen(this.gen);
    this.gen = null;
    this.decoded.clear();
    this.fetched.clear();
    this.bank.clear();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.current = null;
  }
}
