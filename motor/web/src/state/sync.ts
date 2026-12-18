// Loading a project, saving (plan / words / edl, debounced, with a human summary and the revision it is based on),
// live merging of external changes ({type:"project"} events: one history entry, local undo kept), server-side
// undo / redo beyond the session stack, and unsaved edits mirrored to IndexedDB so nothing is lost on reload.
import { api } from '../api';
import { ApiError, asVersionList, CLIENT_ID, historyOf, setUnloading } from '../api/http';
import { setTabVersion, tabVersion } from '../api/tabVersion';
import type { Edl, Job, Plan, Project, ServerEvent, VersionList, Word } from '../api/types';
import * as H from '../model/history';
import { mergePlans } from '../model/merge';
import { canonical, normalizePlan, normalizeWords, planEnd, samePlan, sameWords, serializePlan } from '../model/plan';
import { DEFAULT_FPS } from '../model/time';
import { edlDuration } from '../model/edl';
import { noteEdit, restoreSummary, takeSummary } from './changeLog';
import { onReconnect } from './connection';
import { clearPending, loadPending, savePending } from './pendingEdits';
import { playback } from './playback';
import type { Doc } from './store';
import { getDoc, toast, trackJob, useEditor } from './store';
import { applyAssetEvent, feedMedia } from './media';
import { warmLocalMedia } from '../lib/mediaCache';
import { beginOpening } from './opening';

const SAVE_DELAY = 800;
let saveTimer: number | undefined;
let pendingTimer: number | undefined;
let saving: Promise<void> | null = null;
/** canonical forms of plans we sent recently: their echoes are not external changes */
const sentPlans: string[] = [];
let unsubEvents: (() => void) | null = null;
let unsubStore: (() => void) | null = null;
let loadSeq = 0;
/** plan revision the server is at as far as we know (null: never saved, undefined: unknown -> no check) */
let knownRev: number | null | undefined;
/** true while a server undo / redo / revert runs: its events are handled by the caller */
let stepping = false;

/** the edit's length: the Video pieces being edited when there are any (the cut may still be rebuilding) */
function projectDuration(p: Project, plan: Plan, edl?: Edl | null): number {
  const fps = p.timeline?.fps ?? DEFAULT_FPS;
  if (edl?.segments?.length) return Math.max(edlDuration(edl, fps), planEnd(plan), 1);
  const a = p.analysis as Record<string, unknown> | null | undefined;
  const d =
    p.timeline?.duration ??
    (typeof a?.duration_after === 'number' ? a.duration_after : undefined) ??
    (typeof a?.duration === 'number' ? a.duration : undefined);
  return Math.max(d ?? 0, planEnd(plan), 1);
}

export function normalizeEdl(raw: unknown): Edl | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.segments)) return null;
  const segments = (o.segments as Record<string, unknown>[])
    .map((s) => ({ ...s, start: Number(s.start), end: Number(s.end) }))
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start);
  return { ...(o as object), segments } as Edl;
}

/** pieces only: the server adds defaults (fps, audio) that do not change the edit */
const edlKey = (e: Edl | null) => canonical(e ? e.segments : null);
const sameEdl = (a: Edl | null, b: Edl | null) => a === b || edlKey(a) === edlKey(b);
/** edls we saved recently: their echoes are not external changes */
const sentEdls: string[] = [];
const sameDoc = (a: Doc, b: Doc) => samePlan(a.plan, b.plan) && sameWords(a.words, b.words) && sameEdl(a.edl, b.edl);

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

function docOf(p: Project): Doc {
  const { catalog } = useEditor.getState();
  return { plan: normalizePlan(p.plan, catalog), words: normalizeWords(p.words ?? []), edl: normalizeEdl(p.edl) };
}

function metaOf(p: Project) {
  const { plan: _p, words: _w, ...meta } = p;
  void _p;
  void _w;
  return meta;
}

/**
 * `version`: open that version in this tab (?version= of the URL). It is this tab's only: the project's default
 * version and every other tab, person or AI stay on theirs. Without one: the project's default version.
 */
