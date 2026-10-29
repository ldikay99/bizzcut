// Wires the soundtrack player to the editor: the plan (every edit asks the server for its stem, debounced; the
// instant layer covers the wait), the playback clock, the volume control and the server's `soundtrack` events.
// Nothing here blocks the UI: requests and decoding are async, the indicator only shows that a newer stem is coming.
import { create } from 'zustand';
import { api } from '../../api';
import { versionHeader } from '../../api/tabVersion';
import type { Plan } from '../../api/types';
import { trackForFx } from '../../model/tracks';
import { usePlayerUi } from '../../components/player/playerUi';
import { playback } from '../../state/playback';
import { commitPlan, undo } from '../../state/actions';
import { selectPlan, useEditor } from '../../state/store';
import type { SoundEvent } from './events';
import { sameEvents, soundEvents } from './events';
import { SoundtrackPlayer, type VoiceMode } from './player';
import { bedGains, type StemManifest } from './sync';

const DEBOUNCE_MS = 200;

export interface SoundtrackUi {
  /** idle: nothing asked yet / no cut; building: a newer stem is being made (the previous one plays) */
  state: 'idle' | 'building' | 'ready' | 'error';
  /** the plan's sound effects are played by the instant layer (the stem has them elsewhere) */
  live: boolean;
  error: string | null;
}

export const useSoundtrackUi = create<SoundtrackUi>(() => ({ state: 'idle', live: false, error: null }));

export const soundtrack = new SoundtrackPlayer(playback);

/** latency of the last edits, ms: edit -> stem ready on the server -> stem playing (the roadmap numbers) */
export const latency: { edit: number; requested: number; ready: number; audible: number; history: { ready: number; audible: number; build: number | null }[] } = {
  edit: 0,
  requested: 0,
  ready: 0,
  audible: 0,
  history: [],
};

let projectId: string | null = null;
let wantKey: string | null = null;
let seq = 0;
let timer: number | undefined;
let lastPlan: Plan | null = null;
let events: SoundEvent[] = [];
let lastBuild: number | null = null;

const enc = encodeURIComponent;
const url = (path: string) => (projectId ? api().mediaUrl(projectId, path) : null);

function catalogTrack(fx: string): string {
  return trackForFx(fx, useEditor.getState().catalog);
}

/** what the instant layer plays and how the beds differ from the stem: immediate, on every plan change */
function refreshLive(plan: Plan) {
  const man = soundtrack.manifest;
  const ev = soundEvents(plan, catalogTrack);
  if (!sameEvents(ev, events)) events = ev;
  const stale = !man || !sameEvents(events, man.events);
  soundtrack.setEvents(events, stale && events.length > 0);
  soundtrack.setBeds(bedGains(plan, man));
  if (useSoundtrackUi.getState().live !== stale) useSoundtrackUi.setState({ live: stale });
}

async function request() {
  const s = useEditor.getState();
  const id = s.projectId;
  if (!id || s.status !== 'ready') return;
  const plan = selectPlan(s);
  const my = ++seq;
  latency.requested = performance.now();
  try {
    const target = url(`/api/projects/${enc(id)}/soundtrack`);
    if (!target) return;
    // the tab's version: its own build queue on the server (other versions' players never cancel it)
    const r = await fetch(target, { method: 'POST', headers: { 'Content-Type': 'application/json', ...versionHeader(target) }, body: JSON.stringify({ plan }) });
    const st = (await r.json().catch(() => ({}))) as { key?: string; state?: string; url?: string; error?: string };
    if (my !== seq || id !== projectId) return;
    if (!r.ok) return useSoundtrackUi.setState({ state: 'error', error: st.error ?? `HTTP ${r.status}` });
    wantKey = st.key ?? null;
    if (st.state === 'ready' && st.url) await load(st.url);
    else if (st.state === 'no-cut') useSoundtrackUi.setState({ state: 'idle' });
    else useSoundtrackUi.setState({ state: 'building', error: null });
  } catch (e) {
    if (my === seq) useSoundtrackUi.setState({ state: 'error', error: (e as Error).message });
  }
}

