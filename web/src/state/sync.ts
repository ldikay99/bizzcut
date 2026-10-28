// Loading a project, autosave (PUT /plan, PUT /words, debounced) and live merging of external changes
// pushed by the server ({type:"project"}) - an external change becomes one history entry, local undo
// history is kept.
import { api } from '../api';
import { asVersionList } from '../api/http';
import { onReconnect } from './connection';
import type { Job, Plan, Project, ServerEvent, Word } from '../api/types';
import * as H from '../model/history';
import { mergePlans } from '../model/merge';
import { canonical, normalizePlan, normalizeWords, planEnd, samePlan, sameWords, serializePlan } from '../model/plan';
import { DEFAULT_FPS } from '../model/time';
import { playback } from './playback';
import type { Doc } from './store';
import { getDoc, toast, trackJob, useEditor } from './store';

const SAVE_DELAY = 800;
let saveTimer: number | undefined;
let saving: Promise<void> | null = null;
/** canonical forms of plans we sent recently: their echoes are not external changes */
const sentPlans: string[] = [];
let unsubEvents: (() => void) | null = null;
let unsubStore: (() => void) | null = null;
let loadSeq = 0;
/** highest server revision we know the plan has reached (from saves and events); older plan events are stale */
let knownRev = -1;

function projectDuration(p: Project, plan: Plan): number {
  const a = p.analysis as Record<string, unknown> | null | undefined;
  const d =
    p.timeline?.duration ??
    (typeof a?.duration_after === 'number' ? a.duration_after : undefined) ??
    (typeof a?.duration === 'number' ? a.duration : undefined);
  return Math.max(d ?? 0, planEnd(plan), 1);
}

export async function ensureCatalog() {
  const s = useEditor.getState();
  if (s.effects.length) return;
  const cat = await api().catalog();
  useEditor.setState({
    effects: cat.effects,
    templates: cat.templates ?? [],
    catalog: new Map(cat.effects.map((e) => [e.name, e])),
  });
}

/** `version`: open that version (it becomes the active one on the server). */
export async function loadProject(id: string, version?: string | null) {
  const seq = ++loadSeq;
  closeProject();
  knownRev = -1;
  stash.clear();
  useEditor.setState({ status: 'loading', error: null, projectId: id, versions: null, assets: [] });
  try {
    await ensureCatalog();
    let versions = await api().versions(id).catch(() => null);
    if (version && versions && versions.active !== version && versions.items.some((v) => v.id === version)) {
      if (versions.writable) {
        await api().activateVersion(id, version);
        versions = { ...versions, active: version };
      } else toast('This server cannot switch versions yet: opening the active one', 'error');
    }
    const p = await api().getProject(id);
    if (seq !== loadSeq) return;
    const { catalog } = useEditor.getState();
    const plan = normalizePlan(p.plan, catalog);
    const words = normalizeWords(p.words ?? []);
    const doc: Doc = { plan, words };
    const { plan: _p, words: _w, ...meta } = p;
    void _p;
    void _w;
    const fps = p.timeline?.fps ?? DEFAULT_FPS;
    const duration = projectDuration(p, plan);
    playback.reset();
    playback.fps = fps;
    playback.setDuration(duration);
    // ids/lanes assigned by normalisation are deterministic and get written with the next edit
    useEditor.setState({
      status: 'ready',
      project: meta,
      fps,
      duration,
      history: H.createHistory(doc),
      base: doc,
      selection: [],
      save: { state: 'saved', error: null, at: Date.now() },
      previewPlan: null,
      pxPerSec: Math.max(8, Math.min(120, 1100 / Math.max(5, Math.min(duration, 60)))),
      versions,
      assets: p.assets ?? [],
    });
    syncVersionInUrl();
    startSync(id);
    void refreshAssets(id);
  } catch (e) {
    if (seq !== loadSeq) return;
    useEditor.setState({ status: 'error', error: (e as Error).message });
  }
}

// ---------- versions ----------
/** undo history per version (`project:version`), so switching back restores it */
const stash = new Map<string, { history: H.History<Doc>; base: Doc }>();

function syncVersionInUrl() {
  const v = useEditor.getState().versions?.active;
  const u = new URL(location.href);
  if (v && u.searchParams.get('version') !== v) {
    u.searchParams.set('version', v);
    history.replaceState(null, '', u.toString());
  }
}

