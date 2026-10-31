// MCP tools that give a connected model ears (docs/AI.md "Listening"): the sound check of the edit with prioritised
// fixes, the listening timeline (what sounds when, sync of sounds to cuts, sounds on words) with an annotated sheet
// image, and listen_describe / match / find / compare for single sounds and recordings. Model-free measurements
// (studio/listen.py); project-scoped like every tool (services/listen.ts): the edit, a file of the project, its
// exports or finals - nothing else. Rate limited per token like the scene tools.
import { promises as fs } from 'node:fs';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { ListenService, type ListenCommand } from '../services/listen.js';
import { soundGuide, SOUND_GUIDE_TOPICS } from '../services/soundGuide.js';
import { HttpError } from '../types.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const LISTEN_TOOL_NAMES = ['check_sound', 'listen_timeline', 'listen_describe', 'listen_match', 'listen_find', 'listen_compare', 'get_sound_guide'];

const services = new WeakMap<Studio, ListenService>();
export const listenService = (studio: Studio): ListenService => {
  let s = services.get(studio);
  if (!s) services.set(studio, (s = new ListenService(studio)));
  return s;
};

const secs = z.number().min(0);
const fileSource = z
  .object({
    asset: z.string().optional().describe('a file of the project (list_assets name or path)'),
    export: z.string().optional().describe('an export of the project, its file name (list_downloads)'),
    final: z.string().optional().describe('a version id: its final render'),
    source: z.boolean().optional().describe('true: the project\'s original video'),
    start: secs.optional().describe('seconds of that file to start at'),
    end: secs.optional().describe('seconds of that file to end at'),
  })
  .strict();
const anySource = fileSource
  .extend({ edit: z.boolean().optional().describe('true: the edit itself, mixed exactly as the export mixes it (default)') })
  .strict()
  .describe('what to listen to: edit: true (default), or one of asset / export / final / source; start / end narrow it');

