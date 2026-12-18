// In-browser stand-in for the server (VITE_MOCK=1). Same Api interface; state persists in localStorage.
// Fixtures come from a real project folder (plan.json, cut.timeline.json, words_out.json, edl.json); media is
// served by the dev server from MOCK_MEDIA_DIR under /mock-media/ (see vite-mock-media.ts).
import type { Api, ConnectionState, EventChannel } from '../api/api';
import type {
  Asset, Clip, CutTimeline, Edl, ExportPreset, Job, MusicTrack, Plan, Project, ProjectSummary, RevisionInfo, ServerEvent,
  UploadCreate, UserFont, VersionItem, Word,
} from '../api/types';
import { checkFontFile, filterFonts, fontNameOf, parseFontRef } from '../api/fontRef';
import { fontCatalog } from './fixtures/fonts';
import { NotSupportedError } from '../api/api';
import { tabVersion } from '../api/tabVersion';
import { ApiError } from '../api/http';
import { layoutEdl } from '../model/edl';
import { catalog } from './fixtures/catalog';
import planFixture from './fixtures/plan.json';
import timelineFixture from './fixtures/timeline.json';
import wordsFixture from './fixtures/words_out.json';
import edlFixture from './fixtures/edl.json';

const KEY = 'reel.mock.v1';
const WORDS_PATH = 'C:/Users/Jonathan Paredes/videos/bruto.proxy.studio/words_out.json';

interface MockProject {
  id: string;
  name: string;
  source: string;
  duration: number;
  updated: number;
  plan: Plan;
  words: Word[];
  timeline: CutTimeline;
  media: Project['media'];
  revisions: { rev: number; at: number; summary: string; plan: Plan; source?: string; edl?: Edl | null; words?: Word[] }[];
  /** index into revisions of what plan.json is at (server-side undo / redo) */
  cursor?: number;
  edl?: Edl | null;
  versions?: { active: string; items: VersionItem[]; plans: Record<string, Plan> };
  assets?: Asset[];
  fonts?: UserFont[];
}

/** Versions as in a real project: A (the fixture edit, final rendered) and B (an editorial variant, active). */
function ensureVersions(p: MockProject) {
  if (p.versions) return p.versions;
  const now = Date.now();
  if (p.id === 'bruto-proxy') {
    const a = clone(p.plan);
    const b: Plan = { ...clone(p.plan), grade: 'cinematic', effects: clone(p.plan.effects).filter((c) => !['orbit', 'refs'].includes(c.fx)) };
    p.versions = {
      active: 'b',
      items: [
        { id: 'a', name: 'Version A - urban (orbit, refs, kinetic)', created: now - 86400e3, updated: now - 80000e3, final: 'bruto_a_FINAL.mp4', finalUrl: p.media.cut ?? null, thumb: null },
        { id: 'b', name: 'Version B - editorial (film look)', created: now - 7200e3, updated: now - 3600e3, final: null, finalUrl: null, thumb: null },
      ],
      plans: { a, b },
    };
    p.plan = clone(b);
  } else p.versions = { active: 'a', items: [{ id: 'a', name: 'Version A', created: now, updated: now, final: null, thumb: null }], plans: { a: clone(p.plan) } };
  return p.versions;
}

