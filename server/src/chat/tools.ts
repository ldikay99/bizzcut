// The chat's tools ARE the MCP tools: one source of truth. Each chat turn opens an in-process MCP session
// (createMcpServer over an in-memory transport) as the chat's actor, so every call goes through the same code path as
// a connected model: argument validation, the actor's scope, path names, the version scope, undo history and the
// idea vault (recorded with via "chat"). The model sees a curated subset, without the arguments the server fills
// itself (the project id, the editor tab's version, base revisions), with shorter descriptions where the MCP ones
// are long (every declaration is sent on every model step), and answers made compact for it (chat-only trimming of
// what it does not need: preset params, pixel notes, duplicated help).
// A few tools are the chat's own (LOCAL_TOOLS): analyze_video (shots, framing, face, cuts, transcript and a contact
// sheet: chat/analysis.ts), research (web search, pages and videos the user linked, through the provider),
// find_images / add_web_image (openly licensed images) and import_link (a link the user asked to use:
// chat/webmedia.ts). Every edit_clips batch follows the editing rules (chat/rules.ts) before it runs.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../mcp/server.js';
import { addAsset } from '../services/assist.js';
import { runAs } from '../services/principal.js';
import { socialPlatform } from '../services/references.js';
import type { Actor } from '../services/scope.js';
import type { Studio } from '../services/studio.js';
import { VERSION } from '../services/studio.js';
import { EDIT_TOOLS } from '../services/vault.js';
import { HttpError } from '../types.js';
import { analyzeVideo, projectBounds, type Bounds } from './analysis.js';
import { laneOf, makeRoomForCaptions, type RoomClip } from './captionRoom.js';
import type { ChatProvider, ToolDecl, ToolOutcome, Usage } from './provider.js';
import { applyRules, fxKinds, type FxKinds } from './rules.js';
import { downloadPlatformVideo, isYouTube, readSources, recordSource, searchOpenImages, thumbSheet, urlsIn, type WebImage } from './webmedia.js';

/** The tools the chat's model is offered (look at the video, read the project, choose effects, edit, animate, check,
 *  undo, research and outside media). */
export const CHAT_TOOLS = [
  'analyze_video', 'get_project', 'get_clip', 'grab_frame', 'find_space', 'see_body', 'check_cover',
  'list_effects', 'describe_effect', 'list_presets',
  'search_emojis', 'list_assets',
  'edit_clips', 'remove_clip', 'set_keyframes', 'edit_words',
  'check_edit', 'check_sound', 'still', 'undo', 'redo', 'report_limitation',
  'research', 'find_images', 'add_web_image', 'import_link',
] as const;
/** The chat's own tools (not MCP tools). */
export const LOCAL_TOOLS = new Set(['analyze_video', 'research', 'find_images', 'add_web_image', 'import_link']);
/** Single-op shortcuts of edit_clips: not declared (they cost tokens on every step) but still answered when called. */
const SHORTCUTS = ['add_clip', 'update_clip', 'move_clip', 'swap_effect', 'apply_preset'];
/** Reads analyze_video already answers (the shots, cuts, sentences and every word with its time): not declared, to
 *  keep every step small, but still answered when a model calls them. */
const COVERED = ['get_timeline', 'get_transcript', 'find_phrase', 'body_at', 'free_zones'];
const ALLOWED = new Set<string>([...CHAT_TOOLS, ...SHORTCUTS, ...COVERED]);
const OFFERED = new Set<string>(CHAT_TOOLS);

/** Clips a batch may add before it needs a written plan. */
export const PLAN_FROM = 3;

/** Arguments the server fills in: the model never names another project, version or revision. */
const FILLED = ['id', 'version', 'base_rev'];

/** Tool calls that change the project (their card gets an undo button). */
export function isEditTool(name: string): boolean {
  return EDIT_TOOLS.has(name) || name === 'undo' || name === 'redo';
}

export interface ToolRun extends ToolOutcome {
  /** the tool's text answer, as sent to the model (cut to the limit) */
  text: string;
  ms: number;
  /** tokens a tool spent on the model's provider (research) */
  usage?: Usage;
  /** the plan an edit batch was made with (kept with the turn) */
  plan?: string;
  /** what the editing rules changed in the batch */
  fixed?: string[];
}