async function load(manifestUrl: string) {
  const u = url(manifestUrl);
  if (!u) return;
  const key = wantKey;
  latency.ready = performance.now();
  try {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const man = (await r.json()) as StemManifest;
    if (key !== wantKey) return;
    await soundtrack.setManifest(man, u);
    if (key !== wantKey) return;
    latency.audible = performance.now();
    latency.history.push({ ready: Math.round(latency.ready - latency.edit), audible: Math.round(latency.audible - latency.edit), build: lastBuild });
    if (latency.history.length > 30) latency.history.shift();
    useSoundtrackUi.setState({ state: 'ready', error: null });
    if (lastPlan) refreshLive(lastPlan);
  } catch (e) {
    useSoundtrackUi.setState({ state: 'error', error: (e as Error).message });
  }
}

function schedule() {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void request(), DEBOUNCE_MS);
}

/** the player's voice source: the cut (curve), the source through the edited pieces (average gain), a draft (unity) */
export function setVoiceMode(mode: VoiceMode) {
  soundtrack.setMode(mode);
}

/** Start following the editor (once per page); returns a stop function. */
export function startSoundtrack(): () => void {
  const offs: (() => void)[] = [];
  soundtrack.urlOf = (file) => api().mediaUrl('', `/api/soundtrack/bank/${file}`) ?? file;
  soundtrack.bankLoader = async (sounds) => {
    const u = api().mediaUrl('', '/api/soundtrack/bank');
    if (!u) return {};
    const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sounds }) });
    if (!r.ok) throw new Error(`bank ${r.status}`);
    return ((await r.json()) as { index: Record<string, { file: string; moment: number; frames: number }> }).index;
  };
  // the context starts inside the gesture that starts playback (click, Space, J/K/L)
  let raf = 0;
  const loop = () => {
    soundtrack.tick();
    raf = playback.playing ? requestAnimationFrame(loop) : 0;
  };
  offs.push(
    playback.onState((st) => {
      if (st.playing) {
        soundtrack.ensure();
        soundtrack.routeVideo();
        if (!raf) raf = requestAnimationFrame(loop);
      } else soundtrack.tick();
    }),
  );
  let lastT = playback.time;
  offs.push(
    playback.onTime((t) => {
      if (!playback.playing && Math.abs(t - lastT) > 1e-4) soundtrack.scrub(t);
      lastT = t;
    }),
  );
  const vol = () => {
    const { volume, muted } = usePlayerUi.getState();
    soundtrack.setVolume(volume, muted);
  };
  vol();
  offs.push(usePlayerUi.subscribe((s, p) => (s.volume !== p.volume || s.muted !== p.muted) && vol()));
  const onProject = (s = useEditor.getState()) => {
    if (s.projectId !== projectId) {
      projectId = s.projectId;
      wantKey = null;
      events = [];
      lastPlan = null;
      void soundtrack.setManifest(null, null);
      useSoundtrackUi.setState({ state: 'idle', live: false, error: null });
    }
    if (!projectId || s.status !== 'ready') return;
    const plan = selectPlan(s);
    if (plan === lastPlan) return;
    lastPlan = plan;
    latency.edit = performance.now();
    refreshLive(plan);
    schedule();
  };
  onProject();
  offs.push(useEditor.subscribe((s, p) => (s.projectId !== p.projectId || s.status !== p.status || selectPlan(s) !== selectPlan(p)) && onProject(s)));
  offs.push(
    api().events.subscribe((e) => {
      if (e.type === 'soundtrack' && e.project === projectId) {
        if (e.key === wantKey && e.state === 'ready' && typeof e.url === 'string') {
          lastBuild = typeof e.ms === 'number' ? e.ms : null;
          void load(e.url);
        } else if (e.key === wantKey && e.state === 'error') useSoundtrackUi.setState({ state: 'error', error: String(e.error ?? 'soundtrack failed') });
      }
      // a rebuilt cut changes the voice under the music: ask again (the server is already making it)
      if (e.type === 'project' && e.id === projectId && ['timeline', 'media'].includes(String((e as { changed?: string }).changed))) schedule();
    }),
  );
  (window as unknown as { __rsSoundtrack?: unknown }).__rsSoundtrack = {
    player: soundtrack,
    latency,
    ui: () => useSoundtrackUi.getState(),
    request: () => request(),
    events: () => events,
    playback,
    /** an edit like the editor makes (one undo step): the parity / latency tool moves clips with it */
    edit: (fn: (p: Plan) => Plan, label = 'soundtrack check') => commitPlan(fn, label),
    undo: () => undo(),
  };
  return () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(raf);
    offs.forEach((f) => f());
  };
}