async function reloadDoc(id: string, label: string, prevVersion: string | null) {
  const s0 = useEditor.getState();
  if (prevVersion) stash.set(`${id}:${prevVersion}`, { history: s0.history, base: s0.base });
  const [p, versions] = await Promise.all([api().getProject(id), api().versions(id).catch(() => s0.versions)]);
  const { catalog } = useEditor.getState();
  const doc: Doc = { plan: normalizePlan(p.plan, catalog), words: normalizeWords(p.words ?? []) };
  const { plan: _p, words: _w, ...meta } = p;
  void _p;
  void _w;
  const target = versions?.active ?? null;
  const saved = target ? stash.get(`${id}:${target}`) : undefined;
  let history: H.History<Doc>;
  if (saved && samePlan(H.current(saved.history).plan, doc.plan)) history = saved.history;
  else {
    history = H.createHistory(doc, label);
    if (saved) toast('That version changed since you last had it open: its undo history starts here');
  }
  const cur = H.current(history);
  knownRev = -1;
  useEditor.setState({ project: meta, versions, history, base: cur, selection: [], previewPlan: null, assets: p.assets ?? useEditor.getState().assets });
  syncVersionInUrl();
}

/** Switch the active version: save this one, activate the other, reload (undo history kept per version). */
export async function switchVersion(version: string) {
  const s = useEditor.getState();
  const id = s.projectId;
  if (!id || !s.versions || s.versions.active === version || s.switchingVersion) return;
  if (!s.versions.writable) {
    toast('Switching versions needs the server update for versions', 'error');
    return;
  }
  useEditor.setState({ switchingVersion: true });
  try {
    await flushSave();
    const prev = s.versions.active;
    await api().activateVersion(id, version);
    const name = s.versions.items.find((v) => v.id === version)?.name ?? version;
    await reloadDoc(id, `Open ${name}`, prev);
    toast(`Now editing ${name}`, 'success');
  } catch (e) {
    toast(`Could not switch version: ${(e as Error).message}`, 'error');
  } finally {
    useEditor.setState({ switchingVersion: false });
  }
}

/** Copy the active version under a new id and switch to it. */
export async function duplicateAsNewVersion(name?: string) {
  const s = useEditor.getState();
  const id = s.projectId;
  if (!id || !s.versions) return;
  try {
    await flushSave();
    const cur = s.versions.items.find((v) => v.id === s.versions!.active);
    const item = await api().duplicateVersion(id, s.versions.active, name ?? `${cur?.name ?? 'Version'} (copy)`);
    const versions = await api().versions(id);
    useEditor.setState({ versions });
    if (item?.id) await switchVersion(item.id);
  } catch (e) {
    toast(`Could not duplicate: ${(e as Error).message}`, 'error');
  }
}

export async function renameActiveVersion(name: string) {
  const s = useEditor.getState();
  if (!s.projectId || !s.versions) return;
  try {
    await api().renameVersion(s.projectId, s.versions.active, name);
    useEditor.setState({ versions: await api().versions(s.projectId) });
  } catch (e) {
    toast(`Could not rename: ${(e as Error).message}`, 'error');
  }
}

export async function refreshAssets(id: string) {
  try {
    const list = await api().assets(id);
    if (useEditor.getState().projectId !== id) return;
    const known = useEditor.getState().project?.assets ?? [];
    const merged = [...list, ...known.filter((a) => !list.some((b) => b.path === a.path))];
    useEditor.setState({ assets: merged });
  } catch {
    /* keep */
  }
}

export function closeProject() {
  window.clearTimeout(saveTimer);
  unsubEvents?.();
  unsubStore?.();
  unsubEvents = unsubStore = null;
}

function startSync(id: string) {
  unsubStore = useEditor.subscribe((s, prev) => {
    if (s.history === prev.history && s.base === prev.base) return;
    const doc = s.history.entries[s.history.index].doc;
    const dirty = doc.plan !== s.base.plan || doc.words !== s.base.words;
    if (!dirty) {
      if (s.save.state === 'dirty') useEditor.setState({ save: { ...s.save, state: 'saved' } });
      return;
    }
    if (s.save.state !== 'saving' && s.save.state !== 'dirty') useEditor.setState({ save: { ...s.save, state: 'dirty' } });
    scheduleSave(id);
  });
  unsubEvents = api().events.subscribe((e) => onEvent(id, e));
  // back online: save what was edited meanwhile and pick up what changed on the server
  const offReconnect = onReconnect(() => {
    scheduleSave(id, 50);
    void refreshMeta(id);
  });
  const prevUnsub = unsubStore;
  unsubStore = () => {
    prevUnsub?.();
    offReconnect();
  };
}

function scheduleSave(id: string, delay = SAVE_DELAY) {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void runSave(id), delay);
}