export async function loadProject(id: string, version?: string | null) {
  const seq = ++loadSeq;
  closeProject();
  knownRev = undefined;
  stash.clear();
  // the first requests already name the version (X-Reel-Version)
  setTabVersion(id, version || null);
  useEditor.setState({ status: 'loading', error: null, projectId: id, versions: null, assets: [] });
  beginOpening(id);
  try {
    // catalog, versions and the project in parallel (one round trip instead of three in a row)
    const catalog = ensureCatalog();
    const versionsP = api().versions(id).catch(() => null);
    const projectP = api().getProject(id);
    projectP.catch(() => {});
    await catalog;
    const list = await versionsP;
    let p: Project;
    try {
      p = await projectP;
    } catch (e) {
      // a link to a version that is gone: open the default one
      if (!version || !(e instanceof ApiError) || e.status !== 404 || list?.items.some((v) => v.id === version) !== false) throw e;
      toast(`Version ${version.toUpperCase()} is not in this project anymore: opening the default one`, 'error');
      setTabVersion(id, null);
      p = await api().getProject(id);
    }
    if (seq !== loadSeq) return;
    const served = servedVersion(p, list);
    setTabVersion(id, served);
    const versions = forTab(list, served);
    const hist = historyOf(p);
    knownRev = hist ? hist.cursor : undefined;
    const doc = docOf(p);
    const fps = p.timeline?.fps ?? DEFAULT_FPS;
    const duration = projectDuration(p, doc.plan, doc.edl);
    // the cut's playback copy kept in this browser (lib/mediaCache): looked up before the player mounts, so the player
    // starts on it (no download, no switch later); a short cap so an empty or slow browser store never holds the editor
    await Promise.race([warmLocalMedia(api().mediaUrl(id, p.media?.cut ?? null)).catch(() => false), new Promise((r) => setTimeout(r, 600))]);
    if (seq !== loadSeq) return;
    playback.reset();
    playback.fps = fps;
    playback.setDuration(duration);
    useEditor.setState({
      status: 'ready',
      project: metaOf(p),
      fps,
      duration,
      history: H.createHistory(doc, 'Opened'),
      base: doc,
      selection: [],
      save: { state: 'saved', error: null, at: Date.now() },
      previewPlan: null,
      pxPerSec: Math.max(8, Math.min(120, 1100 / Math.max(5, Math.min(duration, 60)))),
      versions,
      assets: p.assets ?? [],
      serverUndoDepth: 0,
    });
    syncVersionInUrl();
    startSync(id);
    void refreshAssets(id);
    await restorePending(id, doc);
  } catch (e) {
    if (seq !== loadSeq) return;
    useEditor.setState({ status: 'error', error: (e as Error).message });
  }
}

/** Edits kept in IndexedDB that never reached the server: put them back (merged if the server moved on). */
async function restorePending(id: string, server: Doc) {
  const version = useEditor.getState().versions?.active;
  const p = await loadPending(id, version);
  if (!p) return;
  const { catalog } = useEditor.getState();
  const local: Doc = { plan: normalizePlan(p.doc.plan, catalog), words: p.doc.words, edl: normalizeEdl(p.doc.edl) };
  const base: Doc = { plan: normalizePlan(p.base.plan, catalog), words: p.base.words, edl: normalizeEdl(p.base.edl) };
  if (sameDoc(local, server)) {
    void clearPending(id, version);
    return;
  }
  const plan = samePlan(base.plan, server.plan) ? local.plan : mergePlans(base.plan, local.plan, server.plan).plan;
  const words = sameWords(local.words, base.words) ? server.words : local.words;
  const edl = sameEdl(local.edl, base.edl) ? server.edl : local.edl;
  const doc: Doc = { plan, words, edl };
  if (sameDoc(doc, server)) {
    void clearPending(id, version);
    return;
  }
  const s = useEditor.getState();
  useEditor.setState({ history: H.push(s.history, doc, 'Restored unsaved edits', { source: 'user' }) });
  restoreSummary(p.summary || 'Restored edits that were not saved');
  toast('Restored edits that had not reached the server yet', 'success');
}

// ---------- versions ----------
/** undo history per version (`project:version`), so switching back restores it */
const stash = new Map<string, { history: H.History<Doc>; base: Doc }>();

