// Editing styles: measured from reference analyses (cached ones written here, no engine), read from an edit, kept
// per user, corrected, taught rules and applied to a project through MCP only.
import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMcpServer } from '../src/mcp/server.js';
import { mcpActor } from '../src/services/scope.js';
import { aggregate, refFacts } from '../src/services/styles.js';
import { session, TIMELINE, type Call } from './ai-helpers.js';

/** An analysis view like services/references.ts returns for a 30 s talking-head reel. */
function view(ref: string, o: { cuts?: number; captions?: boolean; orientation?: string; th?: number; music?: boolean } = {}) {
  const dur = 30;
  const n = o.cuts ?? 10;
  const cutsAt = Array.from({ length: n }, (_, i) => Math.round(((i + 1) * dur * 1000) / (n + 1)) / 1000);
  const bounds = [0, ...cutsAt, dur];
  const shots = bounds.slice(0, -1).map((s, i) => ({
    n: i + 1, s, e: bounds[i + 1]!, dur: bounds[i + 1]! - s,
    kind: i / bounds.length < (o.th ?? 1) ? 'talking head' : 'no person',
    faces: { count: 1, x: 0.5, y: 0.35, h: 0.22 },
    motion: { energy: 2, level: 'low', camera: i % 3 === 0 ? 'push in' : 'static' },
    text_boxes: o.captions === false ? [] : [[0.3, 0.7, 0.4, 0.04]],
    keyframe: `shots/shot_${String(i + 1).padStart(3, '0')}.jpg`,
    keyframe_t: s,
  }));
  // a breath (0.6 s) after every 10th word
  const words = Array.from({ length: 70 }, (_, i) => ({ w: `w${i}`, s: 0.5 + i * 0.4 + Math.floor(i / 10) * 0.5, e: 0.5 + i * 0.4 + Math.floor(i / 10) * 0.5 + 0.3 }));
  return {
    ref, kind: 'video',
    video: { duration: dur, width: o.orientation === 'landscape' ? 1920 : 1080, height: o.orientation === 'landscape' ? 1080 : 1920, fps: 30, aspect: '9:16', orientation: o.orientation ?? 'portrait' },
    pacing: { cuts: n, cuts_per_min: (n / dur) * 60, shot_median: dur / (n + 1), regularity_cv: 0.2, cuts_per_min_by_third: [24, 20, 16] },
    transitions: cutsAt.map((t, i) => ({ t, type: i % 2 ? 'cut' : 'flash' })),
    shots,
    text: { frames_with_text: 0.8, captions_likely: o.captions !== false, caption_band_y: o.captions === false ? null : 0.72, changes_per_min: 50, changes: [1.2] },
    audio: { loudness_lufs: -11, music: { present: o.music ?? true, bed_under_voice: true }, effects: { hits_outside_speech: 6 }, hits: [{ t: cutsAt[0], in_speech: false, strength: 3 }], voice: { segments: [[0.5, 28.5]] }, beat: { periodic: true, bpm: 120 } },
    transcript: { language: 'en', words },
    palette: { overall: [{ hex: '#112233', share: 0.5 }, { hex: '#FFFFFF', share: 0.3 }] },
    structure: { pattern: 'talking head 100 %' },
  };
}

