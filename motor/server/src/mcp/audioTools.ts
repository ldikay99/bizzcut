// Sound tools: the editor's bed lanes (Voice / Music / SFX mute and gain), its Audio panel (voice processing, music and
// its arrangement), and the Voice piece inspector (gain, mute, offset of a piece's voice). Only the given keys change;
// every value is checked and the error says the allowed range. One revision (one undo step) per call.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { mediaScope, type Actor } from '../services/scope.js';
import { setBeds, setMusic, setPieceAudio, setVoiceAudio, VOICE_FX, VOICE_PRESETS } from '../services/audioEdits.js';
import { HttpError } from '../types.js';
import type { ScopedSafe } from './trimTools.js';

export const AUDIO_TOOL_NAMES = ['set_audio_beds', 'set_voice_audio', 'set_music', 'set_piece_audio'];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const projectId = z.string().describe('project id from list_projects / open_project');
const baseRev = z.number().int().min(0).nullable().optional().describe('optional: the plan revision you read (get_project "rev")');
const bed = z.object({ mute: z.boolean().optional(), gain_db: z.number().optional().describe('dB, -60 to 24 (the editor slider: -24 to +12), 0 = as mixed') }).optional();
const nullable = <T extends z.ZodTypeAny>(t: T) => t.nullable().optional();