export interface ToolSession {
  tools: ToolDecl[];
  call(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<ToolRun>;
  close(): Promise<void>;
  /** a graphic on screen (text, overlay, sticker...), not a camera move, transition or captions */
  graphic?(fx: string): boolean;
}

/** The chat's own tools, declared like the MCP ones. */
const LOCAL_DECLS: ToolDecl[] = [
  {
    name: 'analyze_video',
    description:
      'Look at the video before planning an edit: every shot with its cut times, its framing (close-up / medium / wide), where the face and the top of the head are and the free room around them, ' +
      'the window inside each shot where a camera move fits, what is said (sentences with times), the clips already on the timeline, and ONE contact sheet image with a frame of each shot. ' +
      'Call it first in every request that adds or moves clips (one call; it costs little).',
    parameters: { type: 'object', properties: { sheet: { type: 'boolean', description: 'false = no contact sheet image (already seen in this message)' } } },
  },
  {
    name: 'research',
    description:
      'Find out something outside the project: a web search (facts, what an app or brand looks like, a trend), the pages of urls the user gave, or a YouTube video the user linked as a style reference (it is watched: shots, pacing, text style, camera moves). ' +
      'Answers in text with its sources. Nothing is added to the project.',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'what to find out, in English, specific (e.g. "describe the editing style of this video: cuts per minute, camera moves, text style, colours")' },
        urls: { type: 'array', items: { type: 'string' }, description: 'pages or a YouTube video the user gave (only urls written by the user)' },
      },
      required: ['question'],
    },
  },
  {
    name: 'find_images',
    description:
      'Search openly licensed photos and illustrations (CC0, public domain, CC BY: safe for commercial use) to show something the video talks about. English words work best ("smartphone chat", "cloud server", "robot assistant"). ' +
      "Returns up to 6 results (ref w1..w6 with title, size, licence) and one image with their thumbnails in the same order. No brand logos: for a brand use the user's own file. Then add_web_image with the ref you chose.",
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'add_web_image',
    description:
      'Copy one image that find_images returned in this message into the project files (with its licence and source kept). Returns the path to use in images params (cutaway, split-screen, refs, broll-split) and the credit line a CC BY image needs.',
    parameters: { type: 'object', properties: { ref: { type: 'string', description: 'w1..w6 from find_images' } }, required: ['ref'] },
  },
  {
    name: 'import_link',
    description:
      'Copy a link the USER pasted into the project files, only when the user explicitly asked to use that link in the video: an image or video file, or a video page of a platform (YouTube, Vimeo, TikTok...). ' +
      'The user is responsible for having the rights (like an upload): say so in your answer. Never for links you found yourself.',
    parameters: { type: 'object', properties: { url: { type: 'string' }, name: { type: 'string', description: 'file name to give it, e.g. "demo.mp4"' } }, required: ['url'] },
  },
];

interface ListedTool {
  name: string;
  description?: string;
  inputSchema: { type: 'object'; properties?: Record<string, unknown>; required?: string[] } & Record<string, unknown>;
}

/** The clip ops the chat uses (the row ops stay with connected models). */
const CHAT_OPS = ['add', 'update', 'move', 'remove', 'swap', 'preset'];
const CHAT_OP_KEYS = ['op', 'clipId', 'fx', 'start', 'end', 'params', 'preset', 'enabled', 'ref', 'track'];