/** The version a project detail is of (servers before per-tab versions: their single active one). */
function servedVersion(p: Project, list: VersionList | null): string | null {
  const v = (p as { version?: unknown }).version;
  return typeof v === 'string' && v ? v : (list?.default ?? list?.active ?? null);
}

/** The server's version list as this tab sees it: `active` = the tab's version, `default` = the project's. */
export function forTab(list: VersionList | null, tab: string | null): VersionList | null {
  if (!list) return null;
  const def = list.default ?? list.active;
  return { ...list, default: def, active: tab && list.items.some((v) => v.id === tab) ? tab : def };
}

async function fetchVersions(id: string): Promise<VersionList | null> {
  return forTab(await api().versions(id).catch(() => useEditor.getState().versions), tabVersion(id));
}

function syncVersionInUrl() {
  const v = useEditor.getState().versions?.active;
  const u = new URL(location.href);
  if (v && u.searchParams.get('version') !== v) {
    u.searchParams.set('version', v);
    history.replaceState(null, '', u.toString());
  }
}

/** Load the tab's version (tabVersion) in place of the one open (`prevVersion`, whose undo history is kept). */
async function reloadDoc(id: string, label: string, prevVersion: string | null) {
  const s0 = useEditor.getState();
  if (prevVersion) stash.set(`${id}:${prevVersion}`, { history: s0.history, base: s0.base });
  const [p, list] = await Promise.all([api().getProject(id), api().versions(id).catch(() => s0.versions)]);
  const hist = historyOf(p);
  const doc = docOf(p);
  const target = servedVersion(p, list);
  setTabVersion(id, target);
  const versions = forTab(list, target);
  const saved = target ? stash.get(`${id}:${target}`) : undefined;
  let history: H.History<Doc>;
  if (saved && sameDoc(H.current(saved.history), doc)) history = saved.history;
  else {
    history = H.createHistory(doc, label);
    if (saved) toast('That version changed since you last had it open: its undo history starts here');
  }
  knownRev = hist ? hist.cursor : undefined;
  useEditor.setState({
    project: metaOf(p),
    versions,
    history,
    base: H.current(history),
    selection: [],
    previewPlan: null,
    assets: p.assets ?? useEditor.getState().assets,
    serverUndoDepth: 0,
  });
  syncVersionInUrl();
  await restorePending(id, doc);
}

/**
 * Open another version in this tab: save this one, then load the other (undo history kept per version). Only this
 * tab changes: the project's default version and every other tab, person or AI keep theirs.
 */
export async function switchVersion(version: string) {
  const s = useEditor.getState();
  const id = s.projectId;
  if (!id || !s.versions || s.versions.active === version || s.switchingVersion) return;
  if (!s.versions.writable) {
    toast('Switching versions needs the server update for versions', 'error');
    return;
  }
  useEditor.setState({ switchingVersion: true });
  const prev = s.versions.active;
  try {
    await flushSave();
    setTabVersion(id, version);
    const name = s.versions.items.find((v) => v.id === version)?.name ?? version;
    await reloadDoc(id, `Opened ${name}`, prev);
    toast(`Now editing ${name}`, 'success');
  } catch (e) {
    setTabVersion(id, prev);
    toast(`Could not switch version: ${(e as Error).message}`, 'error');
  } finally {
    useEditor.setState({ switchingVersion: false });
  }
}

/** Copy this tab's version under a new id and open the copy here. */
export async function duplicateAsNewVersion(name?: string) {
  const s = useEditor.getState();
  const id = s.projectId;
  if (!id || !s.versions) return;
  try {
    await flushSave();
    const cur = s.versions.items.find((v) => v.id === s.versions!.active);
    const item = await api().duplicateVersion(id, s.versions.active, name ?? `${cur?.name ?? 'Version'} (copy)`);
    useEditor.setState({ versions: await fetchVersions(id) });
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
    useEditor.setState({ versions: await fetchVersions(s.projectId) });
  } catch (e) {
    toast(`Could not rename: ${(e as Error).message}`, 'error');
  }
}

