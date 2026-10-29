// Editor commands. Each user edit is one history entry; gestures pass a coalesce key so a whole drag or slider
// movement becomes a single entry.
import { api } from '../api';
import type { Clip, EffectSpec, ParamValue, Plan, Template, TrackId, Word } from '../api/types';
import * as H from '../model/history';
import * as ops from '../model/ops';
import { clipName, normalizePlan, normalizeWords } from '../model/plan';
import { TRACK_BY_ID, kindOf, trackDef, trackForFx } from '../model/tracks';
import { addRow, rowById } from '../model/rows';
import { quantize, r4 } from '../model/time';
import { playback } from './playback';
import type { Doc } from './store';
import { getDoc, toast, trackJob, useEditor } from './store';
import { withNewClipDefaults } from '../model/newClip';
import { flushSave, serverStep } from './sync';
import { noteEdit } from './changeLog';
import { splitPieceAtPlayhead } from './pieces';
import { deleteSelection, splitItemsAt } from './selection';

export { trackJob };

export interface CommitOptions {
  coalesce?: string;
  source?: H.EntrySource;
  select?: string[];
}

export function opsCtx(): ops.OpsContext {
  const s = useEditor.getState();
  return { catalog: s.catalog, duration: s.duration, fps: s.fps };
}

/** Apply a change to the document as a history entry. */
export function commit(next: Doc | ((d: Doc) => Doc), label: string, opts: CommitOptions = {}) {
  const s = useEditor.getState();
  const cur = getDoc();
  const doc = typeof next === 'function' ? next(cur) : next;
  if (doc === cur || (doc.plan === cur.plan && doc.words === cur.words && doc.edl === cur.edl)) return;
  const history = H.push(s.history, doc, label, { coalesce: opts.coalesce, source: opts.source });
  const selection = (opts.select ?? s.selection).filter((id) => stillThere(doc, id));
  useEditor.setState({ history, selection });
}

export function commitPlan(fn: (p: Plan) => Plan, label: string, opts: CommitOptions = {}) {
  commit((d) => {
    const plan = fn(d.plan);
    return plan === d.plan ? d : { ...d, plan };
  }, label, opts);
}

/** End of a gesture (pointerup, slider release, blur). */
export function sealHistory() {
  const s = useEditor.getState();
  const h = H.seal(s.history);
  if (h !== s.history) useEditor.setState({ history: h });
}

/** a selected clip id, or a Video piece ("piece:3") that still exists */
function stillThere(doc: Doc, id: string): boolean {
  if (id.startsWith('piece:')) return Number(id.slice(6)) < (doc.edl?.segments.length ?? 0);
  if (id.startsWith('gap:')) return Number(doc.edl?.segments[Number(id.slice(4))]?.gap_before ?? 0) > 0;
  return doc.plan.effects.some((c) => c.id === id);
}

function afterJump() {
  const s = useEditor.getState();
  const doc = getDoc();
  const selection = s.selection.filter((id) => stillThere(doc, id));
  if (selection.length !== s.selection.length) useEditor.setState({ selection });
}

/** Undo in the session; past its first entry, the server's saved history takes over (survives reloads). */
export function undo() {
  const s = useEditor.getState();
  if (!H.canUndo(s.history)) {
    void serverStep('undo');
    return;
  }
  noteEdit(`Undo: ${s.history.entries[s.history.index].label}`);
  useEditor.setState({ history: H.undo(s.history) });
  afterJump();
}

export function redo() {
  const s = useEditor.getState();
  if (!H.canRedo(s.history)) {
    if (s.serverUndoDepth > 0) void serverStep('redo');
    return;
  }
  noteEdit(`Redo: ${s.history.entries[s.history.index + 1].label}`);
  useEditor.setState({ history: H.redo(s.history) });
  afterJump();
}

export function jumpToHistory(i: number) {
  useEditor.setState((s) => ({ history: H.jumpTo(s.history, i) }));
  afterJump();
}

// ---------- labels (they become the saved history's summaries) ----------
const secs = (t: number) => `${t.toFixed(2)} s`;

/** "Hook orbit" for one clip, "3 clips" for several */
export function clipsLabel(ids: string[]): string {
  const s = useEditor.getState();
  if (ids.length !== 1) return `${ids.length} clips`;
  const c = getDoc().plan.effects.find((x) => x.id === ids[0]);
  return c ? clipName(c, s.catalog.get(c.fx)) : 'clip';
}

export const describe = { secs };