async function runSave(id: string): Promise<void> {
  if (saving) {
    await saving;
    return runSave(id);
  }
  const s = useEditor.getState();
  if (s.projectId !== id) return;
  let doc = getDoc();
  let base = s.base;
  const planChanged = doc.plan !== base.plan && !samePlan(doc.plan, base.plan);
  const wordsChanged = doc.words !== base.words && !sameWords(doc.words, base.words);
  if (!planChanged && !wordsChanged) {
    useEditor.setState({ base: doc, save: { state: 'saved', error: null, at: s.save.at } });
    return;
  }
  useEditor.setState({ save: { ...s.save, state: 'saving' } });
  saving = (async () => {
    try {
      if (planChanged) {
        // the server has no base-revision check: if plan.json changed since our base (an AI edit whose event
        // has not arrived yet), merge it in first so the save does not overwrite it
        const merged = await mergeBeforeSave(id, base);
        if (merged) ({ doc, base } = merged);
        const body = serializePlan(doc.plan);
        sentPlans.push(canonical(body));
        if (sentPlans.length > 8) sentPlans.shift();
        const res = await api().putPlan(id, body);
        if (res.rev !== null) knownRev = Math.max(knownRev, res.rev);
      }
      if (wordsChanged) await api().putWords(id, doc.words);
      const now = getDoc();
      const still = now.plan !== doc.plan || now.words !== doc.words;
      useEditor.setState({ base: doc, save: { state: still ? 'dirty' : 'saved', error: null, at: Date.now() } });
      if (still) scheduleSave(id, 200);
    } catch (e) {
      useEditor.setState((st) => ({ save: { ...st.save, state: 'error', error: (e as Error).message } }));
      scheduleSave(id, 5000); // retry
    }
  })();
  try {
    await saving;
  } finally {
    saving = null;
  }
}

async function mergeBeforeSave(id: string, base: Doc): Promise<{ doc: Doc; base: Doc } | null> {
  let server: Plan;
  try {
    server = normalizePlan(await api().getPlan(id), useEditor.getState().catalog);
  } catch {
    return null; // cannot check: save as before
  }
  if (samePlan(server, base.plan) || sentPlans.includes(canonical(serializePlan(server)))) return null;
  const s = useEditor.getState();
  const cur = getDoc(); // the user may have kept editing while we fetched
  const m = mergePlans(base.plan, cur.plan, server);
  const doc: Doc = { ...cur, plan: m.plan };
  const history = H.push(H.seal(s.history), doc, 'External change (file)', { source: 'external' });
  useEditor.setState({ history, base: { ...base, plan: server } });
  toast(m.conflicts ? `External change merged before saving (${m.conflicts} conflict(s), theirs kept)` : 'External change merged before saving');
  return { doc, base: { ...base, plan: server } };
}

/** Save now (before preview/export). */
export async function flushSave() {
  const id = useEditor.getState().projectId;
  if (!id) return;
  window.clearTimeout(saveTimer);
  await runSave(id);
}

function applyExternal(remotePlan: Plan | null, remoteWords: Word[] | null, source: string) {
  const s = useEditor.getState();
  const cur = getDoc();
  let plan = cur.plan;
  let words = cur.words;
  let keptLocal = false;
  let conflicts = 0;
  if (remotePlan && !samePlan(remotePlan, s.base.plan)) {
    const m = mergePlans(s.base.plan, cur.plan, remotePlan);
    plan = m.plan;
    keptLocal = m.keptLocal;
    conflicts = m.conflicts;
  }
  if (remoteWords && !sameWords(remoteWords, s.base.words)) {
    const localWordsEdited = !sameWords(cur.words, s.base.words);
    words = localWordsEdited ? cur.words : remoteWords;
    keptLocal ||= localWordsEdited;
  }
  const base: Doc = { plan: remotePlan ?? s.base.plan, words: remoteWords ?? s.base.words };
  if ((plan === cur.plan || samePlan(plan, cur.plan)) && (words === cur.words || sameWords(words, cur.words))) {
    useEditor.setState({ base });
    return;
  }
  const doc: Doc = { plan, words };
  const history = H.push(H.seal(s.history), doc, `External change (${source})`, { source: 'external' });
  const ids = new Set(plan.effects.map((c) => c.id));
  useEditor.setState({ history, base: keptLocal ? base : doc, selection: s.selection.filter((x) => ids.has(x)) });
  if (keptLocal) toast(conflicts ? `External change merged (${conflicts} conflict(s), theirs kept)` : 'External change merged with your edits');
  else toast(`Project updated (${source})`);
}

