// MCP prompts: short workflows any client AI can start from (support takes, a promo or reel from scratch, a class).
// Task-scoped on purpose (docs/VISION.md 5): the steps and the tools to call, not our full skills; the details come
// from the tools themselves (get_scene_guide by topic, list_recipes / get_recipe, describe_effect). Every design workflow
// starts with the brand kit (get_brand_kit), asked for once when the project has none.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

const LANGUAGE = 'Write every on-screen text in the language the user wants; the catalogue is in English, translate it yourself.';

/** The first step of every design workflow: the brand kit, asked for once when the project has none. */
const BRAND = (id?: string) =>
  id
    ? `First get_brand_kit {id: "${id}"}: design with its palette, fonts, logo, tone and call to action, and never use what it bans. If it is empty, ask the user once (brand name, colours, fonts, logo file, tone, what to avoid, call to action) and set_brand_kit before building. `
    : 'Once there is a project: get_brand_kit first (design with its palette, fonts, logo, tone and call to action; never what it bans); if it is empty, ask the user once and set_brand_kit before building. ';
const LINT = 'Every build_scene returns "lint": fix its errors and warnings (change the params it names, build again) and run lint_scene for contrast before you render or place a scene.';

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
          BRAND(id) +
          'Steps: get_project, get_timeline, get_transcript; grab_frame across the video (palette, captions, brand, market details). ' +
          'Read "a,b" times as seconds,frames. Check the edges of each stretch frame by frame with grab_frame (old inserts flash in and out). ' +
          'For each stretch: scene_brief, then list_recipes / get_recipe and list_scene_templates; build_scene (or design one with get_scene_guide); ' +
          'review stills at every beat; render; import_asset + place_media full; still at each edge and in the middle; check_edit. ' +
          'Captions inside a take must look like the video\'s and say the words actually said. No stock people, no invented numbers, no foreign-market details. ' +
          `Variants vary the design, not only the colours. ${LINT} ${LANGUAGE}`,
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
          BRAND(id) +
          'Steps: list_recipes and list_ideas; open the ones that fit (get_recipe up to 3 to combine, get_idea up to 5); write a beat plan (second by second: what is shown, ' +
          'what text, what sound event) and show it to the user before building when the request is open. Build each scene (build_scene or a new scene with get_scene_guide), ' +
          'review stills, render, import_asset and place them; add the sound events; check_edit; export with the preset the user needs. ' +
          `The brand kit is the source of colours, fonts and logo. ${LINT} ${LANGUAGE}`,
      ),
  );

  server.registerPrompt(
    'adapt_reference',
    {
      title: 'This, but for my brand',
      description: 'Adapt the idea of a reference video or image (structure, pacing, layout, sound) to the client\'s brand, language and market, without reusing any of its material.',
      argsSchema: {
        id: z.string().describe('project id'),
        ref: z.string().optional().describe('reference id from analyze_reference (or say which file / link the user gave)'),
        brand: z.string().optional().describe('the client: business, offer, audience, market, language, colours, fonts, logo file'),
      },
    },
    ({ id, ref, brand }) =>
      text(
        `Adapt a reference for project ${id}${ref ? ` (reference ${ref})` : ''}${brand ? `. The client: ${brand}` : ''}.\n` +
          BRAND(id) +
          (brand ? 'When the client details above add to the kit (colours, fonts, logo, tone), save them with set_brand_kit. ' : '') +
          '\n1. Analyse: analyze_reference {id, ' + (ref ? `ref: "${ref}"` : 'asset | url | data') + ', wait: true} (transcribe: true when the words matter). Social-platform links are refused: ask for the file. ' +
          'Look at the contact sheet and every keyframe; reference_frames {shot} where text, type or a transition matters.\n' +
          '2. Describe the reference in beats, as a table in your answer: time range, what the viewer sees (layout, shot kind, motion, text on screen), what is heard ' +
          '(voice, music, hits), the transition into the next beat, and the job of the beat (hook, problem, proof, how it works, offer, call to action). ' +
          'Name the pattern in one line (pacing, cuts per minute, shot lengths, sound profile). The structure in the analysis is a heuristic: correct it with what you see.\n' +
          '3. Map each beat to our catalogue: get_recipe adapt-a-reference, then list_recipes / search_ideas for each beat (get_recipe up to 3), list_scene_templates; ' +
          'keep the timing shape (scale it to the client\'s length) and the transition types we support (zoom, light leak / flash, blur-dissolve; cut on the beat).\n' +
          '4. Apply the client: the brand kit\'s colours (not the reference\'s palette), fonts, logo, tone, offer, real numbers only, their language and market (currency, phone and date formats). ' +
          'Ask once for what is missing (the offer, anything the kit lacks).\n' +
          '5. Checklist before building - every line must be true: no frame, clip, still or screenshot of the reference is used anywhere; no music or sound from it; no logo, ' +
          'mascot, character, person or face from it; no sentence, slogan, caption or on-screen text copied or translated from it; the layout and motion are rebuilt with our scenes, ' +
          'not traced; the result reads as the client\'s brand.\n' +
          '6. Show the beat plan to the user, then build (scene_brief, build_scene, review stills, render, import_asset + place_media, scene_sound), check_edit and export. ' +
          `${LINT} ${LANGUAGE}`,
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
          `${LINT} ${LANGUAGE}`,
      ),
  );
}
