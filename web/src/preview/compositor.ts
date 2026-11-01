// The live preview compositor (see api.ts). One instance per player canvas.
import type { Clip } from '../api/types';
import type { Preview, PreviewBackend, PreviewCoverage, PreviewDrawn, PreviewEvents, PreviewInputs, PreviewMediaMap, PreviewStats } from './api';
import { clipOpacity, frameOf, fxAt, keyedValues, renderList, effectName, LANE_ORDER, rowKind } from './anim';

/** render.KEEP_STATE: per-clip state that does not depend on animated params */
const KEEP_STATE = new Set(['clips', 'clip', 'src', 'zone', 'dy', 'bg', 'anchor', 'frames', 'kb', 'burn', 'org', 'face', 'spot']);
import { onFontsChanged, fontEpoch, fontsPending, NotReady, prefetchFonts, setFontBase, setFontContext, takeFallbackUse } from './fonts';
import type { Target } from './gl';
import { GL, I3, apply, inv, mul } from './gl';
import type { Meta } from './media';
import { MatteStore, VideoPool, cachedMeta, faceAt, loadMeta, shotAt } from './media';
import { LiteClips, mediaFileUrl } from './liteClips';
import type { Img } from './raster';
import type { DrawnBox, Services, State, Tex } from './frame';
import { EFFECTS, Frame } from './frame';
import { framingMatrix, framingOf, layerMatrix } from '../model/stageXf';
import { sourceAt } from '../model/mediaClip';
import type { Framing } from '../model/stageXf';
import './fx';

type Listener<K extends keyof PreviewEvents> = (e: PreviewEvents[K]) => void;

interface TexEntry extends Tex {
  version: number;
  bytes: number;
  used: number;
  ephemeral: boolean;
}

const TEX_BUDGET = 192 * 1024 * 1024;

/** edit time t is in a gap of the cut (empty time before a piece: cut.timeline.json gap_before) */
function timelineGap(tl: { segments?: { out_start: number; out_end: number }[] } | null | undefined, t: number): boolean {
  for (const s of tl?.segments ?? []) {
    if (t < s.out_start - 1e-6) return true;
    if (t < s.out_end - 1e-6) return false;
  }
  return false;
}

/** plan.framing: the graded native frame moved / scaled (render.reframe), black outside the moved picture */
const FRAMING = `
uniform sampler2D u_src;
uniform mat3 u_inv;
void main() {
  vec2 q = (u_inv * vec3(v_px, 1.0)).xy;
  if (q.x < 0.0 || q.y < 0.0 || q.x > u_eng.x || q.y > u_eng.y) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  o = vec4(texture(u_src, q / u_eng).rgb, 1.0);
}`;
const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

/** clips are immutable in the editor (an edit makes a new object): their signature is computed once */
const sigCache = new WeakMap<Clip, string>();
function stableSig(c: Clip): string {
  const hit = sigCache.get(c);
  if (hit !== undefined) return hit;
  const s = computeSig(c);
  sigCache.set(c, s);
  return s;
}
function computeSig(c: Clip): string {
  const o: Record<string, unknown> = {};
  // the layer transform (layer_x / layer_y / layer_scale) is applied while compositing: the cached drawings stay valid
  for (const k of Object.keys(c).sort()) if (!k.startsWith('_') && !k.startsWith('layer_') && k !== 'start' && k !== 'end' && k !== 'id' && k !== 'enabled' && k !== 'track') o[k] = c[k];
  return JSON.stringify(o);
}