// ---------- selection ----------
export function select(ids: string[], mode: 'set' | 'add' | 'toggle' = 'set') {
  useEditor.setState((s) => {
    if (mode === 'set') return { selection: ids };
    const cur = new Set(s.selection);
    for (const id of ids) {
      if (mode === 'toggle' && cur.has(id)) cur.delete(id);
      else cur.add(id);
    }
    return { selection: [...cur] };
  });
}

export function selectAll() {
  select(getDoc().plan.effects.map((c) => c.id));
}

export function clearSelection() {
  if (useEditor.getState().selection.length) useEditor.setState({ selection: [] });
}

// ---------- clip commands ----------
function sel(): string[] {
  return useEditor.getState().selection;
}

/** Delete (lift) the whole selection - clips and Video pieces together - as one undo step. */
export function deleteSelected() {
  deleteSelection(false);
}

/** Shift+Delete: remove the selection and close the gaps it leaves on its rows (one undo step). */
export function rippleDeleteSelected() {
  deleteSelection(true);
}

export function toggleEnabledSelected() {
  const ids = sel();
  if (!ids.length) return;
  const plan = getDoc().plan;
  const allOn = plan.effects.filter((c) => ids.includes(c.id)).every((c) => c.enabled);
  commitPlan((p) => ops.setEnabled(p, ids, !allOn), `${allOn ? 'Disabled' : 'Enabled'} ${clipsLabel(ids)}`);
}

export function setEnabled(ids: string[], enabled: boolean) {
  commitPlan((p) => ops.setEnabled(p, ids, enabled), `${enabled ? 'Enabled' : 'Disabled'} ${clipsLabel(ids)}`);
}

export function splitAtPlayhead() {
  // the selected clips and pieces under the playhead, else everything under it (clips and the footage): one step
  if (splitItemsAt(playback.time, sel().length ? sel() : null)) return;
  if (sel().some((id) => id.startsWith('piece:'))) {
    splitPieceAtPlayhead();
    return;
  }
  const t = playback.time;
  const plan = getDoc().plan;
  let ids = sel().filter((id) => {
    const c = plan.effects.find((x) => x.id === id);
    return c && c.start < t && c.end > t;
  });
  if (!ids.length) ids = plan.effects.filter((c) => c.start < t && c.end > t).map((c) => c.id);
  if (!ids.length) return;
  const r = ops.splitClips(plan, ids, t, opsCtx());
  if (!r.ids.length) return;
  commitPlan(() => r.plan, `Split ${clipsLabel(ids)} at ${secs(t)}`, { select: r.ids });
}

export function duplicateSelected() {
  const ids = sel();
  if (!ids.length) return;
  const plan = getDoc().plan;
  const cb = ops.copyClips(plan, ids);
  if (!cb) return;
  const end = Math.max(...cb.clips.map((c) => c.end));
  const r = ops.pasteClips(plan, cb, end, opsCtx());
  if (r.ids.length) commitPlan(() => r.plan, `Duplicated ${clipsLabel(ids)}`, { select: r.ids });
}

export function copySelected(cut = false) {
  const ids = sel();
  const cb = ops.copyClips(getDoc().plan, ids);
  if (!cb) return;
  useEditor.setState({ clipboard: cb });
  try {
    void navigator.clipboard?.writeText(JSON.stringify({ reelClips: cb }));
  } catch {
    /* clipboard permission is optional */
  }
  if (cut) commitPlan((p) => ops.deleteClips(p, ids), `Cut ${clipsLabel(ids)}`, { select: [] });
}

export async function paste() {
  let cb = useEditor.getState().clipboard;
  try {
    const text = await navigator.clipboard?.readText();
    const parsed = text ? (JSON.parse(text) as { reelClips?: ops.Clipboard }) : null;
    if (parsed?.reelClips?.clips?.length) cb = parsed.reelClips;
  } catch {
    /* use the in-app clipboard */
  }
  if (!cb) return;
  const s = useEditor.getState();
  const clips = normalizePlan({ effects: cb.clips }, s.catalog).effects;
  const r = ops.pasteClips(getDoc().plan, { clips, origin: cb.origin }, playback.time, opsCtx());
  if (r.skipped) toast(`${r.skipped} clip(s) did not fit and were skipped`);
  if (r.ids.length) commitPlan(() => r.plan, `Pasted ${r.ids.length > 1 ? `${r.ids.length} clips` : 'a clip'} at ${secs(playback.time)}`, { select: r.ids });
}