/** revision numbers only grow (the list itself is capped) */
const nextRev = (p: MockProject) => (p.revisions[p.revisions.length - 1]?.rev ?? 0) + 1;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** A synthetic 30-minute talk with hundreds of clips and ~5000 words, to exercise the timeline. */
function longDemo(): MockProject {
  const duration = 1800;
  const words: Word[] = [];
  const vocab = 'so the thing about building is that every decision you make late costs more than the one you make early'.split(' ');
  let t = 0.4;
  let i = 0;
  while (t < duration - 1) {
    const len = 0.18 + ((i * 37) % 23) / 60;
    words.push({ w: vocab[i % vocab.length], s: +t.toFixed(3), e: +(t + len).toFixed(3) });
    t += len + (i % 11 === 10 ? 0.6 : 0.04);
    i++;
  }
  const cuts: number[] = [];
  for (let c = 7.3; c < duration; c += 6 + ((cuts.length * 13) % 9)) cuts.push(+c.toFixed(4));
  const effects: Record<string, unknown>[] = [];
  const fxs = ['orbit', 'refs', 'messages', 'todo', 'kinetic', 'split-headline', 'spotlight'];
  for (let k = 0; k < cuts.length; k++) {
    const c = cuts[k];
    effects.push({ fx: k % 2 ? 'whip' : 'flash', start: +(c - 0.11).toFixed(4), end: +(c + 0.11).toFixed(4), at: String(c) });
    effects.push({ fx: 'captions', start: +(c + 0.2).toFixed(4), end: +(c + 3).toFixed(4), words: 'words_out.json' });
    if (k % 3 === 0) effects.push({ fx: 'lean-in', start: +(c + 1).toFixed(4), end: +(c + 2).toFixed(4), zoom: '1.25' });
    if (k % 2 === 0) effects.push({ fx: fxs[k % fxs.length], start: +(c + 0.5).toFixed(4), end: +(c + 3.5).toFixed(4), _label: `Beat ${k}` });
  }
  const segments = cuts.map((c, k) => ({ src_start: c, src_end: cuts[k + 1] ?? duration, out_start: c, out_end: cuts[k + 1] ?? duration }));
  return {
    id: 'long-demo',
    name: 'long-demo (30 min, synthetic)',
    source: 'C:/videos/long-demo.mp4',
    duration,
    updated: Date.now(),
    plan: { version: 2, grade: 'natural', sfx: false, loudness: 'social', effects: effects as unknown as Clip[] },
    words,
    timeline: { fps: 30, duration, segments, cuts },
    media: { cut: null, preview: null, final: null },
    revisions: [],
  };
}

function fixtureProject(id = 'bruto-proxy', name = 'bruto.proxy', source = 'C:/Users/Jonathan Paredes/Videos/bruto.proxy.mp4'): MockProject {
  const timeline = timelineFixture as unknown as CutTimeline;
  return {
    id,
    name,
    source,
    duration: timeline.duration,
    updated: Date.now(),
    plan: clone(planFixture) as unknown as Plan,
    words: clone(wordsFixture) as Word[],
    timeline,
    media: { cut: '/mock-media/cut.mp4', preview: null, final: null },
    revisions: [],
  };
}

function load(): Map<string, MockProject> {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const arr = JSON.parse(raw) as MockProject[];
      arr.forEach(ensureVersions);
      return new Map(arr.map((p) => [p.id, p]));
    }
  } catch {
    /* fresh */
  }
  const a = fixtureProject();
  const b = longDemo();
  ensureVersions(a);
  ensureVersions(b);
  return new Map([
    [a.id, a],
    [b.id, b],
  ]);
}

class MockChannel implements EventChannel {
  subs = new Set<(e: ServerEvent) => void>();
  subscribe(fn: (e: ServerEvent) => void) {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  }
  onState(fn: (s: ConnectionState) => void) {
    fn('open');
    return () => {};
  }
  state(): ConnectionState {
    return 'open';
  }
  emit(e: ServerEvent) {
    // async like a socket
    setTimeout(() => this.subs.forEach((f) => f(e)), 30);
  }
}

