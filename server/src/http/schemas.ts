/**
 * JSON schemas shared by request validation and the generated OpenAPI document.
 * Objects stay open (additionalProperties allowed) on purpose: plans carry effect params the server does not know.
 */
export const S = {
  error: {
    type: 'object',
    properties: { error: { type: 'string' }, details: {} },
    required: ['error'],
  },
  clip: {
    type: 'object',
    description: 'One clip on the timeline. Keys starting with _ are UI-only; any other key is an effect param (string or number; booleans "1"/"0").',
    properties: {
      id: { type: 'string', description: 'stable id (assigned by the server when missing)' },
      track: { type: 'string', description: 'UI lane: camera | overlay | text | captions | transitions | audio | grade' },
      fx: { type: 'string', description: 'effect name from the catalog' },
      start: { type: 'number', description: 'seconds, edit time' },
      end: { type: 'number', description: 'seconds, edit time' },
      enabled: { description: 'false or "0" = kept in the project but not rendered' },
      _label: { type: 'string', description: 'clip name in the timeline (keys starting with _ are UI-only)' },
    },
    required: ['fx', 'start', 'end'],
    additionalProperties: true,
  },
  get plan() {
    return {
      type: 'object',
      description: 'The project document (plan.json). Unknown keys are kept.',
      properties: {
        version: { type: 'number' },
        grade: { type: 'string', description: 'creator | cinematic | natural | none' },
        sfx: { type: 'boolean' },
        loudness: { description: 'loud | social | reference | LUFS number' },
        ceiling: { type: 'number' },
        music: { description: '{file, under_voice, duck, carve} or null' },
        audio: { type: 'object', additionalProperties: true },
        effects: { type: 'array', items: S.clip },
      },
      additionalProperties: true,
    };
  },
  edl: {
    type: 'object',
    properties: {
      segments: {
        type: 'array',
        description: 'kept ranges of the SOURCE video (seconds, source time)',
        items: {
          type: 'object',
          properties: {
            start: { type: 'number', description: 'source seconds where the piece starts (its "in")' },
            end: { type: 'number', description: 'source seconds where the piece ends (its "out")' },
            gap_before: { type: 'number', description: 'empty edit time (s) before the piece: black and silence' },
          },
          required: ['start', 'end'],
        },
      },
      fps: { type: 'number' },
      audio: { type: 'string', description: 'voice (clean up the voice) | none (keep the original sound)' },
    },
    required: ['segments'],
    additionalProperties: true,
  },
  word: {
    type: 'object',
    properties: { w: { type: 'string' }, s: { type: 'number' }, e: { type: 'number' } },
    required: ['w', 's', 'e'],
    additionalProperties: true,
  },
  job: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      kind: { type: 'string', enum: ['analyze', 'scan', 'transcribe', 'cut', 'preview', 'render', 'still', 'export', 'catalog'] },
      project: { type: ['string', 'null'], description: 'project id' },
      state: { type: 'string', enum: ['queued', 'running', 'done', 'error', 'cancelled'] },
      progress: {
        type: 'object',
        properties: { stage: { type: 'string' }, done: { type: 'number' }, total: { type: 'number' }, fraction: { type: 'number' }, msg: { type: 'string' } },
      },
      result: {},
      error: { type: ['string', 'null'] },
      created: { type: 'string' },
      started: { type: ['string', 'null'] },
      finished: { type: ['string', 'null'] },
      log: { type: 'array', items: { type: 'string' } },
    },
  },
  projectSummary: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      name: { type: 'string' },
      source: { type: ['string', 'null'] },
      dir: { type: 'string' },
      duration: { type: ['number', 'null'] },
      width: { type: ['number', 'null'], description: 'frame size of the source video (null until analysed)' },
      height: { type: ['number', 'null'] },
      updated: { type: 'string' },
      hasCut: { type: 'boolean' },
      state: { type: 'string', enum: ['ready', 'processing', 'failed', 'incomplete'] },
      error: { type: ['string', 'null'], description: 'why the analysis or first cut failed, in plain words' },
      job: { type: ['object', 'null'] },
      transcribing: { type: ['object', 'null'], description: 'the transcribe job while the words are still decoded (the project is already editable)' },
      sourceDeletable: { type: 'boolean', description: 'the source was uploaded to the server and may be deleted with the project' },
    },
  },
  effectSpec: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      label: { type: 'string' },
      category: { type: 'string' },
      track: { type: 'string' },
      desc: { type: 'string' },
      default_duration: { type: 'number' },
      params: { type: 'array', items: { type: 'object', additionalProperties: true } },
      presets: {
        type: 'array',
        description: 'named style variations: apply = set these params on the clip (null = back to the default), timing and text stay',
        items: {
          type: 'object',
          properties: { id: { type: 'string' }, label: { type: 'string' }, group: { type: 'string' }, params: { type: 'object', additionalProperties: true } },
          additionalProperties: true,
        },
      },
    },
    additionalProperties: true,
  },
  version: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      name: { type: 'string' },
      created: { type: 'string' },
      updated: { type: 'string' },
      final: { type: ['string', 'null'], description: 'absolute path of its last final render' },
      thumb: { type: ['string', 'null'] },
      final_url: { type: ['string', 'null'] },
      thumb_url: { type: 'string' },
      sheet_url: { type: ['string', 'null'], description: 'strip of 10 frames side by side (hover preview), null before the first cut' },
    },
    additionalProperties: true,
  },
  exportOptions: {
    type: 'object',
    properties: {
      width: { type: 'integer' },
      height: { type: 'integer' },
      short_side: { type: 'integer' },
      fps: { type: 'number' },
      codec: { type: 'string', enum: ['h264', 'hevc', 'prores', 'vp9', 'av1'] },
      quality: { type: ['number', 'string'], description: 'CRF number or bitrate like "12M"' },
      reframe: { type: 'string', enum: ['fit', 'fill-blur', 'face-crop'] },
      audio_codec: { type: 'string', enum: ['aac', 'pcm', 'mp3', 'opus', 'none'] },
      audio_bitrate: { type: 'string' },
      loudness: { type: ['number', 'null'] },
    },
    additionalProperties: false,
  },
} as const;

export const idParams = {
  type: 'object',
  properties: { id: { type: 'string', description: 'project id (from GET /api/projects)' } },
  required: ['id'],
} as const;

export const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: true });