export function nudgeSelected(delta: number) {
  const ids = sel();
  if (!ids.length) return;
  const r = ops.moveClips(getDoc().plan, ids, delta, opsCtx());
  if (r.ok && r.delta !== 0) commitPlan(() => r.plan, `Nudged ${clipsLabel(ids)}`, { coalesce: `nudge:${ids.join(',')}` });
}

/** Defaults a new clip needs to render (captions read the project's words file). */
export function wordsPath(): string {
  const s = useEditor.getState();
  const existing = getDoc().plan.effects.find((c) => c.fx === 'captions' && typeof c.words === 'string' && c.words);
  return (existing?.words as string | undefined) ?? s.project?.paths?.words_out ?? 'words_out.json';
}

function fillRequired(added: Clip): Clip {
  // new text-like clips wrap long lines (fit: wrap) instead of shrinking
  const clip = withNewClipDefaults(added, useEditor.getState().catalog.get(added.fx));
  if (clip.fx === 'captions' && !clip.words) {
    // captions need the words: a project not transcribed yet starts it now (the captions fill in as they arrive)
    if (!getDoc().words.length) void transcribe(true);
    return { ...clip, words: wordsPath() };
  }
  return clip;
}

/** Transcribe the project's voice (never automatic on import): a background job, the words fill in as they arrive. */
export async function transcribe(forCaptions = false): Promise<void> {
  const s = useEditor.getState();
  const id = s.projectId;
  if (!id) return;
  if (Object.values(s.jobs).some((j) => j.kind === 'transcribe' && j.project === id && (j.state === 'queued' || j.state === 'running'))) return;
  try {
    const r = await api().transcribe(id);
    if (r.job) {
      trackJob(r.job);
      toast(forCaptions ? 'Transcribing the voice for the captions; they fill in as the words arrive' : 'Transcribing the voice; the words fill in as they arrive', 'info');
    } else if (r.state === 'done' && !getDoc().words.length) toast('No speech was found in this video', 'info');
  } catch (e) {
    toast((e as Error).message || 'Transcription could not start', 'error');
  }
}

/** Add a clip of an effect at `at` (default row of its kind; a busy row sends it to a free row above, else to a new
 *  row); `newRow`: always on a new row of its kind, on top of its group (one undo step with the clip). */
export function addEffect(fx: string, at = playback.time, extra: NonNullable<Parameters<typeof ops.addClip>[4]> & { newRow?: boolean } = {}) {
  const s = useEditor.getState();
  const spec = s.catalog.get(fx);
  let base = getDoc().plan;
  const { newRow, ...rest } = extra;
  extra = rest;
  const kind = trackForFx(fx, s.catalog);
  if (newRow && TRACK_BY_ID[kind].multi) {
    const r0 = addRow(base, kind);
    base = r0.plan;
    extra = { ...extra, track: r0.id };
  }
  let start = at;
  const params: Record<string, ParamValue> = { ...(extra.params ?? {}) };
  // transitions centre on the nearest cut
  if (spec && (spec.track === 'transitions' || spec.category === 'transition')) {
    const cuts = s.project?.timeline?.cuts ?? [];
    const dur = spec.default_duration ?? 0.22;
    const near = cuts.reduce<number | null>((b, c) => (Math.abs(c - at) < 1.5 && (b === null || Math.abs(c - at) < Math.abs(b - at)) ? c : b), null);
    if (near !== null) {
      start = near - dur / 2;
      if (spec.params.some((p) => p.key === 'at')) params.at = String(r4(near));
    }
  }
  const r = ops.addClip(base, fx, start, opsCtx(), { ...extra, params });
  if (!r.id) {
    toast(`No room for ${spec?.label ?? fx} in the ${trackDef(extra.track ?? spec?.track ?? 'overlay').label} row here`, 'error');
    return null;
  }
  const plan = ops.replaceClip(r.plan, fillRequired(r.plan.effects.find((c) => c.id === r.id)!));
  const made = r.rows[0] ?? (base !== getDoc().plan ? r.track : null);
  const onRow = made ? ` on a new row ${rowById(plan, made)?.name ?? ''}` : '';
  commitPlan(() => plan, `Added ${extra.label ?? spec?.label ?? fx} at ${secs(start)}${onRow}`, { select: [r.id] });
  return r.id;
}