export function webgl2Supported(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

class Compositor implements Preview {
  backend: PreviewBackend = 'none';
  private gl: GL | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private inputs: PreviewInputs = {
    projectId: null, plan: { version: 2, effects: [] }, catalog: new Map(), words: [], fps: 30, duration: 0, cutUrl: null,
    baseVideo: null, playing: false, rate: 1,
  };
  private meta: Meta | null = null;
  private metaKey = '';
  private metaAbort: AbortController | null = null;
  private matte: MatteStore | null = null;
  private matteTex = new Map<number, WebGLTexture>();
  private lutTex: WebGLTexture | null = null;
  private videoTex: WebGLTexture | null = null;
  private videoKey = '';
  private baseCache: { key: string; native: Target; pic: Target; fkey: string } | null = null;

  /** let the kept base frame go (another frame, playback, dispose) */
  private dropBase() {
    const b = this.baseCache;
    if (!b) return;
    this.baseCache = null;
    this.gl?.release(b.native);
    if (b.pic !== b.native) this.gl?.release(b.pic);
  }
  private native: Target | null = null;
  private ownVideo: HTMLVideoElement | null = null;
  private pool: VideoPool;
  private grabPool: VideoPool;
  private mediaPool: VideoPool;
  private texes = new Map<number, TexEntry>();
  private texBytes = 0;
  private states = new Map<string, { sig: string; keyed: string; st: State }>();
  private cutFrames = new Map<string, Target>();
  private grabQueue: { key: string; url: string; t: number; shot: number | null; engine: boolean }[] = [];
  /** decoded images (photos, card stills); `tag`: the file's validator when it was fetched (checked on resume) */
  private images = new Map<string, (Tex & { bmp: ImageBitmap; url?: string; tag?: string | null }) | 'loading' | 'error'>();
  private listeners = new Map<string, Set<(e: unknown) => void>>();
  private cssW = 0;
  private dpr = 1;
  private quality = 1;
  private autoQ = 1;
  private lastT = 0;
  private pendingWhat: string[] = [];
  private redrawRaf = 0;
  private lastCov = '';
  private frameCount = 0;
  private fpsWin: number[] = [];
  private stale = 0;
  private drawMs: number[] = [];
  private disposed = false;
  private fontsQueued = false;
  private offFonts: () => void;
  private wordsCache = new Map<string, { w: string; s: number; e: number }[] | 'loading'>();
  /** the light streaming copies of the videos the plan plays (the server makes them once per file) */
  private lite = new LiteClips(BASE, () => this.requestRedraw(), undefined, undefined, undefined, () => this.networkBusy());
  size: { W: number; H: number } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    setFontBase(BASE);
    try {
      this.gl = new GL(canvas);
      this.backend = 'webgl2';
    } catch {
      this.ctx2d = canvas.getContext('2d');
      this.backend = this.ctx2d ? 'canvas2d' : 'none';
    }
    // B-roll, live cards, split screens: the clips on screen and the ones about to start (warmed up ahead)
    this.pool = new VideoPool(8, () => this.requestRedraw(), (t) => this.gl?.deleteTex(t));
    this.grabPool = new VideoPool(3, () => this.pumpGrabs(), (t) => this.gl?.deleteTex(t));
    // media clips: one decoder per clip on screen (and the next one about to start), the rest let go
    this.mediaPool = new VideoPool(4, () => this.requestRedraw(), (t) => this.gl?.deleteTex(t));
    // fonts load on demand (text that needs one, a stand-in meanwhile) and the rest in the background once the first
    // frame is up: fetching all of them up front queued the preview's meta behind them
    this.offFonts = onFontsChanged(() => {
      for (const s of this.states.values()) this.disposeState(s.st);
      this.states.clear();
      for (const s of this.stash.values()) this.disposeState(s.st);
      this.stash.clear();
      this.emit('ready', { meta: !!this.meta, fonts: true, matte: !!this.matte });
      this.requestRedraw();
    });
  }

  on<K extends keyof PreviewEvents>(k: K, fn: Listener<K>): () => void {
    let s = this.listeners.get(k);
    if (!s) this.listeners.set(k, (s = new Set()));
    s.add(fn as (e: unknown) => void);
    return () => void s!.delete(fn as (e: unknown) => void);
  }

  private emit<K extends keyof PreviewEvents>(k: K, e: PreviewEvents[K]) {
    this.listeners.get(k)?.forEach((f) => f(e));
  }

  setInputs(p: Partial<PreviewInputs>) {
    const prev = this.inputs;
    this.inputs = { ...prev, ...p };
    // fonts: the project's own (user:<name>) and its language (render.text_context: plan.lang, else the transcript's)
    setFontContext(this.inputs.projectId, String(this.inputs.plan.lang ?? '') || this.inputs.lang || null);
    const look = String(this.inputs.plan.grade ?? 'none');
    const key = `${this.inputs.projectId}|${look}|${this.inputs.cutUrl}`;
    if (key !== this.metaKey) {
      this.metaKey = key;
      void this.reloadMeta(look);
    }
    if ((p.cutUrl !== undefined && p.cutUrl !== prev.cutUrl) || (p.baseMap !== undefined && p.baseMap !== prev.baseMap)) {
      for (const t of this.cutFrames.values()) this.gl?.release(t);
      this.cutFrames.clear();
    }
    if (p.baseMap !== undefined && p.baseMap !== prev.baseMap) this.requestRedraw();
    if (p.plan && p.plan !== prev.plan) {
      if (p.plan.effects.length < prev.plan.effects.length) this.pruneStates();
      this.requestRedraw();
    }
    if ((p.plan && p.plan !== prev.plan) || (p.projectId !== undefined && p.projectId !== prev.projectId)) this.lite.update(this.inputs.projectId, this.inputs.plan);
    if (p.words && p.words !== prev.words) this.requestRedraw();
    if (p.stageDraft !== undefined && p.stageDraft !== prev.stageDraft) this.requestRedraw();
  }

  /** the framing this frame is drawn with: a stage gesture's, else the plan's */
  private framing(): Framing | null {
    const d = this.inputs.stageDraft;
    if (d && d.framing !== undefined) return d.framing && (Math.abs(d.framing.zoom - 1) > 1e-4 || d.framing.x || d.framing.y) ? d.framing : null;
    return framingOf(this.inputs.plan);
  }

  /**
   * refetch the meta (e.g. after the cut or the tracking changed). Re-entering a project: the meta this tab parsed last
   * time draws at once, and it is replaced only if the server's answer differs.
   */
  private async reloadMeta(look: string) {
    this.metaAbort?.abort();
    const id = this.inputs.projectId;
    if (!id || !this.inputs.cutUrl) {
      this.meta = null;
      return;
    }
    const ac = new AbortController();
    this.metaAbort = ac;
    const kept = cachedMeta(BASE, id, look);
    if (kept && kept !== this.meta) this.applyMeta(kept, id);
    try {
      const m = await loadMeta(BASE, id, look, ac.signal);
      if (ac.signal.aborted || this.disposed) return;
      if (m !== this.meta) this.applyMeta(m, id);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') this.emit('error', { message: (e as Error).message });
    }
  }

  private applyMeta(m: Meta, id: string) {
    this.meta = m;
    this.size = { W: m.W, H: m.H };
    if (this.gl) {
      this.gl.W = m.W;
      this.gl.H = m.H;
      this.gl.deleteTex(this.lutTex);
      this.lutTex = null;
      if (m.grade) {
        this.lutTex = this.gl.texFromPixels(256, m.grade.shots * 3, m.grade.luts, 'r8');
        const g = this.gl.gl;
        g.bindTexture(g.TEXTURE_2D, this.lutTex);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
      }
    }
    this.matte?.dispose();
    for (const t of this.matteTex.values()) this.gl?.deleteTex(t);
    this.matteTex.clear();
    this.matte = new MatteStore(BASE, id, m, () => this.requestRedraw());
    // upload each atlas as it arrives (prefetched around the playhead), not in the middle of a seek
    this.matte.onChunk = (c) => {
      const gl = this.gl;
      if (!gl || gl.lost || this.matteTex.has(c.a)) return;
      this.matteTex.set(c.a, gl.texFromPixels(c.bw, c.bh, c.data, 'r8'));
      this.dropMattes();
    };
    this.matte.prefetch(Math.round(this.lastT * m.fps));
    for (const s of this.states.values()) this.disposeState(s.st);
    this.states.clear();
    for (const s of this.stash.values()) this.disposeState(s.st);
    this.stash.clear();
    for (const t of this.cutFrames.values()) this.gl?.release(t);
    this.cutFrames.clear();
    this.applySize();
    this.emit('ready', { meta: true, fonts: fontEpoch() > 0, matte: m.matte.chunks.length > 0 });
    this.requestRedraw();
  }

  // ---------- coverage ----------
  /** drawn live and faithful (approximate effects are drawn too, but reported as fallback) */
  canDraw(c: Clip): boolean {
    if (!this.drawable(c)) return false;
    const impl = EFFECTS.get(effectName(c.fx).name)!;
    const ap = impl.approx;
    return !(typeof ap === 'function' ? ap(this.paramsOf(c)) : ap);
  }

  private paramsOf(c: Clip): Record<string, unknown> {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(c)) if (!k.startsWith('_')) o[k] = v;
    return o;
  }

  /** the compositor can draw this clip at all (ported effect, supported options) */
  private drawable(c: Clip): boolean {
    if (this.backend !== 'webgl2') return false;
    const impl = EFFECTS.get(effectName(c.fx).name);
    if (!impl) return false;
    if (!impl.supports) return true;
    try {
      return impl.supports(this.paramsOf(c));
    } catch {
      return false;
    }
  }

  // ---------- sizing ----------
  resize(cssW: number, cssH: number, dpr: number) {
    this.cssW = cssW;
    void cssH;
    this.dpr = dpr;
    this.applySize();
    this.requestRedraw();
  }

  setQuality(q: number) {
    this.quality = Math.max(0.25, Math.min(1, q));
    this.requestRedraw();
  }

  private renderSize(): [number, number] {
    const W = this.meta?.W ?? 1080;
    const H = this.meta?.H ?? 1920;
    let w = Math.max(16, Math.round(this.cssW * this.dpr));
    w = Math.min(w, W);
    const h = Math.round((w * H) / W);
    return [w, h];
  }

  private applySize() {
    const [w, h] = this.renderSize();
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  // ---------- textures ----------
  private texOf = (im: Img, ephemeral = false): Tex => {
    const gl = this.gl!;
    let e = this.texes.get(im.id);
    if (!e || e.version !== im.version) {
      const mips = !ephemeral && im.w * im.h > 64 * 64;
      const tex = gl.upload(e?.tex ?? null, im.c, { premultiply: true, mips });
      if (!e) {
        e = { tex, w: im.w, h: im.h, version: im.version, bytes: im.w * im.h * (mips ? 5.4 : 4), used: this.frameCount, ephemeral };
        this.texes.set(im.id, e);
        this.texBytes += e.bytes;
      } else e.version = im.version;
    }
    e.used = this.frameCount;
    return e;
  };

  private suspended = false;

  suspend(on: boolean) {
    if (on === this.suspended) return;
    this.suspended = on;
    if (!on) return this.resume();
    cancelAnimationFrame(this.redrawRaf);
    this.redrawRaf = 0;
    this.grabQueue = [];
    for (const t of this.cutFrames.values()) this.gl?.release(t);
    this.cutFrames.clear();
    this.dropBase();
    // the oldest drawings go down to a quarter of the budget (the recent ones are what shows again)
    const gl = this.gl;
    if (!gl) return;
    for (const [id, e] of [...this.texes.entries()].sort((a, b) => a[1].used - b[1].used)) {
      if (this.texBytes <= TEX_BUDGET / 4) break;
      gl.deleteTex(e.tex);
      this.texBytes -= e.bytes;
      this.texes.delete(id);
    }
  }

  /**
   * back on screen: what a fresh player would ask the server for is asked again (the meta revalidates - the same
   * object when unchanged -, matte chunks that failed, the light copies, images and caption files), the rest stays
   */
  private resume() {
    this.metaKey = '';
    this.matte?.retry();
    this.lite.refresh();
    this.wordsCache.clear();
    for (const [k, e] of this.images) if (e === 'error') this.images.delete(k);
    void this.recheckImages();
    this.requestRedraw();
  }

  /** images whose file changed while the player was away are decoded again (and what was drawn with them redrawn) */
  private async recheckImages() {
    let changed = false;
    await Promise.all(
      [...this.images.entries()].map(async ([k, e]) => {
        if (typeof e !== 'object' || !e.url || !e.tag) return;
        // revalidated by the browser (a 304 when unchanged): the validator tells whether it is still the same file
        const tag = await fetch(e.url).then((r) => (r.ok ? r.headers.get('etag') : null), () => e.tag);
        if (tag === e.tag || this.disposed || this.images.get(k) !== e) return;
        this.gl?.deleteTex(e.tex);
        e.bmp.close();
        this.images.delete(k);
        changed = true;
      }),
    );
    if (!changed || this.disposed) return;
    for (const s of this.states.values()) this.disposeState(s.st);
    this.states.clear();
    for (const s of this.stash.values()) this.disposeState(s.st);
    this.stash.clear();
    this.requestRedraw();
  }

  get lost(): boolean {
    return !!this.gl?.lost;
  }

  private evictTextures() {
    for (const [id, e] of this.texes) {
      if (e.ephemeral && e.used < this.frameCount) {
        this.gl!.deleteTex(e.tex);
        this.texBytes -= e.bytes;
        this.texes.delete(id);
      }
    }
    if (this.texBytes <= TEX_BUDGET) return;
    const old = [...this.texes.entries()].sort((a, b) => a[1].used - b[1].used);
    for (const [id, e] of old) {
      if (this.texBytes <= TEX_BUDGET * 0.8 || e.used >= this.frameCount) break;
      this.gl!.deleteTex(e.tex);
      this.texBytes -= e.bytes;
      this.texes.delete(id);
    }
  }

  // ---------- media services ----------
  /** URL of a media path of the plan: its light copy when the server has one, else the file itself */
  private mediaUrl = (p: string): string | null => this.lite.url(p) ?? mediaFileUrl(BASE, this.inputs.projectId, p);

  // ---------- edited Video pieces played from the source (inputs.baseMap) ----------
  private vm: { src: Meta; map: PreviewMediaMap; m: Meta } | null = null;

  /** frame of the current cut.mp4 that shows what edit frame j shows (identity without a map) */
  private cutIndex(j: number, m: Meta, map: PreviewMediaMap | null | undefined): number {
    if (!map) return j;
    const k = Math.floor(map.srcToCut(map.toMedia((j + 0.5) / m.fps)) * m.fps + 1e-6);
    return Math.max(0, Math.min(m.n - 1, k));
  }

  /**
   * The meta in EDIT frames: with a map, the cut's face track and shots re-indexed through the edited pieces (so
   * effects keep finding the face at the right moment); the matte and cut frames are reached through cutIndex.
   */
  private metaView(): Meta | null {
    const m = this.meta;
    const map = this.inputs.baseMap;
    if (!m || !map) return m;
    if (this.vm && this.vm.src === m && this.vm.map === map) return this.vm.m;
    const n = Math.max(1, Math.round(map.duration * m.fps));
    const face = new Float32Array(n * 3);
    const hasFace = new Uint8Array(n);
    const shot = new Int32Array(n);
    const cuts: number[] = [];
    for (let j = 0; j < n; j++) {
      const k = this.cutIndex(j, m, map);
      face[j * 3] = m.face[k * 3];
      face[j * 3 + 1] = m.face[k * 3 + 1];
      face[j * 3 + 2] = m.face[k * 3 + 2];
      hasFace[j] = m.hasFace[k];
      shot[j] = m.shot[k];
      if (j > 0 && shot[j] !== shot[j - 1]) cuts.push(j);
    }
    const vm: Meta = { ...m, n, face, hasFace, shot, cuts };
    this.vm = { src: m, map, m: vm };
    return vm;
  }

  /** graded cut frame idx, resized to the render target (side frames, backgrounds, face chips) */
  private cutFrame = (idx: number): Target | null => {
    const m = this.metaView();
    const map = this.inputs.baseMap;
    // with edited pieces the frame comes from the source the player shows, through the same map
    const url = map ? (this.inputs.baseVideo?.currentSrc || null) : this.inputs.cutUrl;
    if (!m || !url) return null;
    idx = Math.max(0, Math.min(m.n - 1, idx));
    const rw = this.curRender[0];
    const fr = this.framing();
    const key = `cut:${idx}:${rw}${fr ? `:${fr.zoom}:${fr.x}:${fr.y}` : ''}`;
    const t = this.cutFrames.get(key);
    if (t) return t;
    const at = map ? map.toMedia((idx + 0.25) / m.fps) : (idx + 0.25) / m.fps;
    if (!this.grabQueue.some((q) => q.key === key)) this.grabQueue.push({ key, url, t: at, shot: shotAt(m, idx), engine: true });
    this.pumpGrabs();
    this.pendingWhat.push(`cut frame ${idx}`);
    return null;
  };

  private pumpGrabs = () => {
    const gl = this.gl;
    const m = this.meta;
    if (!gl || !m || this.disposed) return;
    const q = this.grabQueue[0];
    if (!q) return;
    const slot = this.grabPool.get(`grab:${q.url}`, q.url);
    const ok = this.grabPool.sync(slot, q.t, false, 1, m.fps);
    if (!ok) return;
    this.grabQueue.shift();
    const v = slot.v;
    const tex = gl.upload(slot.tex, v);
    slot.tex = tex;
    const src: Tex = { tex, w: v.videoWidth, h: v.videoHeight };
    const [rw, rh] = q.key.startsWith('cut:') ? this.curRender : [src.w, src.h];
    const graded = q.shot !== null ? this.gradeTex(src, q.shot) : null;
    const out = gl.target(rw, rh);
    gl.bindTarget(out);
    const s = graded ?? null;
    const fr = q.key.startsWith('cut:') ? this.framing() : null;
    if (q.engine) gl.draw(gl.p.base, { u_src: (s ?? { tex }).tex, u_srcSize: [src.w, src.h], u_inv: fr ? inv(framingMatrix(fr, m.W, m.H)) : I3, u_cubic: 1 });
    else gl.draw(gl.p.warp, { u_src: (s ?? { tex }).tex, u_inv: I3, u_border: 1 });
    if (graded) gl.release(graded);
    // keep a bounded number of grabbed frames
    if (this.cutFrames.size > 24) {
      const k0 = this.cutFrames.keys().next().value as string;
      gl.release(this.cutFrames.get(k0)!);
      this.cutFrames.delete(k0);
    }
    this.cutFrames.set(q.key, out);
    this.requestRedraw();
    if (this.grabQueue.length) queueMicrotask(this.pumpGrabs);
  };

  /** base grade of shot `shot` applied to a texture (native size); caller releases */
  private gradeTex = (src: Tex, shot: number): Target => {
    const gl = this.gl!;
    const m = this.meta!;
    const out = gl.target(src.w, src.h);
    gl.bindTarget(out);
    const on = m.grade && this.lutTex ? 1 : 0;
    gl.draw(gl.p.grade, { u_src: src.tex, u_lut: this.lutTex, u_row: Math.min(shot, (m.grade?.shots ?? 1) - 1) * 3, u_sat: m.grade?.sat ?? 1, u_on: on });
    return out;
  };

  /** playing, or a helper video still loading / seeking: background downloads (light copies into the browser) wait */
  private networkBusy(): boolean {
    if (this.inputs.playing) return true;
    for (const pool of [this.pool, this.mediaPool, this.grabPool]) if (pool.loading()) return true;
    return false;
  }

  /** the URL a pool key plays: a light copy that just arrived replaces the file only once the clip is off screen */
  private keepUrl(pool: VideoPool, key: string, url: string): string {
    const cur = pool.peek(key);
    return cur && cur.url !== url && !cur.error && performance.now() - cur.used < 500 ? cur.url : url;
  }

  private videoSvc = (key: string, url: string, t: number, fps = 30, speed = 1): (Tex & { fresh: boolean }) | null => {
    const gl = this.gl!;
    const slot = this.pool.get(key, this.keepUrl(this.pool, key, url));
    const v = slot.v;
    // a frame that landed is shown before the next seek starts (scrubbing: seeks are chained, frames show on the way)
    if (v.readyState >= 2 && !v.seeking && v.currentTime !== slot.texTime && !this.inputs.playing) {
      slot.tex = gl.upload(slot.tex, v);
      slot.texTime = v.currentTime;
    }
    // the element runs at the player's rate times the clip's speed (a 1.6x B-roll plays 1.6 media seconds a second)
    const fresh = this.pool.sync(slot, t, this.inputs.playing, (this.inputs.rate ?? 1) * Math.max(0.05, speed), fps);
    if (v.readyState >= 2 && (fresh || !slot.tex) && !v.seeking) {
      slot.tex = gl.upload(slot.tex, v);
      slot.texTime = v.currentTime;
    } else if (v.readyState >= 2 && this.inputs.playing) {
      slot.tex = gl.upload(slot.tex, v);
    }
    if (!fresh) this.pendingWhat.push(`video ${key}`);
    if (!slot.tex || !v.videoWidth) return null;
    return { tex: slot.tex, w: v.videoWidth, h: v.videoHeight, fresh };
  };

  /** media clips (fx/media.ts): exact file time, mipmapped (they are often shown much smaller than the file), heard */
  private mediaSvc = (key: string, url: string, t: number, volume: number | null, speed = 1): (Tex & { fresh: boolean }) | null => {
    const gl = this.gl!;
    const slot = this.mediaPool.get(key, this.keepUrl(this.mediaPool, key, url));
    const playing = this.inputs.playing;
    if (!playing && slot.v.readyState >= 2 && !slot.v.seeking && slot.v.currentTime !== slot.texTime) {
      slot.tex = gl.upload(slot.tex, slot.v, { mips: true });
      slot.texTime = slot.v.currentTime;
    }
    const fresh = this.mediaPool.syncTime(slot, t, playing, (this.inputs.rate ?? 1) * Math.max(0.05, speed));
    const v = slot.v;
    // sound: only while playing, under the player's own volume control (the base video's)
    const base = this.inputs.baseVideo;
    const master = base ? (base.muted ? 0 : base.volume) : 0;
    const vol = playing && volume !== null ? Math.max(0, Math.min(1, volume * master)) : 0;
    if (vol > 0) {
      if (v.muted) v.muted = false;
      if (Math.abs(v.volume - vol) > 0.005) v.volume = vol;
    } else if (!v.muted) v.muted = true;
    if (v.readyState >= 2 && (fresh || playing || !slot.tex) && (playing || !v.seeking)) {
      slot.tex = gl.upload(slot.tex, v, { mips: true });
      slot.texTime = v.currentTime;
    }
    if (!fresh) this.pendingWhat.push(`media ${key}`);
    if (!slot.tex || !v.videoWidth) return null;
    return { tex: slot.tex, w: v.videoWidth, h: v.videoHeight, fresh };
  };

  private mediaWarmSvc = (key: string, url: string, t: number) => {
    const slot = this.mediaPool.get(key, this.keepUrl(this.mediaPool, key, url));
    if (slot.v.paused) this.mediaPool.syncTime(slot, t, false);
  };

  private videoWarmSvc = (key: string, url: string, t: number, fps = 30) => {
    this.pool.warm(key, this.keepUrl(this.pool, key, url), t, fps);
  };

  private pieceAtSvc = (t: number): { i: number; next: number | null } => {
    const segs = this.inputs.baseMap ? [] : (this.inputs.timeline?.segments ?? []);
    for (let i = 0; i < segs.length; i++) if (t < segs[i].out_end) return { i, next: i + 1 < segs.length ? segs[i].out_end : null };
    return { i: Math.max(0, segs.length - 1), next: null };
  };

  /** source time at edit time t: through the edited pieces being played, else the cut's timeline */
  private sourceAtSvc = (t: number): number => {
    const map = this.inputs.baseMap;
    if (map) return map.toMedia(t);
    return sourceAt(this.inputs.timeline, t);
  };

  private imageSvc = (key: string, url: string, t?: number): Tex | null => {
    const e = this.images.get(key);
    if (e && e !== 'loading' && e !== 'error') return e;
    if (e === 'error') return null;
    this.pendingWhat.push(`image ${key}`);
    if (e === 'loading') return null;
    this.images.set(key, 'loading');
    void (async () => {
      try {
        let bmp: ImageBitmap;
        let tag: string | null = null;
        if (t !== undefined) {
          // a frame of a video (cards from clips): a one-off muted element
          const v = document.createElement('video');
          v.muted = true;
          v.preload = 'auto';
          v.crossOrigin = 'anonymous';
          v.src = url;
          await new Promise<void>((res, rej) => {
            v.onloadedmetadata = () => {
              v.currentTime = Math.max(0, Math.min(t, (v.duration || t) - 0.05));
            };
            v.onseeked = () => res();
            v.onerror = () => rej(new Error('video'));
          });
          bmp = await createImageBitmap(v);
          v.removeAttribute('src');
          v.load();
        } else {
          const r = await fetch(url);
          if (!r.ok) throw new Error(String(r.status));
          tag = r.headers.get('etag');
          bmp = await createImageBitmap(await r.blob());
        }
        const tex = this.gl!.upload(null, bmp, { mips: true });
        this.images.set(key, { tex, w: bmp.width, h: bmp.height, bmp, url, tag });
      } catch {
        this.images.set(key, 'error');
      }
      this.requestRedraw();
    })();
    return null;
  };

  /** words of a captions clip: the editor's edit-time words unless the clip points at another file */
  private wordsFor(path: unknown): { w: string; s: number; e: number }[] {
    const p = typeof path === 'string' ? path : '';
    const own = this.inputs.wordsPath;
    if (!p || !own || p.replace(/\\/g, '/').toLowerCase() === own.replace(/\\/g, '/').toLowerCase() || /words_out\.json$/i.test(p)) return this.inputs.words;
    const c = this.wordsCache.get(p);
    if (Array.isArray(c)) return c;
    if (!c) {
      this.wordsCache.set(p, 'loading');
      const url = this.mediaUrl(p);
      if (url)
        void fetch(url)
          .then((r) => r.json())
          .then((d) => {
            this.wordsCache.set(p, Array.isArray(d) ? d : []);
            this.requestRedraw();
          })
          .catch(() => this.wordsCache.set(p, []));
    }
    this.pendingWhat.push('words');
    return this.inputs.words;
  }

  // ---------- frame ----------
  private curRender: [number, number] = [540, 960];

  private baseVideo(): HTMLVideoElement | null {
    if (this.inputs.baseVideo) return this.inputs.baseVideo;
    if (!this.inputs.cutUrl) return null;
    if (!this.ownVideo || this.ownVideo.dataset.src !== this.inputs.cutUrl) {
      const v = this.ownVideo ?? document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.crossOrigin = 'anonymous';
      v.src = this.inputs.cutUrl;
      v.dataset.src = this.inputs.cutUrl;
      v.addEventListener('seeked', () => this.requestRedraw());
      v.addEventListener('loadeddata', () => this.requestRedraw());
      this.ownVideo = v;
    }
    return this.ownVideo;
  }

  /** is the base video showing frame i? (when we own it, seek it there) */
  private baseAt(v: HTMLVideoElement, i: number, fps: number): boolean {
    if (v.readyState < 2) return false;
    const map = this.inputs.baseMap;
    if (map) return this.inputs.playing || (!v.seeking && Math.abs(v.currentTime - map.toMedia((i + 0.5) / fps)) <= 0.75 / fps);
    const target = (i + 0.25) / fps;
    if (v === this.ownVideo && !this.inputs.playing) {
      if (Math.abs(v.currentTime - target) > 0.4 / fps && !v.seeking) v.currentTime = target;
    }
    if (this.inputs.playing) return true;
    return !v.seeking && Math.floor(v.currentTime * fps + 1e-3) === i;
  }

  /** the matte of frame i at half render size, its edges guided by that frame's picture (default: the base frame) */
  private buildMatte(i: number, guide?: WebGLTexture): WebGLTexture | null {
    const gl = this.gl!;
    const m = this.matte;
    if (!m || !this.native) return null;
    const g = m.get(i);
    if (!g) {
      if (m.has(i)) this.pendingWhat.push('matte');
      return null;
    }
    let atlas = this.matteTex.get(g.chunk.a);
    if (!atlas) {
      atlas = gl.texFromPixels(g.chunk.bw, g.chunk.bh, g.chunk.data, 'r8');
      this.matteTex.set(g.chunk.a, atlas);
    }
    this.dropMattes();
    const cols = this.meta!.matte.cols || 10;
    const bw = g.chunk.bw;
    const bh = g.chunk.bh;
    const cell = [((g.k % cols) * g.chunk.w) / bw, (Math.floor(g.k / cols) * g.chunk.h) / bh, g.chunk.w / bw, g.chunk.h / bh];
    const [rw, rh] = this.curRender;
    const out = gl.target(Math.round(rw / 2), Math.round(rh / 2), 'r8');
    gl.bindTarget(out);
    gl.draw(gl.p.matte, { u_atlas: atlas, u_cell: cell, u_lowSize: [g.chunk.w, g.chunk.h], u_guide: guide ?? this.native.tex, u_gain: 2.6 });
    this.frameTargets.push(out);
    return out.tex;
  }
  private frameTargets: Target[] = [];

  /** free the textures of matte chunks the store let go */
  private dropMattes() {
    const m = this.matte;
    if (!m) return;
    for (const a of m.dropped.splice(0)) {
      const t = this.matteTex.get(a);
      if (t) this.gl?.deleteTex(t);
      this.matteTex.delete(a);
    }
  }

  private stateFor(c: Clip, lt: number): State {
    const sig = stableSig(c) + `|${fontEpoch()}|${this.curRender[0]}`;
    const keyed = keyedValues(c, lt);
    let s = this.states.get(c.id);
    if (!s || s.sig !== sig) {
      // a param changed: keep the old drawings for a while (undo / redo, toggling back, A/B of a value), then
      // reuse whatever was cached for the new params
      if (s) this.stashState(c.id, s);
      const back = this.stash.get(`${c.id}|${sig}`);
      if (back) this.stash.delete(`${c.id}|${sig}`);
      s = back ?? { sig, keyed, st: new Map() };
      if (back && back.keyed !== keyed) this.dropAnimated(back, keyed);
      this.states.set(c.id, s);
    } else if (s.keyed !== keyed) {
      // render.apply_fx: animated params changed -> drop the drawings cached with the old values, keep media/anchors
      this.dropAnimated(s, keyed);
    }
    return s.st;
  }

  /** render.apply_fx: animated params changed -> drop the drawings cached with the old values, keep media/anchors */
  private dropAnimated(s: { keyed: string; st: State }, keyed: string) {
    s.keyed = keyed;
    for (const k of [...s.st.keys()]) if (!KEEP_STATE.has(k.split(':')[0])) {
      const v = s.st.get(k);
      const one = new Map([[k, v]]);
      this.disposeState(one);
      s.st.delete(k);
    }
  }

  /** recently replaced clip states, newest last (bounded; GL objects freed on eviction) */
  private stash = new Map<string, { sig: string; keyed: string; st: State }>();
  private stashState(id: string, s: { sig: string; keyed: string; st: State }) {
    const k = `${id}|${s.sig}`;
    this.stash.delete(k);
    if (s.st.size) this.stash.set(k, s);
    while (this.stash.size > 24) {
      const [k0, old] = this.stash.entries().next().value as [string, { st: State }];
      this.disposeState(old.st);
      this.stash.delete(k0);
    }
  }

  /** states of clips no longer in the plan move to the stash (undo brings them back) */
  private pruneStates() {
    const ids = new Set(this.inputs.plan.effects.map((c) => c.id));
    for (const [id, s] of this.states) {
      if (ids.has(id)) continue;
      this.stashState(id, s);
      this.states.delete(id);
    }
  }

  /** free GL objects an effect kept in its state (3-D LUTs, targets) */
  private disposeState(st: State) {
    for (const v of st.values()) {
      if (v && typeof v === 'object') {
        if ('tex3' in v) this.gl?.deleteTex((v as { tex3: WebGLTexture }).tex3);
        if ('fbo' in v && 'tex' in v) this.gl?.release(v as Target);
      }
    }
  }

  requestRedraw() {
    if (this.redrawRaf || this.disposed || this.suspended) return;
    this.redrawRaf = requestAnimationFrame(() => {
      this.redrawRaf = 0;
      if (!this.inputs.playing) this.drawFrame(this.lastT);
    });
  }

  drawFrame(t: number) {
    if (this.disposed || this.suspended) return;
    this.lastT = t;
    const t0 = performance.now();
    this.frameCount++;
    this.pendingWhat = [];
    const m = this.metaView();
    const map = this.inputs.baseMap;
    const ci = (fi: number) => (this.meta ? this.cutIndex(fi, this.meta, map) : fi);
    const fps = m?.fps ?? this.inputs.fps ?? 30;
    const i = Math.max(0, Math.min((m?.n ?? 1e9) - 1, frameOf(t, fps)));
    const te = i / fps;
    const n = m?.n ?? Math.round((this.inputs.duration || 0) * fps);
    const clips = renderList(this.inputs.plan).filter((c) => c.start <= te + 1e-9 && te < (n > 0 ? Math.min(c.end, n / fps) : c.end) - 1e-9);
    const live: string[] = [];
    const fallback: string[] = [];
    // approximate effects count as live: the player never swaps a playing-capable picture for a paused engine still
    for (const c of clips) (this.drawable(c) && m ? live : fallback).push(c.id);
    const v = this.baseVideo();
    if (!this.gl || !m || !v) {
      this.draw2d(v);
      this.coverage(t, i, live.length && !m ? [] : live, m ? fallback : clips.map((c) => c.id));
      return;
    }
    if (this.gl.lost) return;
    const gl = this.gl;
    // a gap of the footage (the edited pieces played from the source, or the cut's timeline): black picture, not
    // graded - the engine renders it black too (live, the video waits on the next piece's first frame)
    const gap = map ? !!map.gapAt?.(te) : timelineGap(this.inputs.timeline, te);
    const atFrame = gap || this.baseAt(v, i, fps);
    if (!atFrame) this.stale++;
    if (v.readyState < 2) {
      this.pendingWhat.push('base video');
      this.coverage(t, i, live, fallback);
      return;
    }
    const [rw0, rh0] = this.renderSize();
    const q = this.quality * this.autoQ;
    const rw = Math.max(64, Math.round(rw0 * q));
    const rh = Math.max(64, Math.round(rh0 * q));
    this.curRender = [rw, rh];
    // base: video -> graded native frame. Paused on the same frame (redraws while dragging on the stage, edits) the
    // picture is already on the GPU: uploading a full-size frame again is the costliest part of a redraw
    const vkey = `${v.currentSrc}|${v.currentTime}|${v.videoWidth}`;
    if (this.inputs.playing || !this.videoTex || vkey !== this.videoKey) {
      this.videoTex = gl.upload(this.videoTex, v);
      // a frame uploaded mid-seek is not the frame at currentTime yet: never reuse it
      this.videoKey = this.inputs.playing || v.seeking || v.readyState < 2 ? '' : vkey;
    }
    const sw = v.videoWidth;
    const sh = v.videoHeight;
    const shot = shotAt(m, i);
    // plan.framing: effects see the moved picture (the matte and the face follow below); the matte is still built
    // from the unmoved frame, in frame-start space
    const fr = this.framing();
    const Fm = fr ? framingMatrix(fr, m.W, m.H) : null;
    // paused on one frame, the graded base (and its reframed copy) is kept between redraws: only the layers are
    // redrawn (dragging a clip), or only the framing pass (dragging the video)
    const bkey = this.videoKey && !this.inputs.playing ? `${gap ? 'gap|' : ''}${this.videoKey}|${shot}|${this.metaKey}|${!!this.lutTex}` : '';
    const fkey = fr ? `${fr.zoom},${fr.x},${fr.y}` : '';
    let native: Target;
    if (bkey && this.baseCache?.key === bkey) native = this.baseCache.native;
    else {
      this.dropBase();
      native = gl.target(sw, sh);
      gl.bindTarget(native);
      if (gap) gl.clear(0, 0, 0, 1);
      else gl.draw(gl.p.grade, { u_src: this.videoTex, u_lut: this.lutTex, u_row: Math.min(shot, (m.grade?.shots ?? 1) - 1) * 3, u_sat: m.grade?.sat ?? 1, u_on: m.grade && this.lutTex ? 1 : 0 });
      if (bkey) this.baseCache = { key: bkey, native, pic: native, fkey: '' };
    }
    let pic = native;
    if (Fm) {
      const c = this.baseCache?.native === native ? this.baseCache : null;
      if (c && c.fkey === fkey && c.pic !== native) pic = c.pic;
      else {
        pic = gl.target(sw, sh);
        gl.bindTarget(pic);
        gl.draw(gl.fx('framing', FRAMING), { u_src: native.tex, u_inv: inv(Fm) });
        if (c) {
          if (c.pic !== native) gl.release(c.pic);
          c.pic = pic;
          c.fkey = fkey;
        }
      }
    }
    this.native = native;
    const svc: Services = {
      meta: m,
      texOf: this.texOf,
      cutFrame: this.cutFrame,
      video: this.videoSvc,
      videoWarm: this.videoWarmSvc,
      graded: this.gradeTex,
      image: this.imageSvc,
      bitmap: (key, url, t) => {
        this.imageSvc(key, url, t);
        const e = this.images.get(key);
        return e && typeof e === 'object' ? e.bmp : null;
      },
      imageFailed: (key) => this.images.get(key) === 'error',
      mediaUrl: this.mediaUrl,
      lite: (p) => this.lite.url(p),
      media: this.mediaSvc,
      mediaWarm: this.mediaWarmSvc,
      sourceAt: this.sourceAtSvc,
      pieceAt: this.pieceAtSvc,
      cutUrl: this.inputs.cutUrl,
      matteMean: (fi, box) => this.matte?.mean(ci(fi), box, m.W, m.H) ?? null,
      matteLoading: (fi) => {
        const ms = this.matte;
        const loading = !!ms && ms.has(ci(fi)) && !ms.get(ci(fi));
        if (loading) this.pendingWhat.push('matte');
        return loading;
      },
      pending: (w) => this.pendingWhat.push(w),
      words: this.inputs.words,
    };
    const C = new Frame(gl, svc, rw, rh, i, faceAt(m, i), pic, (j?: number, guide?: WebGLTexture) => this.buildMatte(ci(j ?? i), guide));
    if (Fm) {
      C.moveMatte(Fm);
      [C.fx, C.fy] = apply(Fm, C.fx, C.fy);
      C.fw *= fr!.zoom;
      C.faceOf = (j) => {
        const [x, y, w] = faceAt(m, j);
        const [X, Y] = apply(Fm, x, y);
        return [X, Y, w * fr!.zoom];
      };
    }
    const face: [number, number, number] = [C.fx, C.fy, C.fw];
    const boxes = new Map<string, DrawnBox>();
    const draft = this.inputs.stageDraft;
    C.tight = !this.inputs.playing;
    let layers = 0;
    for (const c0 of clips) {
      if (C.lift && (LANE_ORDER[rowKind(c0.track)] ?? 5) > LANE_ORDER.video) C.flushLift();
      if (!this.drawable(c0)) continue;
      // a clip dragged on the stage: drawn with the gesture's params (the plan itself is untouched until it ends)
      const dragged = !!draft?.id && draft.id === c0.id;
      const c = dragged && draft!.patch ? ({ ...c0, ...draft!.patch } as Clip) : c0;
      const lt = te - c.start;
      const a = clipOpacity(c, lt);
      if (a <= 0.001) continue;
      const e = fxAt(c, lt, n, fps);
      const impl = EFFECTS.get(e.name)!;
      if (e.name === 'captions') svc.words = this.wordsFor(e.o.words);
      C.lt = lt;
      const lm = layerMatrix(e.name, e.o, C.W, C.H);
      C.xf = dragged && draft!.M ? (lm ? mul(draft!.M, lm) : draft!.M) : lm;
      C.rec = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, main: [], area: 0 };
      const before = a < 0.999 ? C.snapshot() : null;
      try {
        impl.draw(C, e, this.stateFor(c, lt));
        layers++;
        const r = C.rec;
        if (r.x1 - r.x0 >= 2 && r.y1 - r.y0 >= 2) boxes.set(c0.id, r);
      } catch (err) {
        if (err instanceof NotReady) this.pendingWhat.push(err.message);
        else {
          console.error(`preview: ${c.fx} failed`, err);
          const k = live.indexOf(c.id);
          if (k >= 0) live.splice(k, 1);
          fallback.push(c.id);
        }
      }
      C.xf = null;
      C.rec = null;
      if (before) {
        C.mixFrom(before, a);
        gl.release(before);
      }
    }
    C.flushLift();
    // clips starting soon get to start their slow work (workers, their videos put on the first frame) before their
    // first frame: playing, the next 2.5 s; paused, the next 3 s (a seek / scrub towards them, or the play that follows)
    {
      const ahead = this.inputs.playing ? 2.5 : 3;
      for (const c of renderList(this.inputs.plan)) {
        if (c.start <= te || c.start > te + ahead || !this.drawable(c)) continue;
        const impl = EFFECTS.get(effectName(c.fx).name);
        if (!impl?.prepare) continue;
        try {
          impl.prepare(C, fxAt(c, 0, n, fps), this.stateFor(c, 0));
        } catch {
          /* a hint only */
        }
      }
    }
    const cur = C.materialize();
    // blit to the canvas (flip: targets are top-row-first)
    gl.bindTarget(null, true);
    gl.draw(gl.p.warp, { u_src: cur.tex, u_inv: I3, u_border: 1 });
    gl.release(cur);
    if (this.baseCache?.native !== native) gl.release(native);
    if (pic !== native && this.baseCache?.pic !== pic) gl.release(pic);
    this.native = null;
    for (const x of this.frameTargets.splice(0)) gl.release(x);
    this.evictTextures();
    this.pool.idle(performance.now() - 1500);
    // decoders of clips not seen for a minute go (the light copies come back from the browser cache at once)
    this.pool.dropIdle(performance.now() - 60000);
    // media clips that left the frame stop at once (their sound too); their decoders go after a few seconds
    this.mediaPool.idle(performance.now() - 250);
    this.mediaPool.dropIdle(performance.now() - 4000);
    // text drawn with a stand-in font (now, or into a raster an effect keeps): the frame is not final until the
    // font is there (its arrival throws the rasters away and redraws)
    takeFallbackUse();
    if (fontsPending()) this.pendingWhat.push('font');
    if (!this.fontsQueued) {
      this.fontsQueued = true;
      const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (idle) idle(() => prefetchFonts(), { timeout: 3000 });
      else window.setTimeout(() => prefetchFonts(), 1500);
    }
    const ms = performance.now() - t0;
    this.stats(ms, layers, rw, rh, t);
    this.coverage(t, i, live, fallback);
    if (this.listeners.get('drawn')?.size) {
      const dr: PreviewDrawn = { t, frame: i, W: m.W, H: m.H, face, boxes, framing: fr, push: C.pushed, picture: C.cam, covered: C.covered, shown: C.shown, base: map ? { kind: 'source', t: map.toMedia(te) } : { kind: 'cut', t: te } };
      this.emit('drawn', dr);
    }
    if (this.pendingWhat.some((w) => w !== 'font') && !this.inputs.playing) {
      // assets on their way: their load callbacks redraw; poll a little as a safety net (a font's arrival
      // redraws through onFontsChanged)
      window.setTimeout(() => this.requestRedraw(), 120);
    }
  }

  private draw2d(v: HTMLVideoElement | null) {
    const g = this.ctx2d;
    if (!g) return;
    g.fillStyle = '#000';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (v && v.readyState >= 2) g.drawImage(v, 0, 0, this.canvas.width, this.canvas.height);
  }

  private coverage(t: number, frame: number, live: string[], fallback: string[]) {
    const key = `${frame}|${live.join(',')}|${fallback.join(',')}`;
    if (key === this.lastCov) return;
    this.lastCov = key;
    const e: PreviewCoverage = { t, frame, live, fallback };
    this.emit('coverage', e);
  }

  private stats(ms: number, layers: number, w: number, h: number, t?: number) {
    const now = performance.now();
    this.fpsWin.push(now);
    while (this.fpsWin.length && this.fpsWin[0] < now - 1000) this.fpsWin.shift();
    this.drawMs.push(ms);
    if (this.drawMs.length > 30) this.drawMs.shift();
    // automatic quality while playing: keep the CPU side of a frame under ~22 ms
    if (this.inputs.playing && this.drawMs.length >= 10) {
      const avg = this.drawMs.reduce((a, b) => a + b, 0) / this.drawMs.length;
      if (avg > 22 && this.autoQ > 0.5) {
        this.autoQ = Math.max(0.5, this.autoQ - 0.15);
        this.drawMs = [];
      } else if (avg < 9 && this.autoQ < 1) {
        this.autoQ = Math.min(1, this.autoQ + 0.1);
        this.drawMs = [];
      }
    } else if (!this.inputs.playing) this.autoQ = 1;
    const s: PreviewStats = { t, pending: this.pendingWhat.slice(), fps: this.fpsWin.length, ms, layers, w, h, stale: this.stale };
    this.emit('stats', s);
  }

  /** frame t at full engine size once everything it needs has loaded (parity tests) */
  async capture(t: number, opts: { only?: (c: Clip) => boolean; timeoutMs?: number } = {}): Promise<HTMLCanvasElement> {
    const end = performance.now() + (opts.timeoutMs ?? 20000);
    while (!this.meta && performance.now() < end) await new Promise((r) => setTimeout(r, 50));
    const m = this.meta;
    if (!m || !this.gl) throw new Error('preview not ready');
    const saved = { cssW: this.cssW, dpr: this.dpr, q: this.quality, plan: this.inputs.plan };
    this.cssW = m.W;
    this.dpr = 1;
    this.quality = 1;
    this.applySize();
    if (opts.only) this.inputs = { ...this.inputs, plan: { ...this.inputs.plan, effects: this.inputs.plan.effects.filter(opts.only) } };
    let tries = 0;
    for (;;) {
      this.drawFrame(t);
      const v = this.baseVideo();
      const ok = !!v && this.baseAt(v, frameOf(t, m.fps), m.fps) && this.pendingWhat.length === 0;
      if (ok && tries > 0) break;
      if (performance.now() > end) {
        console.warn('capture: timed out waiting for', this.pendingWhat);
        break;
      }
      tries++;
      await new Promise((r) => setTimeout(r, ok ? 30 : 80));
    }
    const out = document.createElement('canvas');
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    this.drawFrame(t);
    out.getContext('2d')!.drawImage(this.canvas, 0, 0);
    this.inputs = { ...this.inputs, plan: saved.plan };
    this.cssW = saved.cssW;
    this.dpr = saved.dpr;
    this.quality = saved.q;
    this.applySize();
    return out;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.redrawRaf);
    this.offFonts();
    this.metaAbort?.abort();
    this.lite.dispose();
    this.pool.dispose();
    this.grabPool.dispose();
    this.mediaPool.dispose();
    this.matte?.dispose();
    if (this.ownVideo) {
      this.ownVideo.removeAttribute('src');
      this.ownVideo.load();
    }
    const gl = this.gl;
    if (gl) {
      for (const e of this.texes.values()) gl.deleteTex(e.tex);
      for (const t of this.matteTex.values()) gl.deleteTex(t);
      for (const t of this.cutFrames.values()) gl.release(t);
      for (const t of this.images.values())
        if (t && typeof t === 'object') {
          gl.deleteTex(t.tex);
          t.bmp.close();
        }
      this.dropBase();
      gl.deleteTex(this.videoTex);
      gl.deleteTex(this.lutTex);
      gl.freeAll();
      gl.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
}

export function createPreview(canvas: HTMLCanvasElement): Preview {
  return new Compositor(canvas);
}