export function registerAudioTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }) {
  const { safe, actor } = h;
  const inProject = async (id: string, obj: unknown) => {
    const m = await mediaScope(studio, actor, await studio.projects.resolve(id));
    const problems = m?.object(obj, '') ?? [];
    if (problems.length) throw new HttpError(400, `${problems.length} problem${problems.length === 1 ? '' : 's'}, nothing was saved:\n${problems.map((p) => `${p.path}: ${p.msg}${p.hint ? ` -> ${p.hint}` : ''}`).join('\n')}`, { errors: problems });
  };

  server.registerTool(
    'set_audio_beds',
    {
      title: 'Mute or level the voice, music and sound design',
      description:
        'The audio beds of the mix, like the switches on the Voice, Music and SFX lanes: mute and gain_db of voice (the main recording), music (the background track) and sfx (the automatic sound design). ' +
        'Example: music 3 dB quieter and no sound design -> {music: {gain_db: -3}, sfx: {mute: true}}. Applied in the live soundtrack and the export. Audio clip rows (audio, audio-2...) use update_row.',
      inputSchema: { id: projectId, voice: bed, music: bed, sfx: bed, base_rev: baseRev },
    },
    safe(async ({ id, base_rev, ...beds }: { id: string; base_rev?: number | null; voice?: object; music?: object; sfx?: object }) => json(await setBeds(studio, id, beds as never, base_rev))),
  );

  server.registerTool(
    'set_voice_audio',
    {
      title: 'Voice processing and mix settings',
      description:
        'Change the voice clean-up and the mix (plan.audio), key by key (null = back to the default): voice_preset (' + VOICE_PRESETS.join(' | ') + '), denoise, dereverb, deess, deplosive, mud, compress (0-1), ' +
        'pauses (0-20 dB), hpf (20-200 Hz), declick, voice_lufs (-24..-8), voice_ceiling (-6..0), rider (0-1), room_tone ("auto" | "off" | dB), crossfade_ms (2-200), ' +
        `voice_fx (a look for the whole voice or a list of {preset, start, end, mix, fade}: ${VOICE_FX.join(', ')}), sounds (free sound placements [{t, sound, gain_db, align}]). ` +
        'Voice settings re-process the voice on the next cut; mix settings (rider, room_tone, voice_fx, sounds) only change the mix.',
      inputSchema: {
        id: projectId,
        voice_preset: nullable(z.enum(VOICE_PRESETS as [string, ...string[]])),
        denoise: nullable(z.number()), dereverb: nullable(z.number()), deess: nullable(z.number()), deplosive: nullable(z.number()), mud: nullable(z.number()), compress: nullable(z.number()),
        pauses: nullable(z.number()), hpf: nullable(z.number()), declick: nullable(z.boolean()), voice_lufs: nullable(z.number()), voice_ceiling: nullable(z.number()),
        rider: nullable(z.number()), room_tone: nullable(z.union([z.literal('auto'), z.literal('off'), z.number()])), crossfade_ms: nullable(z.number()),
        voice_fx: nullable(z.union([z.string(), z.array(z.record(z.string(), z.unknown()))])),
        sounds: nullable(z.array(z.record(z.string(), z.unknown()))),
        base_rev: baseRev,
      },
    },
    safe(async ({ id, base_rev, ...patch }: { id: string; base_rev?: number | null } & Record<string, unknown>) => json(await setVoiceAudio(studio, id, patch, base_rev))),
  );

  server.registerTool(
    'set_music',
    {
      title: 'Background music and its arrangement',
      description:
        'Choose the music (file from list_music, or an audio file of the project) and shape it, key by key (null = back to the default; remove: true removes the music): ' +
        'under_voice (0-24 LU under the voice, default 9), duck (0-12 dB while someone talks), carve (0-12 dB EQ dip for the voice), hits (edit times the music hits on), drops ([[from, to]]: it cuts out and slams back), ' +
        'ending (fade | cut), duck_mode (speech | compressor), duck_db, duck_attack / duck_hold / duck_release (ms), build (high-pass build before each drop), builds ([[from, to]]), stops (tape stops: t or [t, resume]), stop_len, riser. ' +
        'Unlike set_settings music, the other keys stay as they are.',
      inputSchema: {
        id: projectId,
        file: z.string().optional().describe('path from list_music or of an audio asset'),
        under_voice: nullable(z.number()), duck: nullable(z.number()), carve: nullable(z.number()),
        hits: nullable(z.array(z.number())), drops: nullable(z.array(z.array(z.number()))), ending: nullable(z.enum(['fade', 'cut'])),
        duck_mode: nullable(z.enum(['speech', 'compressor'])), duck_db: nullable(z.number()), duck_attack: nullable(z.number()), duck_hold: nullable(z.number()), duck_release: nullable(z.number()),
        build: nullable(z.boolean()), builds: nullable(z.array(z.array(z.number()))), stops: nullable(z.array(z.union([z.number(), z.array(z.number())]))), stop_len: nullable(z.number()), riser: nullable(z.boolean()),
        remove: z.boolean().optional().describe('true removes the music'),
        base_rev: baseRev,
      },
    },
    safe(async ({ id, base_rev, remove, ...patch }: { id: string; base_rev?: number | null; remove?: boolean } & Record<string, unknown>) =>
      json(await setMusic(studio, id, patch, { remove, base_rev, inProject: (m) => inProject(id, m) })),
    ),
  );

  server.registerTool(
    'set_piece_audio',
    {
      title: 'Voice of a footage piece',
      description:
        "Change the voice of one or more footage pieces (list_pieces indexes), like the Voice piece inspector: gain_db (dB, -60 to 24; the inspector offers -24 to +12), mute_audio, audio_offset (s, + = the voice later than the picture, within +-10; " +
        'fixes a piece out of sync). null = back to the default. One edl revision (undo restores it) and a re-cut job (wait: true waits for it). The source video is never modified.',
      inputSchema: {
        id: projectId,
        piece: z.number().int().min(0).optional().describe('0-based piece index (list_pieces)'),
        pieces: z.array(z.number().int().min(0)).max(500).optional().describe('several pieces at once'),
        gain_db: nullable(z.number()),
        mute_audio: nullable(z.boolean()),
        audio_offset: nullable(z.number()),
        base_rev: z.string().nullable().optional().describe('optional: the edl revision you read (get_project "revs.edl")'),
        wait: z.boolean().optional().describe('wait until the re-cut finishes'),
      },
    },
    safe(async (a: { id: string; piece?: number; pieces?: number[]; gain_db?: number | null; mute_audio?: boolean | null; audio_offset?: number | null; base_rev?: string | null; wait?: boolean }, extra: { signal: AbortSignal }) => {
      const list = [...(a.piece !== undefined ? [a.piece] : []), ...(a.pieces ?? [])];
      const r = await setPieceAudio(studio, a.id, list, { gain_db: a.gain_db, mute_audio: a.mute_audio, audio_offset: a.audio_offset }, { base_rev: a.base_rev });
      let job = r.job;
      if (a.wait) job = await Promise.race([studio.jobs.wait(job.id), new Promise<typeof job>((res) => extra.signal.addEventListener('abort', () => res(studio.job(job.id)), { once: true }))]);
      return json({ pieces: r.pieces, job: { jobId: job.id, kind: job.kind, state: job.state, error: job.error } });
    }),
  );
}