export function insertTemplate(tpl: Template, at = playback.time) {
  const r = ops.insertTemplate(getDoc().plan, tpl, at, opsCtx());
  if (!r.ids.length) {
    toast('Template does not fit here', 'error');
    return;
  }
  let plan = r.plan;
  for (const id of r.ids) plan = ops.replaceClip(plan, fillRequired(plan.effects.find((c) => c.id === id)!));
  if (r.skipped) toast(`${r.skipped} clip(s) of the template did not fit`);
  commitPlan(() => plan, `Inserted template ${tpl.label} at ${secs(at)}`, { select: r.ids });
}

export function updateClipParams(id: string, patch: Record<string, ParamValue | undefined>, label: string, coalesce?: string) {
  commitPlan((p) => ops.updateClip(p, id, patch), label, { coalesce });
}

export function setClipTimes(id: string, start: number, end: number, coalesce?: string) {
  commitPlan((p) => ops.setClipTimes(p, id, start, end, opsCtx()), `Set ${clipsLabel([id])} to ${secs(start)} - ${secs(end)}`, { coalesce });
}

export function setClipTrack(id: string, track: TrackId) {
  const r = ops.moveClips(getDoc().plan, [id], 0, opsCtx(), { targetTrack: track });
  if (r.track) commitPlan(() => r.plan, `Moved ${clipsLabel([id])} to row ${rowById(r.plan, track)?.name ?? track}`);
  else toast('That row is not compatible or has no room', 'error');
}

/** Put clips on a new row of a kind, on top of its group (one undo step: the row and the move). */
export function moveToNewRow(ids: string[], kind = kindOf(getDoc().plan.effects.find((c) => c.id === ids[0])?.track)) {
  if (!kind || !ids.length) return;
  const r = ops.moveToNewRow(getDoc().plan, ids, kind);
  if (!r.track) {
    toast('Those clips cannot share a row', 'error');
    return;
  }
  commitPlan(() => r.plan, `Moved ${clipsLabel(ids)} to a new row ${rowById(r.plan, r.track)?.name ?? ''}`, { select: ids });
}

export function updateSettings(patch: Partial<Plan>, label: string, coalesce?: string) {
  commitPlan((p) => {
    const next: Plan = { ...p };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete (next as Record<string, unknown>)[k];
      else (next as Record<string, unknown>)[k] = v;
    }
    return next;
  }, label, { coalesce });
}

// ---------- transcript ----------
export function editWord(index: number, patch: Partial<Word>) {
  commit((d) => {
    const words = d.words.slice();
    if (!words[index]) return d;
    words[index] = { ...words[index], ...patch };
    return { ...d, words };
  }, 'Edit word', { coalesce: `word:${index}` });
}

export function wordsToClip(fx: string, words: Word[]) {
  if (!words.length) return;
  const s = useEditor.getState();
  const spec: EffectSpec | undefined = s.catalog.get(fx);
  const start = quantize(Math.max(0, words[0].s - 0.06));
  const end = quantize(words[words.length - 1].e + 0.3);
  const text = words.map((w) => w.w).join(' ');
  const params: Record<string, ParamValue> = {};
  if (fx === 'kinetic') {
    // one line per ~2 words, landing on their spoken times
    const lines: string[] = [];
    const times: string[] = [];
    for (let i = 0; i < words.length; i += 2) {
      lines.push(words.slice(i, i + 2).map((w) => w.w.replace(/[.,!?;:]$/, '')).join(' ').toUpperCase());
      times.push(String(r4(words[i].s)));
    }
    params.text = lines.join('|');
    params.times = times.join('|');
  } else if (fx !== 'captions' && spec?.params.some((p) => p.key === 'text')) params.text = text;
  return addEffect(fx, start, { params, end, label: text.length > 28 ? `${text.slice(0, 26)}…` : text });
}

// ---------- view ----------
export function setZoom(pxPerSec: number) {
  useEditor.setState({ pxPerSec: Math.max(2, Math.min(800, pxPerSec)) });
}

// ---------- jobs ----------
export async function startPreview() {
  const s = useEditor.getState();
  if (!s.projectId) return;
  try {
    await flushSave();
    const job = await api().preview(s.projectId);
    trackJob(job);
    useEditor.setState({ previewPlan: getDoc().plan });
    toast('Rendering draft preview…');
  } catch (e) {
    toast(`Preview failed: ${(e as Error).message}`, 'error');
  }
}

export async function cancelJob(id: string) {
  try {
    await api().cancelJob(id);
  } catch (e) {
    toast(`Cancel failed: ${(e as Error).message}`, 'error');
  }
}

export { normalizeWords };
