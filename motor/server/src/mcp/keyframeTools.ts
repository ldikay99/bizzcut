// Keyframe tools: what the editor's keyframe diamonds and lanes do, on any numeric param of a clip and on its opacity,
// with the eases of the editor (linear, in, out, inout, hold). Each call is one validated revision (one undo step) of
// the version the call names; values are checked against the catalog range of the param. Service: keyframeEdits.ts.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { mediaScope, type Actor } from '../services/scope.js';
import { editKeyframes, listKeyframes, type KeyframeOp, type KeyframeRequest } from '../services/keyframeEdits.js';
import { EASES } from '../services/keyframes.js';
import type { ScopedSafe } from './trimTools.js';

export const KEYFRAME_TOOL_NAMES = ['list_keyframes', 'set_keyframe', 'set_keyframes', 'move_keyframe', 'remove_keyframes'];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const projectId = z.string().describe('project id from list_projects / open_project');
const clipId = z.string().describe('clip id (get_plan / get_project)');
const param = z.string().describe('the param to animate: any numeric param of the effect (list_keyframes "animatable": zoom, size, x, y, layer_x, layer_y, layer_scale, frame_zoom, amount...) or "opacity"');
const ease = z.enum(EASES).optional().describe('how the curve LEAVES this key: linear (default), in (starts slow), out (ends slow), inout (slow at both ends), hold (keeps the value, jumps at the next key)');
const time = z.enum(['clip', 'timeline']).optional().describe('clip (default): t counts from the clip start, as stored in the plan; timeline: t is edit time (the tool converts it)');
const baseRev = z.number().int().min(0).nullable().optional().describe('optional: the plan revision you read (get_project "rev"); a conflict error means it changed since');
const dryRun = z.boolean().optional().describe('check and report, save nothing');
const value = z.union([z.number(), z.string()]);

const EXPLAIN =
  'Keys are [t, value, ease] per param; t counts from the clip start. The value between two keys follows the ease of the first; before the first key the param has the first key\'s value, after the last the last one. ' +
  'With keys, the keys win over the plain param value. Values are checked against the param\'s range (describe_effect / list_keyframes). One call = one revision = one undo step.';

export function registerKeyframeTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }) {
  const { safe, actor } = h;
  const mediaRule = async (id: string): Promise<KeyframeRequest['media']> => {
    const m = await mediaScope(studio, actor, await studio.projects.resolve(id));
    return m ? (plan, touched) => m.plan(plan, touched) : undefined;
  };
  const run = async (id: string, cid: string, ops: KeyframeOp[], o: { time?: 'clip' | 'timeline'; dry_run?: boolean; base_rev?: number | null }) =>
    json(await editKeyframes(studio, id, cid, { ops, time: o.time, dry_run: o.dry_run, base_rev: o.base_rev, media: await mediaRule(id) }));

  server.registerTool(
    'list_keyframes',
    {
      title: 'Keyframes of a clip',
      description:
        'The keyframe tracks of a clip (each key: t from the clip start, at = edit time, value, ease) and every param it can animate with its range, default and current value. Read it before animating. ' +
        EXPLAIN,
      inputSchema: { id: projectId, clipId },
    },
    safe(async ({ id, clipId: cid }: { id: string; clipId: string }) => json(await listKeyframes(studio, id, cid))),
  );

  server.registerTool(
    'set_keyframe',
    {
      title: 'Add or change a keyframe',
      description:
        'Add a key to a param of a clip at time t, or change the key already at t (its value and / or its ease; without value only the ease changes). Like the diamond next to a field in the editor. ' +
        'Example: a slow zoom on a lean-in from 1.0 to 1.3 over 2 s -> set_keyframe {param: "zoom", t: 0, value: 1, ease: "inout"} then {param: "zoom", t: 2, value: 1.3}. ' +
        'A fade with a curve: {param: "opacity", t: 0, value: 0, ease: "out"} + {param: "opacity", t: 0.4, value: 1}. ' +
        EXPLAIN,
      inputSchema: { id: projectId, clipId, param, t: z.number().describe('seconds from the clip start (or edit time with time: "timeline")'), value: value.optional().describe('the value at t (a number inside the param range)'), ease, time, dry_run: dryRun, base_rev: baseRev },
    },
    safe(async (a: { id: string; clipId: string; param: string; t: number; value?: number | string; ease?: (typeof EASES)[number]; time?: 'clip' | 'timeline'; dry_run?: boolean; base_rev?: number | null }) =>
      run(a.id, a.clipId, [{ op: 'set', param: a.param, t: a.t, value: a.value, ease: a.ease }], a),
    ),
  );

  const keySchema = z.union([
    z.object({ t: z.number(), value, ease }),
    z.array(z.union([z.number(), z.string()])).min(2).max(3).describe('[t, value, ease?]'),
  ]);
  server.registerTool(
    'set_keyframes',
    {
      title: 'Set whole keyframe tracks',
      description:
        'Replace the keyframe track of one or more params of a clip at once: tracks = {param: [{t, value, ease?}, ...]} ([] removes that track); params not named keep their keys. ' +
        'Example: a keyframed push-in on a media clip and a fade -> {tracks: {w: [{t: 0, value: 0.36}, {t: 3, value: 0.5, ease: "inout"}], opacity: [{t: 0, value: 0}, {t: 0.3, value: 1}]}}. ' +
        EXPLAIN,
      inputSchema: {
        id: projectId,
        clipId,
        tracks: z.record(z.string(), z.array(keySchema)).describe('param -> keys ({t, value, ease} or [t, value, ease])'),
        time,
        dry_run: dryRun,
        base_rev: baseRev,
      },
    },
    safe(async (a: { id: string; clipId: string; tracks: Record<string, unknown[]>; time?: 'clip' | 'timeline'; dry_run?: boolean; base_rev?: number | null }) =>
      run(a.id, a.clipId, Object.entries(a.tracks).map(([p, keys]) => ({ op: 'track', param: p, keys: keys as never })), a),
    ),
  );

  server.registerTool(
    'move_keyframe',
    {
      title: 'Move a keyframe',
      description: 'Move the key of a param at time from to time to (a key already at to is replaced), like dragging a diamond on the keyframe lane. ' + EXPLAIN,
      inputSchema: { id: projectId, clipId, param, from: z.number().describe('time of the key now'), to: z.number().describe('its new time'), time, dry_run: dryRun, base_rev: baseRev },
    },
    safe(async (a: { id: string; clipId: string; param: string; from: number; to: number; time?: 'clip' | 'timeline'; dry_run?: boolean; base_rev?: number | null }) =>
      run(a.id, a.clipId, [{ op: 'move', param: a.param, from: a.from, to: a.to }], a),
    ),
  );

  server.registerTool(
    'remove_keyframes',
    {
      title: 'Remove keyframes',
      description:
        'Remove the key of param at t, every key of param (no t: the param goes back to its plain value), the keys of every param at t (no param), or every keyframe of the clip (neither). One undo step.',
      inputSchema: { id: projectId, clipId, param: z.string().optional().describe('the param (or "opacity"); leave out for every param'), t: z.number().optional().describe('the key time; leave out for the whole track'), time, dry_run: dryRun, base_rev: baseRev },
    },
    safe(async (a: { id: string; clipId: string; param?: string; t?: number; time?: 'clip' | 'timeline'; dry_run?: boolean; base_rev?: number | null }) =>
      run(a.id, a.clipId, [{ op: 'remove', param: a.param, t: a.t }], a),
    ),
  );
}