/** Make this tab's version the project default (home page, links without a version). Nobody's open version changes. */
export async function setDefaultVersion() {
  const s = useEditor.getState();
  const id = s.projectId;
  if (!id || !s.versions || s.versions.default === s.versions.active) return;
  try {
    await flushSave();
    await api().activateVersion(id, s.versions.active);
    useEditor.setState({ versions: await fetchVersions(id) });
    const name = s.versions.items.find((v) => v.id === s.versions!.active)?.name ?? s.versions.active;
    toast(`${name} opens by default now`, 'success');
  } catch (e) {
    toast(`Could not set the default version: ${(e as Error).message}`, 'error');
  }
}

export async function refreshAssets(id: string) {
  try {
    const list = await api().assets(id);
    if (useEditor.getState().projectId !== id) return;
    const known = useEditor.getState().project?.assets ?? [];
    const merged = [...list, ...known.filter((a) => !list.some((b) => b.path === a.path))];
    useEditor.setState({ assets: merged });
    feedMedia(id, merged);
  } catch {
    /* keep */
  }
}

// ---------- saving ----------
export function closeProject() {
  setTabVersion(null, null);
  window.clearTimeout(saveTimer);
  window.clearTimeout(pendingTimer);
  unsubEvents?.();
  unsubStore?.();
  unsubEvents = unsubStore = null;
  api().events.watch?.(null);
}

function isDirty(s: { history: H.History<Doc>; base: Doc }) {
  const d = H.current(s.history);
  return d.plan !== s.base.plan || d.words !== s.base.words || d.edl !== s.base.edl;
}

function startSync(id: string) {
  const offStore = useEditor.subscribe((s, prev) => {
    if (s.history === prev.history && s.base === prev.base) return;
    // Video pieces edited (or undone): the timeline is as long as the new pieces at once, not when the re-cut ends
    const edl = H.current(s.history).edl;
    if (s.history !== prev.history && edl && edl !== H.current(prev.history).edl) {
      const d = Math.max(edlDuration(edl, s.fps), planEnd(H.current(s.history).plan), 1);
      if (Math.abs(d - s.duration) > 1e-3) {
        useEditor.setState({ duration: d });
        playback.setDuration(d);
      }
    }
    if (s.history !== prev.history && s.history.index >= prev.history.index) {
      const e = s.history.entries[s.history.index];
      const before = prev.history.entries[prev.history.index];
      // same index = a coalesced gesture updated its entry: replace its label instead of adding one
      if (e && e !== before && e.source !== 'external' && e.source !== 'init') noteEdit(e.label, s.history.index === prev.history.index);
    }
    if (!isDirty(s)) {
      if (s.save.state === 'dirty') useEditor.setState({ save: { ...s.save, state: 'saved' } });
      return;
    }
    if (s.save.state !== 'saving' && s.save.state !== 'dirty') useEditor.setState({ save: { ...s.save, state: 'dirty' } });
    scheduleSave(id);
    schedulePending(id);
  });
  // this tab has the project open: its change events come with the plan, edl and words
  api().events.watch?.(id);
  unsubEvents = api().events.subscribe((e) => void onEvent(id, e));
  // back online: save what was edited meanwhile and pick up what changed on the server
  const offReconnect = onReconnect(() => {
    scheduleSave(id, 50);
    void refreshMeta(id);
  });
  // leaving / hiding the page: write the pending copy and push the save out now
  const flushNow = () => {
    if (!isDirty(useEditor.getState())) return;
    writePending(id);
    setUnloading(true);
    window.clearTimeout(saveTimer);
    void runSave(id).finally(() => setUnloading(false));
  };
  const onVis = () => document.visibilityState === 'hidden' && flushNow();
  window.addEventListener('pagehide', flushNow);
  document.addEventListener('visibilitychange', onVis);
  unsubStore = () => {
    offStore();
    offReconnect();
    window.removeEventListener('pagehide', flushNow);
    document.removeEventListener('visibilitychange', onVis);
  };
}

function scheduleSave(id: string, delay = SAVE_DELAY) {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void runSave(id), delay);
}

function schedulePending(id: string) {
  window.clearTimeout(pendingTimer);
  pendingTimer = window.setTimeout(() => writePending(id), 300);
}

