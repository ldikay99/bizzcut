// Keyframe edits on one clip, what the editor's keyframe lanes and diamonds do (web/src/model/keyframes.ts): set or
// change a key (value and / or ease), remove keys, move a key, replace whole tracks. A call is a list of these ops on
// one clip and is saved as ONE validated update (assist.ts applyEdits): one revision, one undo step, the caller's
// version, the media rule of the caller. Every key is checked against the param it animates (numeric params and
// opacity, inside the catalog range) and against the clip's length; errors say how to fix them and save nothing.
import type { Clip, ParamSpec } from '../types.js';
import { HttpError } from '../types.js';
import { applyEdits, type EditOptions } from './assist.js';
import { didYouMean, findSpec, type Problem } from './fxcheck.js';
import { checkTrack, EASES, keyframeable, keyframesOf, keysOf, putKey, SAME_T, tracksView, withTrack, type Ease, type Key, type Keyframes } from './keyframes.js';
import type { Studio } from './studio.js';

export type KeyIn = { t: number; value?: number | string; ease?: Ease } | [number, number | string, Ease?];

export type KeyframeOp =
  /** add a key at t, or change the key there (value and / or ease) */
  | { op: 'set'; param: string; t: number; value?: number | string; ease?: Ease }
  /** remove: the key at t of param, every key of param, or (no param) every keyframe of the clip */
  | { op: 'remove'; param?: string; t?: number }
  /** move the key at `from` to `to` */
  | { op: 'move'; param: string; from: number; to: number }
  /** replace the whole track of param ([] removes it) */
  | { op: 'track'; param: string; keys: KeyIn[] };

export interface KeyframeRequest {
  ops: KeyframeOp[];
  /** clip (default: t counts from the clip start, like plan.json) or timeline (t is edit time, converted) */
  time?: 'clip' | 'timeline';
  dry_run?: boolean;
  base_rev?: number | null;
  summary?: string;
  media?: EditOptions['media'];
}

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

async function clipAndSpec(studio: Studio, id: string, clipId: string) {
  const plan = await studio.getPlan(id);
  const clip = plan.effects.find((c) => c.id === clipId);
  if (!clip) {
    const near = didYouMean(clipId, plan.effects.map((c) => c.id));
    throw new HttpError(404, `clip ${clipId} not found${near.length ? ` - did you mean ${near.join(' or ')}?` : ''} (get_plan lists clip ids)`);
  }
  const catalog = await studio.catalog.get().catch(() => null);
  const strict = catalog?.source === 'engine';
  const { spec } = catalog ? findSpec(catalog, clip.fx) : { spec: undefined };
  return { clip, spec, strict };
}

/** The keyframes of a clip and every param it can animate (with its range and the value it has now). */
export async function listKeyframes(studio: Studio, id: string, clipId: string) {
  const { clip, spec } = await clipAndSpec(studio, id, clipId);
  const len = r4(Number(clip.end) - Number(clip.start));
  return {
    clip: { id: clip.id, fx: clip.fx, start: clip.start, end: clip.end, length: len },
    tracks: tracksView(clip),
    animatable: keyframeable(spec).map((p) => ({
      key: p.key,
      type: p.type,
      ...(p.min !== undefined ? { min: p.min } : {}),
      ...(p.max !== undefined ? { max: p.max } : {}),
      ...(p.default !== undefined ? { default: p.default } : {}),
      ...(p.unit ? { unit: p.unit } : {}),
      value: clip[p.key] ?? p.default ?? null,
      keyed: keysOf(clip, p.key).length > 0,
    })),
    eases: { linear: 'constant speed', in: 'starts slow', out: 'ends slow', inout: 'slow at both ends', hold: 'keeps the value, jumps at the next key' },
    note: 't of a key counts from the clip start (at = edit time). The ease of a key shapes the curve that LEAVES it. Without keys a param keeps its plain value; with keys the keys win.',
  };
}