async function onEvent(id: string, e: ServerEvent) {
  if (e.type === 'job') {
    const job = (e as { job: Job }).job;
    if (!job?.id) return;
    trackJob(job);
    if (job.state === 'done' && (job.project === id || !job.project)) onJobDone(id, job);
    return;
  }
  if (e.type !== 'project' || (e as { id?: string }).id !== id) return;
  const ev = e as { plan?: unknown; words?: unknown; source?: string; changed?: string; rev?: number | null; version?: string; versions?: unknown };
  const st = useEditor.getState();
  if (st.switchingVersion) return; // our own switch: the editor reloads the new plan itself
  // renamed / created / deleted / new final: refresh the list (an active change is handled below)
  if (ev.versions && (!ev.version || ev.version === st.versions?.active)) {
    const list = asVersionList(ev.versions, true);
    if (list) useEditor.setState({ versions: list });
    if (ev.changed === 'versions') return;
  }
  if (ev.version && st.versions && ev.version !== st.versions.active) {
    // another editor / the AI switched versions: follow it
    const prev = st.versions?.active ?? null;
    useEditor.setState({ switchingVersion: true });
    try {
      await reloadDoc(id, 'Version switched elsewhere', prev);
      toast(`Switched to ${useEditor.getState().versions?.items.find((v) => v.id === useEditor.getState().versions?.active)?.name ?? 'another version'} (changed elsewhere)`);
    } finally {
      useEditor.setState({ switchingVersion: false });
    }
    return;
  }
  // media / cut changes (new preview, re-cut, new project files): refresh the project metadata
  if (ev.changed && ['media', 'timeline', 'edl', 'created'].includes(ev.changed)) void refreshMeta(id);
  const { catalog } = useEditor.getState();
  let remotePlan: Plan | null = null;
  let remoteWords: Word[] | null = null;
  // an event older than a revision we already saved on top of would roll our save back in the editor
  const stale = typeof ev.rev === 'number' && ev.rev <= knownRev;
  if (typeof ev.rev === 'number') knownRev = Math.max(knownRev, ev.rev);
  if (ev.plan && !stale) {
    const raw = serializePlan(normalizePlan(ev.plan, catalog));
    // echo of our own save (words may still have changed)
    if (!sentPlans.includes(canonical(raw))) remotePlan = normalizePlan(ev.plan, catalog);
  }
  if (ev.words) remoteWords = normalizeWords(ev.words);
  if (!remotePlan && !remoteWords && ev.plan) return;
  if (!remotePlan && !remoteWords) {
    // the event carries no document (e.g. edl/words changed): refetch
    try {
      const p = await api().getProject(id);
      remotePlan = normalizePlan(p.plan, catalog);
      remoteWords = normalizeWords(p.words ?? []);
      const { plan: _p, words: _w, ...meta } = p;
      void _p;
      void _w;
      useEditor.setState({ project: meta, duration: Math.max(useEditor.getState().duration, projectDuration(p, remotePlan)) });
    } catch {
      return;
    }
  }
  applyExternal(remotePlan, remoteWords, ev.source ?? 'file');
}

async function refreshMeta(id: string) {
  try {
    const p = await api().getProject(id);
    if (useEditor.getState().projectId !== id) return;
    const { plan: _p, words: _w, ...meta } = p;
    void _p;
    void _w;
    // a re-cut can change the length: take the project's own duration
    const duration = projectDuration(p, getDoc().plan);
    useEditor.setState({ project: meta, duration });
    playback.setDuration(duration);
    void refreshAssets(id);
  } catch {
    /* keep the old metadata */
  }
}

async function onJobDone(id: string, job: Job) {
  if (job.kind === 'preview' || job.kind === 'render' || job.kind === 'cut') {
    try {
      const p = await api().getProject(id);
      const { plan: _p, words: _w, ...meta } = p;
      void _p;
      void _w;
      useEditor.setState({ project: meta });
      if (job.kind === 'preview') toast('Preview ready', 'success');
    } catch {
      /* keep the old media */
    }
  }
}

/** Fallback when the socket is down: poll active jobs. */
export function startJobPolling(): () => void {
  const timer = window.setInterval(async () => {
    if (api().events.state() === 'open') return;
    const jobs = Object.values(useEditor.getState().jobs).filter((j) => j.state === 'queued' || j.state === 'running');
    for (const j of jobs) {
      try {
        const nj = await api().job(j.id);
        trackJob(nj);
        const pid = useEditor.getState().projectId;
        if (nj.state === 'done' && pid) onJobDone(pid, nj);
      } catch {
        /* ignore */
      }
    }
  }, 1500);
  return () => window.clearInterval(timer);
}