/** Shorter descriptions for the chat (the MCP ones explain more than a chat step needs). */
const DESCRIPTIONS: Record<string, string> = {
  edit_clips:
    'Add, change, move or remove clips, saved as ONE undo step (all or nothing: an error saves nothing and says how to fix it). ' +
    'ops: {op: "add", fx, start, end, params} | {op: "update", clipId, params?, start?, end?} | {op: "move", clipId, start, end?} | {op: "remove", clipId} | ' +
    '{op: "swap", clipId, fx} (another effect, same timing) | {op: "preset", clipId, preset}. op is exactly one of these six words. ' +
    'Effect settings always go inside params ({"text": "Hola", "pos": "top"}); a param set to null goes back to its default. Leave track out. ' +
    'Times are seconds of the edited video. The answer lists what each op did, the clips with their ids and warnings (overlaps): fix the warnings.',
  get_transcript: 'What is said and when: sentences with start / end seconds (words: true adds every word, long). analyze_video already has the sentences. For one phrase use find_phrase.',
  grab_frame: 'Frames of the video WITHOUT effects at up to 4 times (times: [...]), as small images: where the face and the empty space are at a moment. analyze_video already has one frame of every shot.',
  get_timeline:
    'The structure of the edit: duration, cut points with their transition, sentences, the clips of each row and the stretches with no graphic on screen. Read it before placing transitions or graphics.',
  describe_effect:
    'Effects in detail (several in one call): what each is for, when to avoid it, where it draws relative to the person, its params (type, default, range, options) and a working example. Only for effects the recipes do not cover.',
  set_keyframes:
    'Animate numeric params of a clip (zoom, size, x, y, opacity...): tracks = {param: [{t, value, ease}]} with t in seconds from the clip start; ease = how the curve leaves the key (linear, in, out, inout, hold). [] removes a track. One undo step.',
  search_emojis:
    'Our own emoji / sticker library (no brand logos): up to 5 items per English keyword, several keywords in one call (["chat", "robot", "money"]). Place one with edit_clips add {fx: "emoji", start, end, params: {name, anim: "pop", size: 0.2, anchor: "face-right"}} for 1.5-2.5 s.',
  list_assets: 'Files the user uploaded to this project (images, videos, logos) with the path to put in an images param (cutaway, refs...). Empty = no logos or pictures of their own.',
  find_space:
    'Where a graphic of size w x h (pixels of a 1080-wide frame) stays clear of the head, face, chest and hands from "from" to "to" (seconds): up to 3 places, best first, with x, y (top-left) to put in its params. Call it before placing any text, logo or sticker over the person; fits: false = make it smaller, shorter, or put it behind the person / in a split layout.',
  check_cover:
    'Which graphics you placed cover the head, face, chest or hands, when and by how much (finished frame; behind-the-person graphics never count). Call it once after a batch that adds graphics over the person, then fix each finding (move it to find_space, or behind the person). 10-30 s.',
  see_body:
    'A frame at t with the skeleton, hands, protected regions (red) and free space (green) drawn; with w, h also the best place for that graphic. Use it when a layout is tight.',
  check_sound:
    'Listen to the edit (you cannot hear): the sound check of the mix with its parts - loudness, true peak, music under the voice, effects on top of words, sounds off their moment, clicks at the joins, silences - a verdict and actions (critical first, each naming the tool and arguments that fix it), plus one sheet image. Use it after changing effects with sound, transitions, music or audio settings, and when the user talks about the sound. About 20 s.',
  still: 'Render one finished frame at time t with every effect and return it as an image (and the clips active at t). Use it to check what you placed: face and head not covered, text readable and inside the frame, nothing stacked. Several stills = several calls in one step.',
};

let cached: { tools: ToolDecl[]; takes: Map<string, Set<string>> } | null = null;

/** edit_clips for the chat: only the clip ops and their keys, fewer top-level switches. */
function chatEditSchema(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    plan: {
      type: 'string',
      description: `required when the batch adds ${PLAN_FROM} or more clips: the plan, one short line per item: time, shot and its framing, what and why, where it goes (above the head / behind the person / split / camera inside shot N). Not shown to the user.`,
    },
  };
  for (const k of ['ops', 'snap']) if (props[k]) out[k] = props[k];
  const ops = out.ops as { items?: { properties?: Record<string, Record<string, unknown>> } } | undefined;
  if (ops?.items?.properties) {
    const p = Object.fromEntries(CHAT_OP_KEYS.filter((k) => ops.items!.properties![k]).map((k) => [k, { ...ops.items!.properties![k] }]));
    p.op = { type: 'string', enum: CHAT_OPS, description: 'add | update | move | remove | swap | preset' };
    if (p.track) p.track = { type: 'string', description: 'leave it out (the effect\'s own row); "new" only to stack two graphics on purpose' };
    out.ops = { ...ops, items: { ...ops.items, properties: p } };
  }
  return out;
}

function declarations(listed: ListedTool[]) {
  const tools: ToolDecl[] = [];
  const takes = new Map<string, Set<string>>();
  for (const t of listed) {
    if (!ALLOWED.has(t.name)) continue;
    let props = { ...(t.inputSchema.properties ?? {}) };
    takes.set(t.name, new Set(Object.keys(props)));
    if (!OFFERED.has(t.name)) continue;
    for (const k of FILLED) delete props[k];
    for (const k of ['dry_run', 'time']) delete props[k];
    if (t.name === 'edit_clips') props = chatEditSchema(props);
    // several effects or sticker words in one call: one step instead of one per effect
    if (t.name === 'describe_effect') props = { names: { type: 'array', items: { type: 'string' }, maxItems: 6, description: 'one or more effect names, e.g. ["split-screen", "kinetic"]' } };
    if (t.name === 'search_emojis') props = { queries: { type: 'array', items: { type: 'string' }, maxItems: 6, description: 'English words, one search each, e.g. ["chat", "robot"]' } };
    const required = (t.inputSchema.required ?? []).filter((r) => r in props);
    tools.push({
      name: t.name,
      description: DESCRIPTIONS[t.name] ?? t.description ?? t.name,
      parameters: { ...t.inputSchema, properties: props, ...(required.length ? { required } : { required: undefined }) },
    });
  }
  tools.push(...LOCAL_DECLS);
  // the registry order of CHAT_TOOLS
  tools.sort((a, b) => CHAT_TOOLS.indexOf(a.name as never) - CHAT_TOOLS.indexOf(b.name as never));
  return { tools, takes };
}