export function registerListenTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; projectId: z.ZodString; actor: Actor }) {
  const { safe, projectId, actor } = h;
  const svc = listenService(studio);
  const text = (v: unknown): CallToolResult['content'][number] => ({ type: 'text', text: JSON.stringify(v) });

  const run = async (cmd: ListenCommand, id: string, input: Record<string, unknown>, sheet = false) => {
    const { done } = await svc.run(actor, id, cmd, input, { sheet });
    return done;
  };
  const withSheet = async (r: Record<string, unknown>, body: Record<string, unknown>): Promise<CallToolResult> => {
    const content: CallToolResult['content'] = [text(body)];
    const sh = r.sheet as { file?: string; url?: string } | undefined;
    if (sh?.file) {
      const data = await fs.readFile(sh.file).catch(() => null);
      if (data) content.push({ type: 'image', data: data.toString('base64'), mimeType: 'image/png' });
    }
    return { content };
  };

  server.registerTool(
    'check_sound',
    {
      title: 'Sound check of the edit (or of an export)',
      description:
        'You cannot hear: this listens for you. The sound check of the edit - mixed exactly as the export mixes it, read as its parts (voice, music, effects) - or of an export / final file (source). ' +
        'Returns a verdict (ready / close / needs work), every check with its measured value, range and status (loudness and true peak against the plan\'s target, clipping, silence at the start / end / inside, ' +
        'music level under the voice, effects on top of words, placed sounds landing on their moment, clicks where the cut joins pieces, loudness range, placement rules against cuts, effects against the music bed, the ending, mono, density) ' +
        'and "actions": the fixes, critical first, each naming the tool and the arguments that make it. Also the listening sheet as an image (waveforms of the parts, spectrogram, loudness, words, cuts coloured by sync). ' +
        'Run it after every sound change and before export; fix the critical and major actions and run it again. Takes 5-30 s (a job; a 30 s edit about 20 s). get_sound_guide topic "fix" maps every action to its tool.',
      inputSchema: { id: projectId, source: anySource.optional(), image: z.boolean().optional().describe('the listening sheet image (default true)') },
    },
    safe(async ({ id, source, image }: { id: string; source?: Record<string, unknown>; image?: boolean }) => {
      const r = await run('check', id, { source: source ?? { edit: true } }, image !== false);
      const rows = (r.rows as Record<string, unknown>[] | undefined)?.map((x) => ({ metric: x.metric, value: x.value, unit: x.unit, range: x.range, status: x.status, weight: x.weight, why: x.why })) ?? [];
      return withSheet(r, {
        verdict: r.verdict, score: r.score, critical: r.critical, major: r.major, summary: r.summary, actions: r.actions, rows,
        loudness: r.loudness, measured_on: r.source === 'parts' ? 'the edit\'s parts (voice, music, effects)' : 'the mix as one file', seconds: r.seconds,
        next: (r.actions as unknown[] | undefined)?.length ? 'make the critical / major fixes (each action names its tool), then check_sound again' : 'nothing to fix: export when ready',
      });
    }),
  );

  server.registerTool(
    'listen_timeline',
    {
      title: 'Listen through the edit, second by second',
      description:
        'The listening timeline of the edit (default) or a file of the project: sound events (hits and swells with time, level over the bed, brightness), loudness (integrated, true peak, range, a momentary curve), ' +
        'silent gaps, a beat grid when there is music, every cut with the sound that answers it (offset ms, + = after the picture; OK within one frame, near within 100 ms, swell, none) and what random cuts would score (chance), ' +
        'every sound the edit places and whether it was heard on its moment, effects on top of words, music and effects levels against the voice, and a plain-text transcript. ' +
        'start / end (seconds) zoom on a stretch. Also the listening sheet as an image. Use it to see WHERE a check_sound action is, and after a change to see that it landed.',
      inputSchema: { id: projectId, source: anySource.optional(), image: z.boolean().optional().describe('the listening sheet image (default true)') },
    },
    safe(async ({ id, source, image }: { id: string; source?: Record<string, unknown>; image?: boolean }) => {
      const r = await run('timeline', id, { source: source ?? { edit: true } }, image !== false);
      const { sheet: _s, ...body } = r;
      return withSheet(r, body);
    }),
  );

  server.registerTool(
    'listen_describe',
    {
      title: 'What does this sound like?',
      description:
        'One sound, or a stretch of a file of the project, in words and numbers: length, attack, decay, brightness, tonal or noisy, pitch glide, the note it rings on, loudness and true peak, ' +
        'and what it sounds most like among the product\'s own kinds of sound (click, tap, pop, knock, whoosh, chime, impact, riser, water drop, glitch...) with a confidence. ' +
        'Long audio gets a content outline instead (speech / music / noise / silence per second, heuristic). source = asset, export, final or source: true; start / end narrow it. ' +
        'Use it before choosing a sound the user uploaded, or to say what a stretch of the edit contains. Model-free: taste is not measured.',
      inputSchema: { id: projectId, source: fileSource },
    },
    safe(async ({ id, source }: { id: string; source: Record<string, unknown> }) => h.json(await run('describe', id, { source }))),
  );

  server.registerTool(
    'listen_match',
    {
      title: 'Does it sound like ...?',
      description:
        'How well a plain description fits a sound of the project: query = "a soft wooden knock", "a bright short whoosh", "a deep punchy hit" (sound words + attributes like short, soft, bright, dark, deep, tonal, rising). ' +
        'Returns strong / plausible / weak / no match with a score, which words held and which did not, words it did not understand; alts = other descriptions to rank against. English words (translate the user\'s).',
      inputSchema: { id: projectId, source: fileSource, query: z.string().min(2).max(300), alts: z.array(z.string().max(200)).max(8).optional() },
    },
    safe(async ({ id, source, query, alts }: { id: string; source: Record<string, unknown>; query: string; alts?: string[] }) => h.json(await run('match', id, { source, query, alts }))),
  );

  server.registerTool(
    'listen_find',
    {
      title: 'Find the best moments in a recording',
      description:
        'The best moments inside a long recording of the project (a take of claps, knocks, key presses, a foley session): query = a plain description, or like = another file (or trim) of the project to find moments that sound like it. ' +
        'Returns trims (start / end seconds of that file) with a score and clean = starts and ends quietly; a "head cut" / "tail cut" trim starts or ends inside a sound. ' +
        'Place a trim with place_media {asset, in: start, out: end} or add it to a sound pack.',
      inputSchema: { id: projectId, source: fileSource, query: z.string().max(300).optional(), like: fileSource.optional(), top: z.number().int().min(1).max(20).optional() },
    },
    safe(async ({ id, source, query, like, top }: { id: string; source: Record<string, unknown>; query?: string; like?: Record<string, unknown>; top?: number }) =>
      h.json(await run('find', id, { source, query, like, top })),
    ),
  );

  server.registerTool(
    'listen_compare',
    {
      title: 'A / B two sounds',
      description:
        'Compare two sounds of the project (two files, or two trims of one file with start / end): the measured differences in words (louder, brighter, longer, softer attack, rings longer, more tonal, more low end, over -1 dBTP) ' +
        'and a profile distance (under 1 = near twins, over 3 = different sounds); with query, which one fits the description better. Use it to choose between candidates or to check a change.',
      inputSchema: { id: projectId, a: fileSource, b: fileSource, query: z.string().max(300).optional() },
    },
    safe(async ({ id, a, b, query }: { id: string; a: Record<string, unknown>; b: Record<string, unknown>; query?: string }) => h.json(await run('compare', id, { a, b, query }))),
  );

  server.registerTool(
    'get_sound_guide',
    {
      title: 'How to listen and fix sound',
      description: `The short guide to listening and fixing sound, by topic: ${SOUND_GUIDE_TOPICS.join(', ')}. Default: listen + check. Ask only for the topic of the step you are on.`,
      inputSchema: { topics: z.array(z.enum(SOUND_GUIDE_TOPICS)).max(6).optional() },
    },
    safe(async ({ topics }: { topics?: string[] }) => {
      await studio.scenes.gate(actor, 'get_sound_guide');
      const g = soundGuide(topics);
      if (g === null) throw new HttpError(400, `unknown topic: give some of ${SOUND_GUIDE_TOPICS.join(', ')}`);
      return { content: [{ type: 'text', text: g }] };
    }),
  );

  server.registerPrompt(
    'fix_sound',
    {
      title: 'Check and fix the sound of an edit',
      description: 'Listen to the edit, fix what the sound check finds, check again.',
      argsSchema: { id: z.string().describe('project id') },
    },
    ({ id }) => ({
      messages: [{
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text:
            `Check and fix the sound of project ${id}. You cannot hear: every claim about the sound needs a number from these tools. ` +
            `1. check_sound {id: "${id}"} and look at the sheet. 2. For each critical and major action: listen_timeline {id, start, end} around it when you need to see it, then make the fix the action names (get_sound_guide topic "fix"). ` +
            '3. check_sound again and compare. 4. Tell the user what changed, with the numbers before and after, and what was left as it is and why.',
        },
      }],
    }),
  );
}
