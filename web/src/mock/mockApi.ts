// In-browser stand-in for the server (VITE_MOCK=1). Same Api interface; state persists in localStorage.
// Fixtures come from a real project folder (plan.json, cut.timeline.json, words_out.json, edl.json); media is
// served by the dev server from MOCK_MEDIA_DIR under /mock-media/ (see vite-mock-media.ts).
import type { Api, ConnectionState, EventChannel } from '../api/api';
import type {
  Clip, CutTimeline, ExportPreset, Job, MusicTrack, Plan, Project, ProjectSummary, RevisionInfo, ServerEvent, Word,
} from '../api/types';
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
  revisions: { rev: number; at: number; summary: string; plan: Plan }[];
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
      return new Map(arr.map((p) => [p.id, p]));
    }
  } catch {
    /* fresh */
  }
  const a = fixtureProject();
  const b = longDemo();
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
      return [...projects.values()].map((p) => ({ id: p.id, name: p.name, source: p.source, duration: p.duration, updated: p.updated }));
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
    async getProject(id) {
      await sleep(80);
      const p = need(id);
      return {
        id: p.id,
        name: p.name,
        source: p.source,
        plan: clone(p.plan),
        words: clone(p.words),
        timeline: p.timeline,
        edl: id === 'long-demo' ? null : clone(edlFixture),
        analysis: { duration: p.duration, language: 'en', video: p.source, probe: { w: 540, h: 960, fps: 30 } },
        media: { ...p.media },
        paths: { words_out: id === 'bruto-proxy' ? WORDS_PATH : 'words_out.json' },
      };
    },
    async putPlan(id, plan) {
      await sleep(120);
      const p = need(id);
      const saved = ensureIds(clone(plan));
      p.plan = saved;
      p.updated = Date.now();
      p.revisions.push({ rev: nextRev(p), at: Date.now(), summary: `${saved.effects.length} clips`, plan: saved });
      if (p.revisions.length > 50) p.revisions.shift();
      persist();
      const rev = p.revisions[p.revisions.length - 1].rev;
      events.emit({ type: 'project', id, plan: clone(saved), source: 'api', rev });
      return { plan: clone(saved), rev };
    },
    async getPlan(id) {
      await sleep(30);
      return clone(need(id).plan);
    },
    async putWords(id, words) {
      await sleep(80);
      need(id).words = clone(words);
      persist();
    },
    async history(id): Promise<RevisionInfo[]> {
      return need(id).revisions.map(({ rev, at, summary }) => ({ rev, at, summary })).reverse();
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