/** Shortest text an add op gets (s). */
const MIN_TEXT = 1.2;

/** Op names a model writes for the six clip ops. */
const OP_ALIASES: Record<string, string> = {
  add_clip: 'add', insert: 'add', create: 'add', new: 'add', append: 'add',
  update_clip: 'update', edit: 'update', modify: 'update', change: 'update', set: 'update', patch: 'update', restyle: 'update',
  move_clip: 'move', shift: 'move', retime: 'move',
  remove_clip: 'remove', delete: 'remove', delete_clip: 'remove', del: 'remove', drop: 'remove',
  swap_effect: 'swap', replace: 'swap', apply_preset: 'preset', set_preset: 'preset',
};
/** Keys of an op that are not effect params (anything else at the top of an add / update op is a param). */
const OP_FIELDS = new Set(['op', 'clipId', 'fx', 'start', 'end', 'track', '_label', 'enabled', 'params', 'preset', 'ref', 'kind', 'row', 'name', 'position', 'to', 'hidden', 'lock', 'mute', 'solo', 'gain_db', 'delete_clips']);

/**
 * What a model commonly gets wrong in a call, fixed before it runs: op aliases ("delete" -> "remove"), `id` used for
 * the clip id, effect params written next to op instead of inside params, `type` / `effect` for fx. The tool still
 * validates everything; this only spares a failed step.
 */