const PRESETS: ExportPreset[] = [
  { id: 'reels-1080', label: 'Reels 1080p', desc: '9:16 1080x1920 H.264 high, AAC 256k, -10 LUFS', width: 1080, height: 1920, codec: 'h264', loudness: -10, kind: 'video' },
  { id: 'reels-4k', label: 'Reels 4K', desc: '9:16 2160x3840 H.264', width: 2160, height: 3840, codec: 'h264', kind: 'video' },
  { id: 'youtube-1080', label: 'YouTube 1080p', desc: '16:9 1920x1080; vertical sources get a blurred fill or face-tracked crop', width: 1920, height: 1080, codec: 'h264', kind: 'video' },
  { id: 'youtube-4k', label: 'YouTube 4K', desc: '16:9 3840x2160', width: 3840, height: 2160, codec: 'h264', kind: 'video' },
  { id: 'square-1080', label: 'Square 1080', desc: '1:1 1080x1080', width: 1080, height: 1080, codec: 'h264', kind: 'video' },
  { id: 'master-prores', label: 'Master ProRes', desc: 'ProRes 422 HQ, PCM 48k', codec: 'prores', audio_codec: 'pcm', kind: 'video' },
  { id: 'web-small', label: 'Web small', desc: '720p, small file', width: 720, height: 1280, codec: 'h264', kind: 'video' },
  { id: 'audio-wav', label: 'Audio WAV', desc: 'mastered voice + music, WAV', audio_codec: 'pcm', kind: 'audio' },
  { id: 'audio-mp3', label: 'Audio MP3', desc: 'mastered voice + music, MP3 320k', audio_codec: 'mp3', audio_bitrate: '320k', kind: 'audio' },
];

const MUSIC: MusicTrack[] = [
  { file: 'C:/Users/Jonathan Paredes/reel-studio/library/music/mixkit/452-playboi.mp3', name: 'Playboi', bpm: 140, score: 0.82 },
  { file: 'library/music/mixkit/drive.mp3', name: 'Drive', bpm: 118, score: 0.74 },
  { file: 'library/music/mixkit/glow.mp3', name: 'Glow', bpm: 96, score: 0.69 },
];

