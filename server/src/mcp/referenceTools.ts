// MCP tools for references (docs/AI.md "References"): understand someone else's video or image so the client AI can
// adapt the idea for its user's brand - never reuse its material. Project-scoped: the reference becomes a file of the
// project (the same safe import as import_asset), its analysis lives in the project, other projects' references are
// unknown here. Rate limited per token like the scene tools.
import { promises as fs } from 'node:fs';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { HttpError, type JobInfo } from '../types.js';
import { INLINE_KEYFRAMES, MAX_REFERENCE_FRAMES } from '../services/references.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;
type Track = (job: JobInfo, extra: never, wait: boolean | undefined) => Promise<JobInfo>;

export const REFERENCE_TOOL_NAMES = ['analyze_reference', 'reference_frames'];

const refId = z.string().describe('the reference id analyze_reference returned (r_ + 16 hex)');

export function registerReferenceTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; projectId: z.ZodString; actor: Actor; track: Track }) {
  const { safe, json, projectId, actor, track } = h;

  server.registerTool(
    'analyze_reference',
    {
      title: 'Understand a reference video or image',
      description:
        'The user shows a reference (a reel, an ad, a motion piece, a screenshot, a photo) and wants "this, but for my brand". Give exactly one of: asset (a file of the project), ' +
        'url (a public direct link to the file; YouTube, Instagram, TikTok, Facebook, X and other platforms whose terms forbid downloading are refused - ask the user for the file), ' +
        'data (base64, with name), or ref (a reference analysed before). The file is copied into the project; the analysis is cached per file. ' +
        'Video: duration, size, fps, aspect; shots with cut times and a transition guess (cut, dissolve, flash / light leak, zoom, fade) with start and length; pacing ' +
        '(cuts per minute, shot lengths); a contact sheet and one keyframe per shot as images (up to ' + INLINE_KEYFRAMES + '; more with reference_frames); palette per shot and overall; ' +
        'motion energy and a camera guess per shot; faces (talking head / person / no person); likely text areas, burned-in captions, text changes; audio: voice / music / effects ' +
        '(simple heuristics), loudness, beat grid when periodic, strong sound hits, a labelled timeline; transcript with language and word times when transcribe: true (slower); ' +
        'a suggested structure (hook, sections, close) labelled as a heuristic. Image: size, palette, look, flat vs busy regions, likely text areas, faces, a preview image. ' +
        'Reading a video is a job (about a fifth of its length on a CPU, more on a busy machine): wait: true waits with progress, otherwise poll job_status and call again with ref. ' +
        'Use what it shows to understand the idea (structure, pacing, layout, type feel, sound); never reuse its footage, music, logos, characters or copy (prompt adapt_reference).',
      inputSchema: {
        id: projectId,
        asset: z.string().optional().describe('path or name of a file of the project (list_assets)'),
        url: z.string().optional().describe('a public http/https link to the video or image file itself'),
        data: z.string().optional().describe('the file as base64 (up to 40 MB; bigger: start_upload then asset)'),
        name: z.string().optional().describe('file name with extension, for data or a url without one'),
        ref: refId.optional(),
        transcribe: z.boolean().optional().describe('also the words with their times and the language (adds about half the length of the audio on a CPU)'),
        wait: z.boolean().optional().describe('wait for the analysis (progress as MCP notifications); default false returns the job at once when it is not cached'),
      },
    },
    safe(async (args: { id: string; asset?: string; url?: string; data?: string; name?: string; ref?: string; transcribe?: boolean; wait?: boolean }, extra: never) => {
      const { wait: _w, ...input } = args;
      const s = await studio.references.start(actor, input);
      let job = s.job;
      if (job && args.wait) job = await track(job, extra, true);
      if (job && job.state !== 'done') {
        if (job.state === 'error' || job.state === 'cancelled') throw new HttpError(500, `the analysis of ${s.ref} failed: ${job.error ?? job.state}`);
        return json({ ref: s.ref, state: job.state, jobId: job.id, progress: job.progress, next: `job_status {jobId: "${job.id}", wait: true}, then analyze_reference {id, ref: "${s.ref}"}` });
      }
      const { view, images } = await studio.references.view(args.id, s.ref);
      const content: CallToolResult['content'] = [{ type: 'text', text: JSON.stringify({ ...view, cached: !s.job, images: images.map((i) => i.label) }) }];
      for (const im of images) content.push({ type: 'image', data: (await fs.readFile(im.file)).toString('base64'), mimeType: 'image/jpeg' });
      return { content };
    }),
  );

  server.registerTool(
    'reference_frames',
    {
      title: 'More frames of a reference',
      description:
        `Exact frames of a video reference as images: up to ${MAX_REFERENCE_FRAMES} times (seconds of the reference), or shot: n (its start, middle and end). ` +
        'Use it to read on-screen text, the type, a transition or a layout up close. width: 160-1080 px on the long side (default 540).',
      inputSchema: {
        id: projectId,
        ref: refId,
        times: z.array(z.number().min(0)).max(MAX_REFERENCE_FRAMES).optional(),
        shot: z.number().int().min(1).optional().describe('a shot number of the analysis'),
        width: z.number().int().min(160).max(1080).optional(),
      },
    },
    safe(async ({ id, ref, times, shot, width }: { id: string; ref: string; times?: number[]; shot?: number; width?: number }) => {
      const frames = await studio.references.frames(actor, id, ref, { times, shot, width });
      const content: CallToolResult['content'] = [];
      for (const f of frames) content.push({ type: 'image', data: (await fs.readFile(f.file)).toString('base64'), mimeType: 'image/jpeg' });
      content.push({ type: 'text', text: JSON.stringify({ ref, frames: frames.map(({ t, url }) => ({ t, url })) }) });
      return { content };
    }),
  );
}