/** Apply keyframe ops to one clip and save them as one validated update. */
export async function editKeyframes(studio: Studio, id: string, clipId: string, req: KeyframeRequest) {
  if (!Array.isArray(req.ops) || !req.ops.length) throw new HttpError(400, 'ops must be a non-empty list ({op: "set" | "remove" | "move" | "track", ...})');
  if (req.ops.length > 200) throw new HttpError(400, 'at most 200 keyframe ops per call');
  const { clip, spec, strict } = await clipAndSpec(studio, id, clipId);
  const len = r4(Number(clip.end) - Number(clip.start));
  const toClip = (t: number) => (req.time === 'timeline' ? r4(t - Number(clip.start)) : t);
  const animatable = new Map(keyframeable(spec).map((p) => [p.key, p]));
  const errors: (Problem & { op: number })[] = [];
  let work: Clip = { ...clip, keyframes: structuredClone(keyframesOf(clip)) };
  const done: string[] = [];

  const paramOf = (i: number, param: unknown): ParamSpec | undefined | null => {
    if (typeof param !== 'string' || !param) {
      errors.push({ op: i, path: 'param', msg: 'param is required: the name of the param to animate (or "opacity")' });
      return null;
    }
    const p = animatable.get(param);
    if (p) return p;
    // without the engine catalog any key may be animated (ranges are unknown)
    if (!strict) return undefined;
    const known = [...animatable.keys()];
    const own = spec?.params.find((x) => x.key === param);
    errors.push({
      op: i,
      path: 'param',
      msg: own ? `${param} (${own.type}) cannot be animated with these tools: only numeric params and opacity` : `${clip.fx} has no param "${param}"${(() => { const m = didYouMean(param, known); return m.length ? ` - did you mean ${m.map((x) => `"${x}"`).join(' or ')}?` : ''; })()}`,
      hint: `animatable params of ${clip.fx}: ${known.join(', ')} (list_keyframes)`,
    });
    return null;
  };
  const inClip = (i: number, t: unknown, what = 't'): number | null => {
    const n = typeof t === 'number' ? t : Number(t);
    if (!Number.isFinite(n)) {
      errors.push({ op: i, path: what, msg: `${what} must be a number of seconds` });
      return null;
    }
    const lt = toClip(n);
    if (lt < -SAME_T || lt > len + SAME_T) {
      const range = req.time === 'timeline' ? `${fmt(Number(clip.start))} to ${fmt(Number(clip.end))} s (edit time)` : `0 to ${fmt(len)} s from the clip start`;
      errors.push({ op: i, path: what, msg: `${what} = ${fmt(n)} is outside the clip: use ${range}`, hint: req.time === 'timeline' ? 'or lengthen the clip first' : 'times count from the clip start (time: "timeline" takes edit-time seconds)' });
      return null;
    }
    return Math.min(len, Math.max(0, r4(lt)));
  };
  const keysFor = (param: string): Key[] => keysOf(work, param);
  const setTrack = (param: string, keys: Key[]) => {
    const next = withTrack(work, param, keys);
    work = { ...work, keyframes: next ?? {} };
  };
  const checkOne = (i: number, p: ParamSpec | undefined, param: string, keys: Key[]) => {
    const r = checkTrack(p, param, keys, null, `ops[${i}]`);
    errors.push(...r.errors.map((e) => ({ op: i, ...e })));
    return r.errors.length ? null : r.keys;
  };

  req.ops.forEach((op, i) => {
    switch (op?.op) {
      case 'set': {
        const p = paramOf(i, op.param);
        const t = inClip(i, op.t);
        if (p === null || t === null) return;
        if (op.ease !== undefined && !(EASES as readonly string[]).includes(op.ease)) {
          errors.push({ op: i, path: 'ease', msg: `ease "${op.ease}" is not one of ${EASES.join(', ')}` });
          return;
        }
        const cur = keysFor(op.param);
        const there = cur.find((k) => Math.abs(k[0] - t) < SAME_T);
        if (op.value === undefined && !there) {
          errors.push({ op: i, path: 'value', msg: `no key of ${op.param} at t = ${fmt(t)} s to change: give value to add one`, hint: cur.length ? `its keys are at ${cur.map((k) => fmt(k[0])).join(', ')} s` : `${op.param} has no keys yet` });
          return;
        }
        // like the editor, only the key asked for is added: before the first key the param has the first key's value
        const keys = checkOne(i, p, op.param, putKey(cur, t, op.value, op.ease));
        if (keys) {
          setTrack(op.param, keys);
          done.push(`${there ? 'changed' : 'added'} ${op.param} key at ${fmt(t)} s`);
        }
        return;
      }
      case 'remove': {
        if (op.param === undefined) {
          if (op.t !== undefined) {
            const t = inClip(i, op.t);
            if (t === null) return;
            let n = 0;
            for (const prop of Object.keys(keyframesOf(work))) {
              const before = keysFor(prop);
              const after = before.filter((k) => Math.abs(k[0] - t) >= SAME_T);
              n += before.length - after.length;
              setTrack(prop, after);
            }
            done.push(`removed ${n} key${n === 1 ? '' : 's'} at ${fmt(t)} s`);
            return;
          }
          const n = Object.keys(keyframesOf(work)).length;
          work = { ...work, keyframes: {} };
          done.push(`removed every keyframe (${n} track${n === 1 ? '' : 's'})`);
          return;
        }
        const cur = keysFor(op.param);
        if (!cur.length) {
          const keyed = Object.keys(keyframesOf(work));
          errors.push({ op: i, path: 'param', msg: `${op.param} has no keyframes`, hint: keyed.length ? `keyed params: ${keyed.join(', ')}` : 'this clip has no keyframes' });
          return;
        }
        if (op.t === undefined) {
          setTrack(op.param, []);
          done.push(`removed the ${op.param} track (${cur.length} keys)`);
          return;
        }
        const t = inClip(i, op.t);
        if (t === null) return;
        const after = cur.filter((k) => Math.abs(k[0] - t) >= SAME_T);
        if (after.length === cur.length) {
          errors.push({ op: i, path: 't', msg: `no key of ${op.param} at t = ${fmt(t)} s`, hint: `its keys are at ${cur.map((k) => fmt(k[0])).join(', ')} s` });
          return;
        }
        setTrack(op.param, after);
        done.push(`removed ${op.param} key at ${fmt(t)} s`);
        return;
      }
      case 'move': {
        const p = paramOf(i, op.param);
        const from = inClip(i, op.from, 'from');
        const to = inClip(i, op.to, 'to');
        if (p === null || from === null || to === null) return;
        const cur = keysFor(op.param);
        const k = cur.find((x) => Math.abs(x[0] - from) < SAME_T);
        if (!k) {
          errors.push({ op: i, path: 'from', msg: `no key of ${op.param} at ${fmt(from)} s`, hint: cur.length ? `its keys are at ${cur.map((x) => fmt(x[0])).join(', ')} s` : `${op.param} has no keys` });
          return;
        }
        // a key already at `to` is replaced (the editor's moveKey)
        const rest = cur.filter((x) => x !== k && Math.abs(x[0] - to) >= SAME_T);
        setTrack(op.param, [...rest, [to, k[1], k[2]]]);
        done.push(`moved ${op.param} key ${fmt(from)} -> ${fmt(to)} s`);
        return;
      }
      case 'track': {
        const p = paramOf(i, op.param);
        if (p === null) return;
        if (!Array.isArray(op.keys)) {
          errors.push({ op: i, path: 'keys', msg: 'keys must be a list of {t, value, ease} (or [t, value, ease]); [] removes the track' });
          return;
        }
        const keys: Key[] = [];
        let bad = false;
        op.keys.forEach((k, j) => {
          const kk = Array.isArray(k) ? { t: k[0], value: k[1], ease: k[2] } : (k as { t: number; value?: number | string; ease?: Ease });
          const t = inClip(i, kk?.t, `keys[${j}].t`);
          if (t === null) {
            bad = true;
            return;
          }
          if (kk.value === undefined) {
            errors.push({ op: i, path: `keys[${j}].value`, msg: 'every key needs a value' });
            bad = true;
            return;
          }
          keys.push([t, kk.value, kk.ease]);
        });
        if (bad) return;
        const checked = checkOne(i, p, op.param, keys);
        if (checked) {
          setTrack(op.param, checked);
          done.push(checked.length ? `set the ${op.param} track (${checked.length} keys)` : `removed the ${op.param} track`);
        }
        return;
      }
      default:
        errors.push({ op: i, path: 'op', msg: `op must be "set", "remove", "move" or "track", got ${JSON.stringify((op as { op?: unknown })?.op)}` });
    }
  });

  if (errors.length) {
    throw new HttpError(
      400,
      `${errors.length} problem${errors.length === 1 ? '' : 's'}, nothing was saved:\n${errors.map((e) => `op ${e.op} ${e.path}: ${e.msg}${e.hint ? ` -> ${e.hint}` : ''}`).join('\n')}`,
      { errors },
    );
  }
  const next = keyframesOf(work);
  const value: Keyframes | null = Object.keys(next).length ? next : null;
  const r = await applyEdits(studio, id, [{ op: 'update', clipId, params: { keyframes: value } }], {
    dry_run: req.dry_run,
    base_rev: req.base_rev,
    media: req.media,
    summary: req.summary ?? `Keyframes of ${clip._label ?? clip.fx}: ${done.join(', ')}`.slice(0, 300),
  });
  const problems = (r as { errors?: { path: string; msg: string; hint?: string }[] }).errors ?? [];
  if (problems.length) {
    throw new HttpError(400, `${problems.length} problem${problems.length === 1 ? '' : 's'} (dry run):\n${problems.map((e) => `${e.path}: ${e.msg}${e.hint ? ` -> ${e.hint}` : ''}`).join('\n')}`, { errors: problems });
  }
  const saved = r.clips.find((c) => c.id === clipId) ?? { ...clip, ...(value ? { keyframes: value } : {}) };
  return { ok: true, ...(req.dry_run ? { dry_run: true } : { rev: (r as { rev?: number }).rev ?? null }), done, tracks: tracksView(saved as Clip), warnings: r.warnings };
}
