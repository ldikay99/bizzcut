// MCP prompts: short workflows any client AI can start from (support takes, a promo or reel from scratch, a class).
// Task-scoped on purpose (docs/VISION.md 5): the steps and the tools to call, not our full skills; the details come
// from the tools themselves (get_scene_guide by topic, list_recipes / get_recipe, describe_effect).
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

const LANGUAGE = 'Write every on-screen text in the language the user wants; the catalogue is in English, translate it yourself.';

const text = (t: string) => ({ messages: [{ role: 'user' as const, content: { type: 'text' as const, text: t } }] });

export function registerPrompts(server: McpServer) {
  server.registerPrompt(
    'support_takes',
    {
      title: 'Support takes for a talking video',
      description: 'Replace or cover stretches of a talking video with professional motion-graphics takes that match its palette and captions.',
      argsSchema: {
        id: z.string().describe('project id'),
        stretches: z.string().optional().describe('the stretches, e.g. "4,10-12,10; 21,00-31,20" (seconds,frames) or seconds'),
        request: z.string().optional().describe('what the user asked for'),
      },
    },
    ({ id, stretches, request }) =>
      text(
        `Make support takes for project ${id}${stretches ? ` over ${stretches}` : ''}${request ? `. The request: ${request}` : ''}.\n` +
          'Steps: get_project, get_timeline, get_transcript; grab_frame across the video (palette, captions, brand, market details). ' +
          'Read "a,b" times as seconds,frames. Check the edges of each stretch frame by frame with grab_frame (old inserts flash in and out). ' +
          'For each stretch: scene_brief, then list_recipes / get_recipe and list_scene_templates; build_scene (or design one with get_scene_guide); ' +
          'review stills at every beat; render; import_asset + place_media full; still at each edge and in the middle; check_edit. ' +
          'Captions inside a take must look like the video\'s and say the words actually said. No stock people, no invented numbers, no foreign-market details. ' +
          `Variants vary the design, not only the colours. ${LANGUAGE}`,
      ),
  );

  server.registerPrompt(
    'make_promo',
    {
      title: 'A promo or reel from a brief',
      description: 'A professional promo, explainer or hook built from scenes and the recipe catalogue, with sound events and no voice unless asked.',
      argsSchema: { request: z.string().describe('what the video is about, for whom, its length and format'), id: z.string().optional().describe('project id, when there is footage') },
    },
    ({ request, id }) =>
      text(
        `Make this video: ${request}${id ? ` (project ${id})` : ''}.\n` +
          'Steps: list_recipes and list_ideas; open the ones that fit (get_recipe up to 3 to combine, get_idea up to 5); write a beat plan (second by second: what is shown, ' +
          'what text, what sound event) and show it to the user before building when the request is open. Build each scene (build_scene or a new scene with get_scene_guide), ' +
          'review stills, render, import_asset and place them; add the sound events; check_edit; export with the preset the user needs. ' +
          `Brand colours and logo from the user (ask once if missing). ${LANGUAGE}`,
      ),
  );

  server.registerPrompt(
    'class_video',
    {
      title: 'A class or tutorial',
      description: 'The narration script (blocks, hook, analogy, steps, wow moment, challenge) and one support screen per block.',
      argsSchema: { topic: z.string().describe('the topic and the audience'), id: z.string().optional().describe('project id of the recorded narration, when it exists') },
    },
    ({ topic, id }) =>
      text(
        `Class: ${topic}${id ? ` (recorded narration in project ${id})` : ''}.\n` +
          'Script first, as text for the user to approve: 6-10 blocks with time ranges (hook, welcome and promise, concept with one analogy, steps or demo, wow moment, ' +
          'challenge and close), about 140 spoken words per minute, commands and URLs only in the video description. Then one support screen per block ' +
          '(real screens before invented ones; never the narration written on screen): list_recipes (class-screen, terminal-moment, analogy-concept...), scenes, review, place. ' +
          LANGUAGE,
      ),
  );
}