describe('style numbers', () => {
  it('aggregates one format and leaves out a reference of another format, with the reason', () => {
    const facts = [view('r_a'), view('r_b', { cuts: 12 }), view('r_c', { cuts: 8 }), view('r_d', { orientation: 'landscape', th: 0, cuts: 1, captions: false })].map(refFacts);
    const s = aggregate(facts, 'Fast captions');
    expect(s.source.left_out?.map((l) => l.ref)).toEqual(['r_d']);
    expect(s.source.left_out?.[0]?.why).toMatch(/landscape while the others are portrait/);
    expect(s.warnings.join(' ')).toMatch(/using 3 of 4/);
    expect(s.pace.cuts_per_min).toBe(20);
    expect(s.captions.present).toBe(true);
    expect(s.captions.y).toBeCloseTo(0.72, 2);
    expect(s.captions.size).toBeGreaterThan(0.03);
    // 70 words in 28 s of speech = 150 wpm; 50 caption changes per minute: 3 words per caption
    expect(s.pace.wpm).toBe(150);
    expect(s.captions.words_per_caption).toBe(3);
    expect(s.transitions.mix.flash).toBeGreaterThan(0.4);
    expect(s.zoom.kind).toBe('push');
    expect(s.sound.music_share).toBe(1);
    // the pauses left between phrases
    expect(s.pace.max_pause_s).toBeCloseTo(0.6, 2);
  });
});