export function normaliseArgs(name: string, args: Record<string, unknown>): Record<string, unknown> {
  if (name === 'get_transcript' && args.words === undefined) return { ...args, words: false };
  // frames to look at stay in the conversation for every later step: small ones, at most 4 per call
  if (name === 'grab_frame') {
    const times = Array.isArray(args.times) ? args.times.slice(0, 4) : args.times;
    return { ...args, ...(times !== undefined ? { times } : {}), width: Math.min(Number(args.width) || 240, 360) };
  }
  if (name !== 'edit_clips' || !Array.isArray(args.ops)) return args;
  const ops = args.ops.map((raw) => {
    if (!raw || typeof raw !== 'object') return raw;
    const o = { ...(raw as Record<string, unknown>) };
    if (typeof o.op === 'string') {
      const k = o.op.trim().toLowerCase();
      o.op = OP_ALIASES[k] ?? k;
    } else if (o.op === undefined) o.op = o.clipId ? 'update' : 'add';
    if (!o.fx && typeof o.effect === 'string') (o.fx = o.effect), delete o.effect;
    if (!o.fx && typeof o.type === 'string') (o.fx = o.type), delete o.type;
    if (o.op !== 'add' && !o.clipId && typeof o.clip_id === 'string') (o.clipId = o.clip_id), delete o.clip_id;
    if (o.op !== 'add' && !o.clipId && typeof o.id === 'string') (o.clipId = o.id), delete o.id;
    if (o.params && typeof o.params === 'object' && !Array.isArray(o.params)) {
      // stray whitespace and line breaks at the end of a value ("#FFD700\n") fail validation
      o.params = Object.fromEntries(Object.entries(o.params as Record<string, unknown>).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
    }
    if (o.op === 'add' || o.op === 'update') {
      const extra = Object.keys(o).filter((k) => !OP_FIELDS.has(k) && k !== 'id' && k !== 'clip_id');
      if (extra.length) {
        const params = { ...((o.params && typeof o.params === 'object' ? o.params : {}) as Record<string, unknown>) };
        for (const k of extra) {
          if (!(k in params)) params[k] = o[k];
          delete o[k];
        }
        o.params = params;
      }
    }
    if (o.op === 'add' && o.fx === 'text' && o.params && typeof o.params === 'object') {
      const params = o.params as Record<string, unknown>;
      if (typeof params.text === 'string' && params.fit !== 'wrap') params.text = twoLines(params.text);
    }
    // a text on screen for less than a second cannot be read
    if (o.op === 'add' && (o.fx === 'text' || o.fx === 'kinetic') && typeof o.start === 'number' && typeof o.end === 'number' && o.end - o.start < MIN_TEXT) o.end = Math.round((o.start + MIN_TEXT) * 1000) / 1000;
    return o;
  });
  return { ...args, ops };
}

/** A one-line title longer than ~18 characters, broken in two lines at the space nearest the middle: one long
 *  line shrinks to fit the width and reads small on a phone. */
export function twoLines(text: string): string {
  const t = text.trim();
  if (t.length <= 18 || t.includes('|') || !t.includes(' ')) return text;
  const mid = t.length / 2;
  let best = -1;
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return `${t.slice(0, best).trim()}|${t.slice(best + 1).trim()}`;
}

type Json = Record<string, unknown>;

/** describe_effect for the chat: what to use it for, how to place it, its params in one short line each. */
function compactEffect(e: Json): Json {
  const params = Array.isArray(e.params)
    ? (e.params as Json[]).map((p) => {
        const help = typeof p.help === 'string' ? p.help.split(';')[0] : undefined;
        return {
          key: p.key,
          ...(help && help !== p.label ? { help } : {}),
          type: p.type,
          default: p.default,
          ...(p.min !== undefined ? { min: p.min, max: p.max } : {}),
          ...(p.unit && !/^(number|one of the options)$/.test(String(p.unit)) ? { unit: p.unit } : {}),
          ...(p.options ? { options: p.option_help ?? p.options } : {}),
          ...(p.relative ? { relative: true } : {}),
        };
      })
    : e.params;
  const keep = ['name', 'track', 'purpose', 'use_when', 'avoid_when', 'status', 'depth', 'duration', 'position', 'media', 'example'];
  const out: Json = Object.fromEntries(keep.filter((k) => e[k] !== undefined && e[k] !== '').map((k) => [k, e[k]]));
  out.params = params;
  out.every_clip = 'also takes opacity, fade_in, fade_out (s), sfx ("off")';
  if (Array.isArray(e.presets) && e.presets.length) out.presets = (e.presets as Json[]).map((p) => p.id).slice(0, 30);
  return out;
}

/** Long answers made compact for the chat's model. */
export function compactResult(name: string, result: unknown): unknown {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return result;
  const r = result as Json;
  if (name === 'describe_effect') return compactEffect(r);
  if (name === 'get_timeline') {
    const { shots, ...rest } = r;
    return { ...rest, shots: Array.isArray(shots) ? (shots as Json[]).map((s) => ({ start: s.start, end: s.end })) : shots };
  }
  if (name === 'get_project') {
    const rest = { ...r };
    for (const k of ['media', 'versions', 'history', 'revs', 'active_version', 'default_version', 'source', 'wordsSource']) delete rest[k];
    return rest;
  }
  if (name === 'list_presets' && Array.isArray(r.presets)) return { ...r, presets: (r.presets as Json[]).map((p) => ({ id: p.id, group: p.group, params: p.params })) };
  if (name === 'list_effects' && Array.isArray(r.effects)) {
    const rest = { ...r };
    delete rest.categories;
    delete rest.source;
    return { ...rest, effects: (r.effects as Json[]).slice(0, 12) };
  }
  return result;
}

/** Cut a long answer (a long transcript) to `max` characters, saying so. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n... [cut: ${text.length - max} more characters; ask for less, e.g. find_phrase instead of the whole transcript]`;
}
/** Clips a batch adds. */
const addsIn = (ops: unknown[]) => ops.filter((x) => x && typeof x === 'object' && (x as Record<string, unknown>).op === 'add').length;

/** A file name from a title: letters, digits and dashes, at most 40 characters. */
function slug(title: string): string {
  const s = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'image';
}

const IMG_EXT = /\.(jpe?g|png|webp|gif)$/i;

export interface OpenToolsOptions {
  project: string;
  version?: string;
  maxChars: number;
  /** the model's provider: research runs through it (absent = no research) */
  provider?: ChatProvider | null;
  /** urls the user wrote in this conversation: research and import_link take only these */
  userUrls?: string[];
  /** edits that add clips need analyze_video first in the turn (default true) */
  analysisFirst?: boolean;
}

/**
 * Open the tools of one chat turn: as `actor`, on `project` (and the editor tab's `version`). Calls outside the
 * curated set are refused without running.
 */
export async function openTools(studio: Studio, actor: Actor, o: OpenToolsOptions): Promise<ToolSession> {
  const server = createMcpServer(studio, actor, { via: 'chat' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: 'reel-chat', version: VERSION });
  await client.connect(b);
  if (!cached) cached = declarations((await client.listTools()).tools as ListedTool[]);
  const { tools, takes } = cached;
  const userUrls = new Set((o.userUrls ?? []).flatMap((u) => urlsIn(u)));
  let analyzed = false;
  let bounds: Bounds | null = null;
  let kinds: FxKinds | null = null;
  const found = new Map<string, WebImage>();
  let foundN = 0;

  const readPlan = async (): Promise<{ effects: RoomClip[] } | null> => {
    try {
      const read = (await client.callTool({ name: 'get_plan', arguments: { id: o.project, ...(o.version ? { version: o.version } : {}) } })) as { isError?: boolean; content?: { type: string; text?: string }[] };
      if (read.isError) return null;
      return JSON.parse(read.content?.find((c) => c.type === 'text')?.text ?? '') as { effects: RoomClip[] };
    } catch {
      return null;
    }
  };
  const catalogMaps = async () => {
    const cat = await studio.catalog.get();
    const tracks = new Map(cat.effects.map((e) => [e.name, String(e.track)]));
    const dur = new Map(cat.effects.map((e) => [e.name, Number((e as { default_duration?: number }).default_duration) || 3]));
    kinds ??= fxKinds(cat.effects as { name: string; track?: unknown; category?: unknown }[]);
    return { tracks, dur };
  };

  /** The batch with the captions moves a new text / graphic needs (chat/captionRoom.ts); as it came when the plan
   *  cannot be read (the tool then reports the real problem). */
  const withCaptionRoom = async (ops: Record<string, unknown>[], plan: { effects: RoomClip[] } | null) => {
    try {
      if (!plan) return ops;
      const { tracks, dur } = await catalogMaps();
      return makeRoomForCaptions(plan, ops, laneOf(tracks), (fx) => dur.get(fx) ?? 3);
    } catch {
      return ops;
    }
  };

  /** The chat's own tools. Their answers name files the way the user's client does (media:/...). */
  const local = async (name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<{ result: unknown; images?: { mimeType: string; data: string }[]; usage?: Usage }> => {
    if (name === 'analyze_video') {
      const plan = await readPlan();
      const { tracks } = await catalogMaps();
      const r = await runAs(actor, () => analyzeVideo(studio, o.project, { plan, laneOf: (fx) => tracks.get(fx) ?? 'overlay', sheet: args.sheet !== false }));
      analyzed = true;
      bounds = r.bounds;
      return { result: r.result, images: r.images };
    }
    if (name === 'research') {
      if (!o.provider?.ground) throw new HttpError(501, 'research is not available with this AI provider: say so to the user');
      const question = String(args.question ?? '').trim().slice(0, 2000);
      if (!question) throw new HttpError(400, 'give the question');
      const asked = Array.isArray(args.urls) ? args.urls.map(String) : [];
      const ok: string[] = [];
      const refused: string[] = [];
      for (const u of asked) {
        const norm = urlsIn(u)[0];
        if (norm && userUrls.has(norm)) ok.push(norm);
        else refused.push(u);
      }
      const video = ok.find(isYouTube);
      const pages = ok.filter((u) => u !== video);
      const g = await o.provider.ground({
        prompt: `${question}\n\nAnswer in English, factual and short (at most 250 words), for a video editor who will use it to edit a short talking video.`,
        urls: video ? [] : pages,
        ...(video ? { video } : {}),
        signal: signal ?? AbortSignal.timeout(120_000),
      });
      return {
        result: {
          answer: g.text,
          sources: g.sources,
          ...(video && pages.length ? { note: 'a video is watched alone: ask again for the pages' } : {}),
          ...(refused.length ? { not_read: `${refused.join(', ')}: only links the user wrote are read` } : {}),
        },
        usage: g.usage,
      };
    }
    if (name === 'find_images') {
      const list = await searchOpenImages(String(args.query ?? ''), { signal: signal ?? AbortSignal.timeout(20_000) });
      const shown = list.map((img) => ({ ...img, ref: `w${++foundN}` }));
      for (const img of shown) found.set(img.ref, img);
      const sheet = await thumbSheet(shown);
      return {
        result: shown.length
          ? {
              results: shown.map((x) => ({ ref: x.ref, title: x.title, ...(x.width ? { size: `${x.width}x${x.height}` } : {}), license: x.license, credit_needed: !!x.attribution })),
              ...(sheet ? { thumbnails: `one image, left to right then top to bottom: ${shown.map((x) => x.ref).join(', ')}` } : {}),
              next: 'add_web_image {ref} for the one that shows the idea best (look at the thumbnails); CC0 / public domain need no credit',
            }
          : { results: [], hint: 'nothing found with an open licence: try other English words, or tell the user' },
        ...(sheet ? { images: [sheet] } : {}),
      };
    }
    if (name === 'add_web_image') {
      const img = found.get(String(args.ref ?? '').trim());
      if (!img) throw new HttpError(400, `no image "${String(args.ref ?? '')}" from find_images in this message: search first and use one of its refs`);
      const ref = await runAs(actor, () => studio.projects.resolve(o.project));
      const ext = IMG_EXT.exec(new URL(img.url).pathname)?.[0]?.toLowerCase() ?? '.jpg';
      const fileName = `${slug(img.title)}${ext}`;
      let added: Awaited<ReturnType<typeof addAsset>>;
      let note: string | undefined;
      try {
        added = await runAs(actor, () => addAsset(studio, o.project, { url: img.url, name: fileName }, { actor }));
      } catch {
        added = await runAs(actor, () => addAsset(studio, o.project, { url: img.thumbnail, name: `${slug(img.title)}.jpg` }, { actor }));
        note = 'the full image could not be downloaded: this is its smaller preview (fine for a split or a card, soft as a full-frame cutaway)';
      }
      await recordSource(ref.dir, {
        file: added.name,
        origin: 'open-licence',
        ...(img.provider ? { library: img.provider } : {}),
        at: new Date().toISOString(),
        title: img.title,
        url: img.url,
        license: img.license,
        ...(img.license_url ? { license_url: img.license_url } : {}),
        ...(img.source_page ? { source_page: img.source_page } : {}),
        ...(img.creator ? { creator: img.creator } : {}),
        attribution: img.attribution,
      });
      return {
        result: {
          path: added.path,
          use: added.use,
          license: img.license,
          ...(img.attribution ? { credit: img.attribution, credit_note: 'CC BY: tell the user to put this credit in the post description' } : {}),
          ...(note ? { note } : {}),
        },
      };
    }
    if (name === 'import_link') {
      const norm = urlsIn(String(args.url ?? ''))[0];
      if (!norm || !userUrls.has(norm)) throw new HttpError(400, 'only a link the user wrote in this conversation can be imported, and only when they asked to use it');
      const ref = await runAs(actor, () => studio.projects.resolve(o.project));
      const platform = socialPlatform(norm);
      let added: Awaited<ReturnType<typeof addAsset>>;
      if (platform) {
        const dir = path.join(ref.dir, 'renders', `link-${randomBytes(5).toString('hex')}`);
        try {
          const file = await downloadPlatformVideo(norm, dir);
          const name = typeof args.name === 'string' && args.name.trim() ? `${slug(args.name.replace(/\.\w+$/, ''))}${path.extname(file)}` : `${slug(platform)}-link${path.extname(file)}`;
          added = await runAs(actor, () => addAsset(studio, o.project, { path: file, name }, { actor }));
        } finally {
          await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
        }
      } else {
        added = await runAs(actor, () => addAsset(studio, o.project, { url: norm, ...(typeof args.name === 'string' && args.name.trim() ? { name: args.name.trim() } : {}) }, { actor }));
      }
      await recordSource(ref.dir, { file: added.name, origin: 'user-link', at: new Date().toISOString(), url: norm, note: "the user's own link, used at their request: the rights are the user's responsibility" });
      return { result: { path: added.path, kind: added.kind, use: added.use, note: 'tell the user the file comes from their link and that having the rights to use it is their responsibility' } };
    }
    throw new HttpError(400, `unknown tool ${name}`);
  };

  const session: ToolSession = {
    tools,
    graphic: (fx) => fx !== 'captions' && !!kinds && !kinds.camera.has(fx) && !kinds.transition.has(fx),
    async call(name, rawArgs, signal) {
      const t0 = performance.now();
      const done = (r: Omit<ToolRun, 'ms' | 'id'>): ToolRun => ({ id: '', ...r, ms: Math.round(performance.now() - t0) });
      const refuse = (text: string) => done({ name, result: text, text, isError: true });
      if (!ALLOWED.has(name)) return refuse(`unknown tool "${name}": the tools are ${CHAT_TOOLS.join(', ')}`);
      const args: Record<string, unknown> = normaliseArgs(name, { ...(rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) });
      for (const k of FILLED) delete args[k];

      if (LOCAL_TOOLS.has(name)) {
        try {
          const r = await local(name, args, signal);
          const result = studio.paths.clientDeep(r.result);
          // the analysis is the one long answer worth its size (shots, faces, every word with its time)
          const text = clip(JSON.stringify(result), name === 'analyze_video' ? Math.max(o.maxChars, 40_000) : o.maxChars);
          return done({ name, result: text.length < JSON.stringify(result).length ? text : result, text, isError: false, ...(r.images?.length ? { images: r.images } : {}), ...(r.usage ? { usage: r.usage } : {}) });
        } catch (err) {
          const e = err as Error & { statusCode?: number };
          return refuse(e?.message ? String(e.message).slice(0, 400) : String(err));
        }
      }

      const many = name === 'describe_effect' ? 'names' : name === 'search_emojis' ? 'queries' : null;
      if (many && Array.isArray(args[many])) {
        const items = (args[many] as unknown[]).map(String).filter(Boolean).slice(0, 6);
        const one = name === 'describe_effect' ? 'name' : 'query';
        const runs = await Promise.all(items.map((x) => session.call(name, { [one]: x }, signal)));
        const result = Object.fromEntries(items.map((x, i) => [x, runs[i]!.result]));
        const text = clip(JSON.stringify(result), o.maxChars);
        return done({ name, result: text.length < JSON.stringify(result).length ? text : result, text, isError: runs.length > 0 && runs.every((r) => r.isError) });
      }
      const keys = takes.get(name);
      if (keys?.has('id')) args.id = o.project;
      if (keys?.has('version') && o.version) args.version = o.version;
      let plan: string | undefined;
      let fixed: string[] = [];
      if (name === 'edit_clips') {
        if (typeof args.plan === 'string' && args.plan.trim()) plan = args.plan.trim().slice(0, 3000);
        delete args.plan;
        if (Array.isArray(args.ops)) {
          const adds = addsIn(args.ops);
          if (adds && o.analysisFirst !== false && !analyzed) return refuse('nothing was saved: call analyze_video first (shots, cuts, framing, where the face is), then plan and send this batch again');
          if (adds >= PLAN_FROM && !plan) return refuse(`nothing was saved: a batch that adds ${PLAN_FROM} or more clips needs its plan in "plan" (one short line per item: time, shot and framing, what and why, where it goes). Send it again with the plan`);
          const current = await readPlan();
          if (!bounds) bounds = await runAs(actor, () => projectBounds(studio, o.project)).catch(() => null);
          if (!kinds) await catalogMaps().catch(() => undefined);
          if (bounds && kinds) {
            const r = applyRules(args.ops as Record<string, unknown>[], current, bounds, kinds);
            if (r.errors.length) return refuse(`nothing was saved, ${r.errors.length} op(s) break the editing rules:\n${r.errors.join('\n')}`);
            args.ops = r.ops;
            fixed = r.fixed;
          }
          args.ops = await withCaptionRoom(args.ops as Record<string, unknown>[], current);
        }
      }
      let res: { isError?: boolean; content?: { type: string; text?: string; data?: string; mimeType?: string }[] };
      try {
        res = (await client.callTool({ name, arguments: args }, undefined, { signal, timeout: 180_000 })) as typeof res;
      } catch (err) {
        const text = String((err as Error)?.message ?? err);
        return done({ name, result: text, text, isError: true });
      }
      const content = res.content ?? [];
      const texts = content.filter((c) => c.type === 'text');
      let full = texts.map((c) => c.text ?? '').join('\n');
      let parsed: unknown;
      if (texts.length === 1 && !res.isError) {
        try {
          parsed = compactResult(name, JSON.parse(texts[0]!.text ?? ''));
          if (name === 'list_assets' && Array.isArray(parsed)) parsed = await withSources(parsed as Record<string, unknown>[]);
          if (fixed.length && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) parsed = { ...(parsed as Record<string, unknown>), rules_applied: fixed };
          full = JSON.stringify(parsed);
        } catch {
          parsed = undefined;
        }
      }
      const text = clip(full, o.maxChars);
      const result: unknown = parsed !== undefined && text === full ? parsed : text;
      const images = content
        .filter((c) => c.type === 'image' && typeof c.data === 'string')
        .slice(0, 2)
        .map((c) => ({ mimeType: c.mimeType ?? 'image/png', data: c.data! }));
      return done({ name, result, text, isError: !!res.isError, ...(images.length ? { images } : {}), ...(plan ? { plan } : {}), ...(fixed.length ? { fixed } : {}) });
    },
    async close() {
      await client.close().catch(() => undefined);
      await server.close().catch(() => undefined);
    },
  };
  return session;

  /** list_assets with where each outside file came from (licence, source, credit). */
  async function withSources(list: Record<string, unknown>[]) {
    try {
      const ref = await runAs(actor, () => studio.projects.resolve(o.project));
      const src = new Map((await readSources(ref.dir)).map((s) => [s.file, s]));
      return list.map((a) => {
        const s = src.get(String(a.name ?? ''));
        return s ? { ...a, origin: s.origin, ...(s.license ? { license: s.license } : {}), ...(s.attribution ? { credit: s.attribution } : {}), ...(s.note ? { note: s.note } : {}) } : a;
      });
    } catch {
      return list;
    }
  }
}