function writePending(id: string) {
  const s = useEditor.getState();
  if (s.projectId !== id) return;
  const version = s.versions?.active;
  if (!isDirty(s)) {
    void clearPending(id, version);
    return;
  }
  const d = getDoc();
  void savePending(id, version, { doc: { plan: serializePlan(d.plan), words: d.words, edl: d.edl }, base: { plan: serializePlan(s.base.plan), words: s.base.words, edl: s.base.edl }, summary: '', at: Date.now() });
}

async function runSave(id: string): Promise<void> {
  if (saving) {
    await saving;
    return runSave(id);
  }
  const s = useEditor.getState();
  if (s.projectId !== id) return;
  let doc = getDoc();
  const base = s.base;
  const planChanged = doc.plan !== base.plan && !samePlan(doc.plan, base.plan);
  const wordsChanged = doc.words !== base.words && !sameWords(doc.words, base.words);
  const edlChanged = doc.edl !== base.edl && !sameEdl(doc.edl, base.edl);
  if (!planChanged && !wordsChanged && !edlChanged) {
    useEditor.setState({ base: doc, save: { state: 'saved', error: null, at: s.save.at } });
    void clearPending(id, s.versions?.active);
    return;
  }
  useEditor.setState({ save: { ...s.save, state: 'saving' } });
  const summary = takeSummary();
  saving = (async () => {
    try {
      if (planChanged) doc = await savePlanWithRetry(id, doc, base, summary);
      if (edlChanged && doc.edl) {
        sentEdls.push(edlKey(doc.edl));
        if (sentEdls.length > 8) sentEdls.shift();
        const r = await api().putEdl(id, doc.edl, { summary });
        if (r.job) {
          trackJob(r.job);
          useEditor.setState({ recutJob: r.job.id });
        }
      }
      if (wordsChanged) await api().putWords(id, doc.words, { summary });
      const now = getDoc();
      const still = now.plan !== doc.plan || now.words !== doc.words || now.edl !== doc.edl;
      useEditor.setState({ base: doc, save: { state: still ? 'dirty' : 'saved', error: null, at: Date.now() } });
      if (still) scheduleSave(id, 200);
      else void clearPending(id, useEditor.getState().versions?.active);
    } catch (e) {
      restoreSummary(summary);
      writePending(id);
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

/**
 * PUT the plan based on the revision we know. 409 = someone (the AI, another editor, a file edit) saved since:
 * merge their plan with ours (one "External change" entry) and try again.
 */
async function savePlanWithRetry(id: string, doc: Doc, base: Doc, summary: string): Promise<Doc> {
  let cur = doc;
  for (let attempt = 0; attempt < 3; attempt++) {
    const body = serializePlan(cur.plan);
    sentPlans.push(canonical(body));
    if (sentPlans.length > 8) sentPlans.shift();
    try {
      const res = await api().putPlan(id, body, { summary: summary || undefined, baseRev: knownRev });
      if (res.rev !== null) knownRev = res.rev;
      return cur;
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 409) throw e;
      const b = (e.body ?? {}) as { plan?: unknown; rev?: number | null };
      const server = b.plan ? normalizePlan(b.plan, useEditor.getState().catalog) : normalizePlan(await api().getPlan(id), useEditor.getState().catalog);
      knownRev = typeof b.rev === 'number' ? b.rev : null;
      const s = useEditor.getState();
      const live = getDoc();
      const m = mergePlans(base.plan, live.plan, server);
      cur = { ...live, plan: m.plan };
      base = { ...base, plan: server };
      if (!samePlan(m.plan, live.plan)) {
        useEditor.setState({ history: H.push(H.seal(s.history), cur, 'External change (merged before saving)', { source: 'external' }) });
        toast(m.conflicts ? `Someone else changed this project: merged (${m.conflicts} conflict(s), theirs kept)` : 'Someone else changed this project: their edit was merged with yours');
      }
      useEditor.setState({ base: { ...useEditor.getState().base, plan: server } });
    }
  }
  throw new Error('the plan kept changing on the server; will retry');
}

/** Save now (before export, switching versions, server undo). */
export async function flushSave() {
  const id = useEditor.getState().projectId;
  if (!id) return;
  window.clearTimeout(saveTimer);
  await runSave(id);
}

/** The plan revision this tab knows the server is at (its last save, or the last change event of its version). */
export function serverRev(): number | null | undefined {
  return knownRev;
}

// ---------- server-side undo / redo / restore ----------
/** Beyond the session's undo stack: walk the server's revision history (persists across reloads). */
export async function serverStep(dir: 'undo' | 'redo'): Promise<boolean> {
  const id = useEditor.getState().projectId;
  if (!id || stepping) return false;
  stepping = true;
  try {
    await flushSave();
    const r = dir === 'undo' ? await api().serverUndo(id) : await api().serverRedo(id);
    if (!r.ok) {
      toast(dir === 'undo' ? 'Nothing earlier to undo' : 'Nothing to redo');
      return false;
    }
    await adoptServerState(id, r.rev);
    if (r.job) trackJob(r.job);
    useEditor.setState((s) => ({ serverUndoDepth: Math.max(0, s.serverUndoDepth + (dir === 'undo' ? 1 : -1)) }));
    toast(dir === 'undo' ? 'Undone (saved history)' : 'Redone (saved history)');
    return true;
  } catch (e) {
    toast(`${dir === 'undo' ? 'Undo' : 'Redo'} failed: ${(e as Error).message}`, 'error');
    return false;
  } finally {
    stepping = false;
  }
}

/** Restore a saved revision as a new revision (nothing is lost; it can be undone). */
export async function restoreRevision(rev: number | string) {
  const id = useEditor.getState().projectId;
  if (!id || stepping) return;
  stepping = true;
  try {
    await flushSave();
    const r = await api().revert(id, rev);
    if (r.job) trackJob(r.job);
    const doc = await fetchDoc(id);
    knownRev = r.rev ?? knownRev;
    const s = useEditor.getState();
    useEditor.setState({ history: H.push(H.seal(s.history), doc, `Restored revision ${rev}`, { source: 'external' }), base: doc });
    toast(`Restored revision ${rev}`, 'success');
  } catch (e) {
    toast(`Could not restore: ${(e as Error).message}`, 'error');
  } finally {
    stepping = false;
  }
}

async function fetchDoc(id: string): Promise<Doc> {
  const p = await api().getProject(id);
  useEditor.setState({ project: metaOf(p) });
  const h = historyOf(p);
  if (h) knownRev = h.cursor;
  return docOf(p);
}

/** The server moved its cursor: the editor's base entry becomes that state (no new local entry). */
async function adoptServerState(id: string, rev: number | null) {
  const doc = await fetchDoc(id);
  knownRev = rev ?? knownRev;
  useEditor.setState((s) => {
    const entries = s.history.entries.slice();
    entries[s.history.index] = { ...entries[s.history.index], doc };
    return { history: { entries, index: s.history.index }, base: doc };
  });
}

// ---------- external changes ----------
function applyExternal(remote: { plan: Plan | null; words: Word[] | null; edl: Edl | null | undefined }, source: string, changed?: string, origin?: string) {
  const s = useEditor.getState();
  const cur = getDoc();
  let { plan, words, edl } = cur;
  let keptLocal = false;
  let conflicts = 0;
  if (remote.plan && !samePlan(remote.plan, s.base.plan)) {
    const m = mergePlans(s.base.plan, cur.plan, remote.plan);
    plan = m.plan;
    keptLocal = m.keptLocal;
    conflicts = m.conflicts;
  }
  if (remote.words && !sameWords(remote.words, s.base.words)) {
    const localEdited = !sameWords(cur.words, s.base.words);
    words = localEdited ? cur.words : remote.words;
    keptLocal ||= localEdited;
  }
  if (remote.edl !== undefined && !sameEdl(remote.edl, s.base.edl)) {
    const localEdited = !sameEdl(cur.edl, s.base.edl);
    edl = localEdited ? cur.edl : remote.edl;
    keptLocal ||= localEdited;
  }
  const base: Doc = { plan: remote.plan ?? s.base.plan, words: remote.words ?? s.base.words, edl: remote.edl !== undefined ? remote.edl : s.base.edl };
  if (samePlan(plan, cur.plan) && sameWords(words, cur.words) && sameEdl(edl, cur.edl)) {
    useEditor.setState({ base });
    return;
  }
  const doc: Doc = { plan, words, edl };
  const planChanged = !samePlan(plan, cur.plan);
  const label =
    !planChanged && changed === 'words'
      ? 'Transcript timing updated by the server'
      : !planChanged && (changed === 'edl' || changed === 'timeline')
        ? 'Cut updated by the server'
        : externalLabel(source, origin);
  const history = H.push(H.seal(s.history), doc, label, { source: 'external' });
  const ids = new Set(plan.effects.map((c) => c.id));
  useEditor.setState({ history, base: keptLocal ? base : doc, selection: s.selection.filter((x) => ids.has(x) || x.includes(':')) });
  if (keptLocal) toast(conflicts ? `External change merged (${conflicts} conflict(s), theirs kept)` : 'External change merged with your edits');
  else toast(label);
}

/**
 * The transcript grew (the server is still decoding the voice): not an edit, so no history entry and no toast. Every
 * snapshot whose words were the server's take the new list; one where the user corrected words keeps them and gets
 * only the words after them, so undo never loses the transcript and never undoes the user's fixes.
 */
function adoptTranscript(remote: Word[]) {
  const s = useEditor.getState();
  const old = s.base.words;
  if (sameWords(remote, old)) return;
  const entries = s.history.entries.map((e) => ({ ...e, doc: { ...e.doc, words: grownTranscript(e.doc.words, old, remote) } }));
  useEditor.setState({ history: { entries, index: s.history.index }, base: { ...s.base, words: remote } });
}

/** One snapshot's words once the transcript grew from `old` to `remote`: the server's list where they were the
 *  server's, else the user's corrected words with only the newer ones after them. */
export function grownTranscript(words: Word[], old: Word[], remote: Word[]): Word[] {
  if (words === old || sameWords(words, old)) return remote;
  const end = words.reduce((m, x) => Math.max(m, x.e), -1);
  const more = remote.filter((x) => x.s >= end - 1e-3);
  return more.length ? [...words, ...more] : words;
}

/**
 * Does a project event's plan belong to the version open in this tab? An event names the version whose plan (and
 * plan revision) it carries; older servers name none (their single active version).
 */
export function eventIsForVersion(ev: { version?: string }, tab: string | null | undefined): boolean {
  return !ev.version || !tab || ev.version === tab;
}

/** Is a project event the server's echo of a save made by this editor tab? */
export function isOwnEcho(ev: { client?: string }): boolean {
  return !!ev.client && ev.client === CLIENT_ID;
}

/** Who made an outside change, for its history entry and toast. */
export function externalLabel(source: string, origin?: string): string {
  if (source === 'file') return 'Change from a file edit (AI or another app)';
  if (origin === 'editor') return 'Change from another editor window';
  if (origin === 'mcp') return 'Change from the AI (MCP)';
  if (origin === 'cli') return 'Change from the reel command line';
  return source === 'api' ? 'Change from the AI / API' : `External change (${source})`;
}

async function onEvent(id: string, e: ServerEvent) {
  if (e.type === 'job') {
    const job = (e as { job: Job }).job;
    if (!job?.id) return;
    trackJob(job);
    if (job.state === 'done' && (job.project === id || !job.project)) void onJobDone(id, job);
    return;
  }
  if (e.type === 'assets' && (e as { id?: string }).id === id) return applyAssetEvent(id, e as { path?: unknown; media?: unknown });
  if (e.type !== 'project' || (e as { id?: string }).id !== id) return;
  const ev = e as { plan?: unknown; words?: unknown; edl?: unknown; source?: string; changed?: string; rev?: number | null; version?: string; versions?: unknown; client?: string; origin?: string };
  const st = useEditor.getState();
  if (st.switchingVersion || stepping) return; // our own switch / undo: the caller reloads the state itself
  const tab = st.versions?.active ?? null;
  // renamed / created / deleted / new default / new final: refresh the list (this tab stays on its version)
  if (ev.versions) {
    const list = asVersionList(ev.versions, true);
    if (list && tab && !list.items.some((v) => v.id === tab)) {
      // this tab's version was deleted elsewhere: open the default one
      useEditor.setState({ switchingVersion: true });
      try {
        setTabVersion(id, null);
        await reloadDoc(id, 'Version deleted elsewhere', null);
        toast(`The version open here was deleted elsewhere: now editing ${activeVersionNameOf(useEditor.getState().versions)}`, 'error');
      } finally {
        useEditor.setState({ switchingVersion: false });
      }
      return;
    }
    if (list) useEditor.setState({ versions: forTab(list, tab) });
    if (ev.changed === 'versions') return;
  }
  // the plan and plan revision of an event are its version's: another version's edit changes nothing here but what
  // every version shares (the cut pieces, the words, the media)
  const mine = eventIsForVersion(ev, tab);
  // media / cut changes (new preview, re-cut, new project files): refresh the project metadata
  if (ev.changed && ['media', 'timeline', 'edl', 'created'].includes(ev.changed)) void refreshMeta(id);
  const { catalog } = useEditor.getState();
  let remotePlan: Plan | null = null;
  // an event older than a revision we already saved on top of would roll our save back in the editor
  const stale = mine && typeof ev.rev === 'number' && typeof knownRev === 'number' && ev.rev <= knownRev;
  if (mine && typeof ev.rev === 'number' && !stale) knownRev = ev.rev;
  // the echo of this tab's own save (the server may have normalised it - snapped piece edges, filled-in fps - so
  // comparing contents is not enough): never an outside change
  if (isOwnEcho(ev)) return;
  if (ev.changed === 'words' && ev.origin === 'transcribe' && Array.isArray(ev.words)) return adoptTranscript(normalizeWords(ev.words));
  if (mine && ev.plan && !stale) {
    const raw = serializePlan(normalizePlan(ev.plan, catalog));
    if (!sentPlans.includes(canonical(raw))) remotePlan = normalizePlan(ev.plan, catalog); // not an echo of our save
  }
  const remoteWords = ev.words ? normalizeWords(ev.words) : null;
  const evEdl = ev.edl !== undefined ? normalizeEdl(ev.edl) : undefined;
  const remoteEdl = evEdl !== undefined && evEdl !== null && sentEdls.includes(edlKey(evEdl)) ? undefined : evEdl; // our own save
  if (!remotePlan && !remoteWords && remoteEdl === undefined) return;
  applyExternal({ plan: remotePlan, words: remoteWords, edl: remoteEdl }, ev.source ?? 'file', ev.changed, ev.origin);
}

function activeVersionNameOf(v: VersionList | null): string {
  return v?.items.find((x) => x.id === v.active)?.name ?? 'the default version';
}

async function refreshMeta(id: string) {
  try {
    const p = await api().getProject(id);
    if (useEditor.getState().projectId !== id) return;
    // a re-cut can change the length: take the project's own duration
    const duration = projectDuration(p, getDoc().plan, getDoc().edl);
    useEditor.setState({ project: metaOf(p), duration });
    playback.setDuration(duration);
    void refreshAssets(id);
  } catch {
    /* keep the old metadata */
  }
}

async function onJobDone(id: string, job: Job) {
  if (job.kind === 'preview' || job.kind === 'render' || job.kind === 'cut' || job.kind === 'scan' || job.kind === 'transcribe') {
    await refreshMeta(id);
    // a draft of another version (another tab or person) is not this tab's to show
    const other = !!job.version && !!useEditor.getState().versions && job.version !== useEditor.getState().versions!.active;
    if (job.kind === 'preview' && !other) {
      // the user asked for it: show it (the player menu switches back to the live edit)
      useEditor.setState({ previewSource: 'preview' });
      toast('Draft render ready: the player shows it now', 'success');
    }
    if (job.kind === 'cut' && useEditor.getState().recutJob === job.id) {
      useEditor.setState({ recutJob: null });
      toast('The cut is up to date', 'success');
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
        if (nj.state === 'done' && pid) void onJobDone(pid, nj);
      } catch {
        /* ignore */
      }
    }
  }, 1500);
  return () => window.clearInterval(timer);
}