describe('styles through MCP', () => {
  let s: Awaited<ReturnType<typeof session>>;
  let call: Call;
  let id: string;
  beforeEach(async () => {
    s = await session();
    call = s.call;
    id = s.id;
    await fs.writeFile(path.join(s.fx.dir, 'edl.json'), JSON.stringify({ fps: 30, audio: 'voice', segments: TIMELINE.segments.map((g) => ({ start: g.src_start, end: g.src_end })) }));
    (s.studio.engine as unknown as { run: unknown }).run = async () => ({ ok: true, code: 0, result: {}, error: null, detail: null, jsonMode: true, canceled: false });
  });
  afterEach(async () => {
    await s.close();
  });

  /** a reference file in the project with its cached analysis (what the engine writes) */
  async function cachedReference(name: string, o: Parameters<typeof view>[1] = {}) {
    const assets = path.join(s.fx.dir, 'assets');
    await fs.mkdir(assets, { recursive: true });
    const bytes = Buffer.from(`reference ${name} `.repeat(200));
    await fs.writeFile(path.join(assets, name), bytes);
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    const dir = path.join(s.fx.dir, 'references', sha.slice(0, 16));
    await fs.mkdir(dir, { recursive: true });
    const v = view(`r_${sha.slice(0, 16)}`, o);
    await fs.writeFile(path.join(dir, 'reference.json'), JSON.stringify({ version: 1, sha256: sha, file: { name }, heuristics: 'x', ...v, ref: undefined }));
    await fs.writeFile(path.join(dir, 'meta.json'), JSON.stringify({ file: `assets/${name}`, sha256: sha, source: 'asset', created: new Date().toISOString() }));
    return v.ref;
  }

  it('measures a style from cached references, keeps it per user, corrects it, teaches it a rule and applies it', async () => {
    await cachedReference('a.mp4');
    await cachedReference('b.mp4', { cuts: 12 });
    await cachedReference('c.mp4', { cuts: 8 });
    const m = await call('measure_style', { id, name: 'Fast captions', assets: ['a.mp4', 'b.mp4', 'c.mp4'] });
    expect(m.isError, m.text).toBeFalsy();
    expect(m.data.state).toBe('done');
    expect(m.data.cached).toBe(true);
    const st = m.data.style;
    expect(st.id).toBe('st_fast-captions');
    expect(st.pace.cuts_per_min).toBe(20);
    expect((await call('measure_style', { id, name: 'Fast captions', assets: ['a.mp4'] })).text).toMatch(/exists/);

    // the user's corrections
    const up = await call('update_style', { style: 'Fast captions', set: { 'captions.font': 'Montserrat:800', 'captions.accent': '#FFD60A', 'captions.size': 0.08 }, add_rules: ['Never zoom in the first 3 s'] });
    expect(up.isError, up.text).toBeFalsy();
    expect(up.data.rules).toEqual(['Never zoom in the first 3 s']);
    expect((await call('update_style', { style: st.id, set: { 'captions.size': 9 } })).text).toMatch(/a number from 0.03 to 0.2/);
    expect((await call('update_style', { style: st.id, set: { 'pace.secret': 1 } })).text).toMatch(/not editable/);
    expect((await call('list_styles')).data.styles.map((x: { id: string }) => x.id)).toEqual([st.id]);

    // apply: suggest changes nothing, apply is one undo step
    const rev = (await call('get_project', { id })).data.rev;
    const sug = await call('apply_style', { id, style: st.id });
    expect(sug.isError, sug.text).toBeFalsy();
    expect(sug.data.applied).toBe(false);
    expect(sug.data.check.ok, JSON.stringify(sug.data.check.errors)).toBe(true);
    expect(sug.data.rules).toEqual(['Never zoom in the first 3 s']);
    expect(sug.data.suggestions.map((x: { call?: { tool: string } }) => x.call?.tool)).toEqual(expect.arrayContaining(['cut_silences', 'find_retakes', 'list_music']));
    expect((await call('get_project', { id })).data.rev).toBe(rev);
    const ap = await call('apply_style', { id, style: st.id, mode: 'apply' });
    expect(ap.isError, ap.text).toBeFalsy();
    const plan = (await call('get_plan', { id })).data;
    const cap = plan.effects.find((c: { fx: string }) => c.fx === 'captions');
    // the test catalog's captions have no font param: it is reported, not forced
    expect(cap).toMatchObject({ max: 3, size: 0.08, accent: '#FFD60A' });
    expect(plan.effects.filter((c: { track: string }) => String(c.track).startsWith('transitions')).length).toBeGreaterThan(0);
    await call('undo', { id });
    expect((await call('get_plan', { id })).data.effects.find((c: { fx: string }) => c.fx === 'captions')).toBeUndefined();

    // into a new version: the default one stays as it is
    const nv = await call('apply_style', { id, style: st.id, mode: 'apply', new_version: 'Fast captions try' });
    expect(nv.isError, nv.text).toBeFalsy();
    expect((await call('get_plan', { id })).data.effects.find((c: { fx: string }) => c.fx === 'captions')).toBeUndefined();
    expect((await call('get_plan', { id, version: nv.data.version })).data.effects.find((c: { fx: string }) => c.fx === 'captions')).toBeTruthy();

    // another tenant never sees it
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(s.studio, mcpActor({ owner: 'acme' })).connect(a);
    const other = new Client({ name: 'other', version: '1' });
    await other.connect(b);
    const listed = (await other.callTool({ name: 'list_styles', arguments: {} })) as { content: { text: string }[] };
    expect(JSON.parse(listed.content[0]!.text).styles).toEqual([]);
    const got = (await other.callTool({ name: 'get_style', arguments: { style: st.id } })) as { isError?: boolean; content: { text: string }[] };
    expect(got.isError).toBe(true);
    expect(got.content[0]!.text).not.toMatch(/Fast captions/);
    await other.close();

    expect((await call('delete_style', { style: st.id })).data.deleted).toBe(true);
    expect((await call('list_styles')).data.styles).toEqual([]);
  });

  it('reads the style of an edit exactly from its plan', async () => {
    await call('edit_clips', {
      id,
      ops: [
        { op: 'add', fx: 'captions', start: 0, end: 12, params: { max: 2, y: 0.6 } },
        { op: 'add', fx: 'flash', params: { at: 3.2 } },
        { op: 'add', fx: 'zoom-in', params: { at: 6.8 } },
        { op: 'add', fx: 'lean-in', start: 1, end: 3 },
      ],
    });
    const r = await call('style_from_project', { id, name: 'Mine' });
    expect(r.isError, r.text).toBeFalsy();
    const st = r.data.style;
    expect(st.source.kind).toBe('project');
    expect(st.pace.cuts_per_min).toBe(15);
    expect(st.captions).toMatchObject({ present: true, words_per_caption: 2, y: 0.6 });
    expect(st.transitions.mix).toEqual({ flash: 0.33, zoom: 0.33, cut: 0.33 });
    expect(st.zoom.kind).toBe('push');
  });
});