export function createMockApi(): Api {
  const projects = load();
  const jobs = new Map<string, Job>();
  const timers = new Map<string, number>();
  const events = new MockChannel();
  // uploads: offsets persist across reloads (to exercise resume); chunk data only lives in memory
  const UP_KEY = 'reel.mock.uploads';
  const uploads: Record<string, { meta: UploadCreate; offset: number }> = (() => {
    try {
      return JSON.parse(localStorage.getItem(UP_KEY) ?? '{}');
    } catch {
      return {};
    }
  })();
  const blobs: Record<string, Blob[]> = {};
  const saveUploads = () => localStorage.setItem(UP_KEY, JSON.stringify(uploads));
  /** uploaded font files, `<project>/<name>` (memory only: after a reload the entries stay, their files do not) */
  const fontBlobs = new Map<string, Blob>();
  let jobSeq = 1;

  const persist = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify([...projects.values()]));
    } catch {
      /* quota: keep in memory */
    }
  };
  const need = (id: string) => {
    const p = projects.get(id);
    if (!p) throw new Error(`project ${id} not found`);
    return p;
  };

  /** append a revision (snapshot of plan + edl + words), like the server's history */
  const record = (p: MockProject, summary: string, source: string): number => {
    if (p.cursor !== undefined && p.cursor < p.revisions.length - 1) p.revisions = p.revisions.slice(0, p.cursor + 1);
    const rev = nextRev(p);
    p.revisions.push({ rev, at: Date.now(), summary, source, plan: clone(p.plan), edl: p.edl ? clone(p.edl) : null, words: clone(p.words) });
    if (p.revisions.length > 80) p.revisions.shift();
    p.cursor = p.revisions.length - 1;
    persist();
    return rev;
  };
  const step = async (id: string, dir: -1 | 1) => {
    await sleep(80);
    const p = need(id);
    const at = (p.cursor ?? p.revisions.length - 1) + dir;
    const r = p.revisions[at];
    if (!r) return { ok: false, rev: null, plan: clone(p.plan) };
    const edlChanged = JSON.stringify(r.edl ?? null) !== JSON.stringify(p.edl ?? null) && !!r.edl;
    p.cursor = at;
    p.plan = clone(r.plan);
    if (r.edl) p.edl = clone(r.edl);
    if (r.words) p.words = clone(r.words);
    persist();
    events.emit({ type: 'project', id, plan: clone(p.plan), source: 'api', rev: r.rev });
    return { ok: true, rev: r.rev, plan: clone(p.plan), edlChanged };
  };
  const ensureIds = (plan: Plan): Plan => {
    let n = 0;
    return {
      ...plan,
      effects: plan.effects.map((c) => (c.id ? c : { ...c, id: `c_m${Date.now().toString(36)}${n++}` })),
    };
  };

  function runJob(kind: string, project: string | undefined, seconds: number, finish: () => Record<string, unknown>): Job {
    const id = `job_${jobSeq++}`;
    // a new preview cancels the running one (server rule)
    if (kind === 'preview')
      for (const j of jobs.values())
        if (j.kind === 'preview' && j.project === project && (j.state === 'running' || j.state === 'queued')) {
          window.clearInterval(timers.get(j.id));
          const c = { ...j, state: 'cancelled' as const };
          jobs.set(j.id, c);
          events.emit({ type: 'job', job: c });
        }
    const job: Job = { id, kind, project, state: 'queued', progress: { done: 0, total: 20, stage: 'queued' }, created: Date.now() };
    jobs.set(id, job);
    events.emit({ type: 'job', job });
    let done = 0;
    const stages = ['track', 'render', 'render', 'mux'];
    const timer = window.setInterval(() => {
      done++;
      const stage = stages[Math.min(stages.length - 1, Math.floor((done / 20) * stages.length))];
      if (done >= 20) {
        window.clearInterval(timer);
        const j: Job = { ...jobs.get(id)!, state: 'done', progress: { done: 20, total: 20, stage: 'done' }, result: { ok: true, ...finish() } };
        jobs.set(id, j);
        events.emit({ type: 'job', job: j });
        return;
      }
      const j: Job = { ...jobs.get(id)!, state: 'running', stage, progress: { done, total: 20, stage } };
      jobs.set(id, j);
      events.emit({ type: 'job', job: j });
    }, (seconds * 1000) / 20);
    timers.set(id, timer);
    return job;
  }

  const trash = new Map<string, ReturnType<typeof need>>();
  const api: Api = {
    mock: true,
    async health() {
      return { ok: true, engine: { python: 'mock', doctor: 'mock' } };
    },
    async catalog() {
      await sleep(60);
      return clone(catalog);
    },
    async listProjects(): Promise<ProjectSummary[]> {
      await sleep(80);
      return [...projects.values()].map((p) => {
        const vs = ensureVersions(p);
        return { id: p.id, name: p.name, source: p.source, duration: p.duration, updated: p.updated, hasCut: true, versions: { active: vs.active, items: clone(vs.items) } };
      });
    },
    async createProject(source) {
      const name = source.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'video';
      const existing = [...projects.values()].find((p) => p.source === source);
      if (existing) return { id: existing.id, job: null };
      const id = `p-${Date.now().toString(36)}`;
      const job = runJob('analyze', id, 3, () => {
        projects.set(id, { ...fixtureProject(id, name, source) });
        persist();
        return { id, project: id };
      });
      return { id, job };
    },
    async deletePreview(id) {
      const p = need(id);
      return { project: { name: p.name, folder: `${p.name}.studio`, size: 0 }, source: { name: p.source.split(/[\/]/).pop() ?? p.source, size: 0, deletable: false, reason: 'mock' }, finals: [], activeJobs: [] };
    },
    async deleteProject(id) {
      const p = need(id);
      const trashId = `t-${Date.now().toString(36)}-000000`;
      trash.set(trashId, p);
      projects.delete(id);
      persist();
      return { trashId, name: p.name };
    },
    async retryProject() {
      return { job: null };
    },
    async transcribe() {
      return { job: null, state: 'done' };
    },
    async retakes() {
      return { count: 0, by_kind: {}, seconds_if_all_cut: 0, candidates: [] };
    },
    async cutRetakes() {
      return { applied: false, ranges: [], joins: [] };
    },
    async listTrash() {
      return [...trash.entries()].map(([trashId, p]) => ({
        trashId, projectId: p.id, name: p.name, deletedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 14 * 864e5).toISOString(), size: 0, items: [],
      }));
    },
    async restoreProject(trashId) {
      const p = trash.get(trashId) ?? [...trash.values()].find((x) => x.id === trashId);
      if (!p) throw new Error('not in the trash');
      for (const [k, v] of trash) if (v === p) trash.delete(k);
      projects.set(p.id, p);
      persist();
      return { id: p.id, name: p.name };
    },
    async purgeTrash(trashId) {
      trash.delete(trashId);
    },
    async getProject(id) {
      await sleep(80);
      const p = need(id);
      // like the server: the tab's version (X-Reel-Version), else the default one
      const vs = ensureVersions(p);
      const v = tabVersion(id);
      if (v && !vs.plans[v]) throw new ApiError(404, `version ${v} not found`);
      const version = v ?? vs.active;
      return {
        id: p.id,
        name: p.name,
        source: p.source,
        version,
        plan: clone(version === vs.active ? p.plan : vs.plans[version]),
        words: clone(p.words),
        timeline: p.timeline,
        edl: id === 'long-demo' ? null : clone(p.edl ?? (edlFixture as Edl)),
        analysis: { duration: p.duration, language: 'en', video: p.source, probe: { w: 540, h: 960, fps: 30 } },
        media: { ...p.media },
        paths: { words_out: id === 'bruto-proxy' ? WORDS_PATH : 'words_out.json' },
        assets: clone(p.assets ?? []),
      };
    },
    async putPlan(id, plan, meta) {
      await sleep(120);
      const p = need(id);
      const saved = ensureIds(clone(plan));
      const vs = ensureVersions(p);
      const version = tabVersion(id) ?? vs.active;
      if (version === vs.active) p.plan = saved;
      p.updated = Date.now();
      vs.plans[version] = clone(saved);
      const item = vs.items.find((v) => v.id === version);
      if (item) item.updated = Date.now();
      const rev = record(p, meta?.summary ?? `${saved.effects.length} clips`, 'editor');
      events.emit({ type: 'project', id, plan: clone(saved), source: 'api', rev, version });
      return { plan: clone(saved), rev };
    },
    async putEdl(id, edl, meta) {
      await sleep(100);
      const p = need(id);
      p.edl = clone(edl);
      record(p, meta?.summary ?? 'edited the cut', 'editor');
      const job = runJob('cut', id, 2.5, () => {
        const pieces = layoutEdl(p.edl!);
        const duration = pieces.length ? pieces[pieces.length - 1].outEnd : 0;
        p.timeline = {
          fps: 30,
          duration,
          segments: pieces.map((x) => ({ src_start: x.srcStart, src_end: x.srcEnd, out_start: x.outStart, out_end: x.outEnd })),
          cuts: pieces.slice(1).map((x) => x.outStart),
        };
        p.duration = duration;
        persist();
        events.emit({ type: 'project', id, plan: clone(p.plan), source: 'api', changed: 'timeline' });
        return { out: 'cut.mp4', duration };
      });
      return { job };
    },
    async historyState(id) {
      const p = need(id);
      const at = p.cursor ?? p.revisions.length - 1;
      return { cursor: p.revisions[at]?.rev ?? null, canUndo: at > 0, canRedo: at < p.revisions.length - 1 };
    },
    async serverUndo(id) {
      return step(id, -1);
    },
    async serverRedo(id) {
      return step(id, 1);
    },
    async revert(id, rev) {
      const p = need(id);
      const r = p.revisions.find((x) => String(x.rev) === String(rev));
      if (!r) throw new Error('no such revision');
      p.plan = clone(r.plan);
      if (r.edl) p.edl = clone(r.edl);
      if (r.words) p.words = clone(r.words);
      const nr = record(p, `revert to ${rev}`, 'revert');
      events.emit({ type: 'project', id, plan: clone(p.plan), source: 'api', rev: nr });
      return { ok: true, rev: nr, plan: clone(p.plan) };
    },
    async getPlan(id) {
      await sleep(30);
      const p = need(id);
      const vs = ensureVersions(p);
      const v = tabVersion(id);
      return clone(v && v !== vs.active && vs.plans[v] ? vs.plans[v] : p.plan);
    },
    async putWords(id, words, meta) {
      await sleep(80);
      const p = need(id);
      p.words = clone(words);
      record(p, meta?.summary ?? 'edited the transcript', 'editor');
    },
    async history(id): Promise<RevisionInfo[]> {
      return need(id).revisions.map(({ rev, at, summary, source }) => ({ rev, at, summary, source: source ?? 'editor' }));
    },
    async revision(id, rev) {
      const r = need(id).revisions.find((x) => String(x.rev) === String(rev));
      if (!r) throw new Error('no such revision');
      return clone(r.plan);
    },
    async preview(id) {
      need(id);
      return runJob('preview', id, 4, () => {
        const p = need(id);
        p.media = { ...p.media, preview: p.media.cut ?? null };
        persist();
        return { out: 'renders/preview.mp4', url: p.media.cut, seconds: 4, cached_chunks: 8, rendered_chunks: 3 };
      });
    },
    async render(id) {
      need(id);
      return runJob('render', id, 6, () => ({ out: `${need(id).name}_editado_FINAL.mp4`, url: need(id).media.cut }));
    },
    async still() {
      await sleep(150);
      return null; // no engine in mock mode: the player keeps showing the decoded video frame
    },
    async job(jobId) {
      const j = jobs.get(jobId);
      if (!j) throw new Error('no such job');
      return j;
    },
    async cancelJob(jobId) {
      const j = jobs.get(jobId);
      if (!j) return;
      window.clearInterval(timers.get(jobId));
      const c = { ...j, state: 'cancelled' as const };
      jobs.set(jobId, c);
      events.emit({ type: 'job', job: c });
    },
    async bodyFrames() {
      return null;
    },
    async exportPresets() {
      await sleep(50);
      return clone(PRESETS);
    },
    async exportProject(id, body) {
      const p = need(id);
      const tag = body.preset ?? 'custom';
      const ext = tag.startsWith('audio-') ? (tag === 'audio-wav' ? 'wav' : 'mp3') : tag === 'master-prores' ? 'mov' : 'mp4';
      return runJob('export', id, 5, () => ({ out: `exports/${p.name}_${tag}.${ext}`, url: p.media.cut, preset: tag }));
    },
    async listMusic() {
      return clone(MUSIC);
    },
    async waveform() {
      return null; // decoded client-side from the media
    },
    mediaUrl(_id, file) {
      if (!file) return null;
      if (/^(https?:|blob:|data:)/.test(file) || file.startsWith('/')) return file;
      return `/mock-media/${file}`;
    },
    async versions(id) {
      await sleep(60);
      const vs = ensureVersions(need(id));
      return { active: vs.active, default: vs.active, items: clone(vs.items), writable: true };
    },
    async duplicateVersion(id, from, name) {
      await sleep(120);
      const p = need(id);
      const vs = ensureVersions(p);
      const src = from ?? vs.active;
      const base = vs.items.find((v) => v.id === src);
      let n = vs.items.length;
      let vid = String.fromCharCode(97 + (n % 26)) + (n >= 26 ? String(Math.floor(n / 26)) : '');
      while (vs.items.some((v) => v.id === vid)) vid = `${vid}${++n}`;
      const now = Date.now();
      const item: VersionItem = { id: vid, name: name ?? `${base?.name ?? 'Version'} (copy)`, created: now, updated: now, final: null, finalUrl: null, thumb: base?.thumb ?? null };
      vs.items.push(item);
      vs.plans[vid] = clone(src === vs.active ? p.plan : vs.plans[src]);
      persist();
      return clone(item);
    },
    async renameVersion(id, v, name) {
      await sleep(80);
      const item = ensureVersions(need(id)).items.find((x) => x.id === v);
      if (!item) throw new Error('no such version');
      item.name = name;
      item.updated = Date.now();
      persist();
    },
    async deleteVersion(id, v) {
      await sleep(80);
      const p = need(id);
      const vs = ensureVersions(p);
      const others = vs.items.filter((x) => x.id !== v);
      if (!others.length) {
        p.plan = { ...clone(p.plan), effects: [] };
        vs.plans[v] = clone(p.plan);
        persist();
        return { reset: true };
      }
      if (vs.active === v) {
        vs.active = others[0].id;
        p.plan = clone(vs.plans[vs.active] ?? p.plan);
      }
      vs.items = others;
      delete vs.plans[v];
      persist();
      return { reset: false };
    },
    async activateVersion(id, v) {
      await sleep(150);
      const p = need(id);
      const vs = ensureVersions(p);
      if (!vs.plans[v]) throw new Error('no such version');
      if (vs.active === v) return;
      // set as default: nobody's open version changes, no plan changes
      vs.plans[vs.active] = clone(p.plan);
      vs.active = v;
      p.plan = clone(vs.plans[v]);
      persist();
      events.emit({ type: 'project', id, plan: clone(p.plan), source: 'api', changed: 'versions', version: v, versions: { active: v, default: v, items: clone(vs.items) } });
    },
    async uploadCreate(meta) {
      await sleep(60);
      if (meta.purpose === 'asset' && !meta.project) throw new Error('asset uploads need a project');
      const id = `up_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
      uploads[id] = { meta, offset: 0 };
      saveUploads();
      return { id, offset: 0 };
    },
    async uploadChunk(id, chunk, start, total, onProgress, signal) {
      const u = uploads[id];
      if (!u) throw new NotSupportedError('Upload');
      if (start !== u.offset) return { id, offset: u.offset };
      // simulated link: ~30 MB/s, progress every 50 ms
      const bps = 30 * 1024 * 1024;
      await new Promise<void>((resolve, reject) => {
        let sent = 0;
        const timer = window.setInterval(() => {
          if (!navigator.onLine) return; // stalls while offline, like a real request would
          sent = Math.min(chunk.size, sent + bps / 20);
          onProgress({ loaded: sent });
          if (sent >= chunk.size) {
            window.clearInterval(timer);
            resolve();
          }
        }, 50);
        signal.addEventListener('abort', () => {
          window.clearInterval(timer);
          reject(new DOMException('aborted', 'AbortError'));
        }, { once: true });
      });
      u.offset = start + chunk.size;
      if (u.meta.purpose === 'asset') (blobs[id] ??= []).push(chunk);
      saveUploads();
      if (u.offset < total) return { id, offset: u.offset };
      delete uploads[id];
      saveUploads();
      if (u.meta.purpose === 'asset') {
        const p = need(u.meta.project!);
        const blob = new Blob(blobs[id] ?? [], { type: u.meta.type });
        delete blobs[id];
        const asset: Asset = { name: u.meta.name, path: `assets/${u.meta.name}`, url: URL.createObjectURL(blob), type: u.meta.type, size: u.meta.size };
        p.assets = [...(p.assets ?? []).filter((a) => a.path !== asset.path), asset];
        persist();
        events.emit({ type: 'project', id: p.id, plan: clone(p.plan), source: 'api', changed: 'media' });
        return { id, offset: u.offset, complete: true, asset };
      }
      const name = u.meta.name.replace(/\.[^.]+$/, '') || 'video';
      const pid = `p-${Date.now().toString(36)}`;
      const job = runJob('analyze', pid, 4, () => {
        const np = fixtureProject(pid, name, u.meta.name);
        ensureVersions(np);
        projects.set(pid, np);
        persist();
        return { id: pid, project: pid };
      });
      return { id, offset: u.offset, complete: true, project: pid, job };
    },
    async uploadOffset(id) {
      await sleep(40);
      return uploads[id] ? uploads[id].offset : null;
    },
    async uploadAbort(id) {
      delete uploads[id];
      delete blobs[id];
      saveUploads();
    },
    async assets(id) {
      return clone(need(id).assets ?? []);
    },
    async fonts(q, signal) {
      await sleep(120);
      if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
      return clone(filterFonts(fontCatalog, q));
    },
    async fontFile(ref, project) {
      // the catalogue files are not in mock mode (the picker shows names in the UI font); uploaded ones are, in memory
      const name = parseFontRef(ref);
      const blob = name.kind === 'user' && project ? fontBlobs.get(`${project}/${name.name}`) : undefined;
      if (!blob) return null;
      return { data: await blob.arrayBuffer(), ref, weight: null, italic: false, substitute: null };
    },
    async projectFonts(id) {
      await sleep(60);
      return clone(need(id).fonts ?? []);
    },
    async uploadFont(id, file, name, onProgress, signal) {
      const p = need(id);
      const bad = checkFontFile(name.includes('.') ? name : `${name}.ttf`, file.size);
      if (bad) throw new ApiError(400, bad);
      const key = fontNameOf(name);
      for (let k = 1; k <= 5; k++) {
        if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
        await sleep(90);
        onProgress((file.size * k) / 5, file.size);
      }
      const style = /black|heavy/i.test(key) ? 900 : /extra\s*bold/i.test(key) ? 800 : /semi\s*bold/i.test(key) ? 600 : /bold/i.test(key) ? 700 : /medium/i.test(key) ? 500 : /light/i.test(key) ? 300 : 400;
      const italic = /italic|oblique/i.test(key);
      const family = key.replace(/[-_ ]*(regular|italic|oblique|bold|black|heavy|medium|light|semi\s*bold|extra\s*bold)+$/i, '').replace(/[-_]+/g, ' ').trim() || key;
      const font: UserFont = {
        name: key, family, style: `${style}${italic ? 'i' : ''}`, weight: style, italic, build: 'static', scripts: ['latin'], bytes: file.size,
        file: `fonts/${name}`, added: new Date().toISOString(),
      };
      p.fonts = [...(p.fonts ?? []).filter((f) => f.name !== key), font];
      fontBlobs.set(`${id}/${key}`, file);
      persist();
      events.emit({ type: 'fonts', id });
      return clone(font);
    },
    async deleteFont(id, name) {
      const p = need(id);
      await sleep(60);
      if (!(p.fonts ?? []).some((f) => f.name === name)) throw new ApiError(404, `no font ${name} in this project`);
      p.fonts = (p.fonts ?? []).filter((f) => f.name !== name);
      fontBlobs.delete(`${id}/${name}`);
      persist();
      events.emit({ type: 'fonts', id });
    },
    events,
  };

  // Dev helpers (console): simulate an AI edit written to plan.json, or reset the mock data.
  (window as unknown as Record<string, unknown>).__reelMock = {
    externalEdit(id = 'bruto-proxy') {
      const p = need(id);
      const plan = clone(p.plan);
      const at = Math.round(Math.random() * Math.max(1, p.duration - 3) * 10) / 10;
      plan.effects.push({ fx: 'backdrop-word', start: at, end: +(at + 2).toFixed(2), text: 'AI EDIT', track: 'text', enabled: true } as unknown as Clip);
      if (plan.effects[0]) plan.effects[0] = { ...plan.effects[0], _label: 'edited by file' };
      p.plan = plan;
      const rev = nextRev(p);
      p.revisions.push({ rev, at: Date.now(), summary: 'external edit', plan: clone(plan) });
      persist();
      events.emit({ type: 'project', id, plan: clone(plan), source: 'file', rev });
      return `added backdrop-word at ${at}s`;
    },
    reset() {
      localStorage.removeItem(KEY);
      location.reload();
    },
  };

  return api;
}
