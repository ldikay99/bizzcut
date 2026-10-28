// Every editing-client tool end to end over MCP (in-memory transport) against a scratch project with the engine's
// catalog (ai-helpers.ts), validation errors included; then the same over REST.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { TOOL_NAMES } from '../src/mcp/server.js';
import { Studio } from '../src/services/studio.js';
import { CATALOG, PNG, session, TIMELINE, type Call } from './ai-helpers.js';
import { hasFfmpeg, makeFixture, makeVideo, type Fixture } from './helpers.js';

describe('editing tools over MCP', () => {
  let s: Awaited<ReturnType<typeof session>>;
  let call: Call;
  let id: string;
  beforeAll(async () => {
    s = await session();
    call = s.call;
    id = s.id;
  });
  afterAll(() => s.close());

  it('lists the tools, the guide resource and the edit prompt; instructions explain the workflow', async () => {
    const { tools } = await s.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
    for (const n of ['edit_clips', 'describe_effect', 'list_presets', 'swap_effect', 'apply_preset', 'get_clip', 'check_edit', 'find_phrase', 'get_timeline', 'grab_frame', 'add_asset', 'list_assets', 'get_guide']) {
      expect(TOOL_NAMES, n).toContain(n);
    }
    const ins = s.client.getInstructions() ?? '';
    for (const w of ['EDIT time', 'edit_clips', 'describe_effect', 'still', 'whip', 'never cover the face']) expect(ins).toContain(w);
    const { resources } = await s.client.listResources();
    expect(resources.map((r) => r.uri)).toContain('guide://editing');
    const { prompts } = await s.client.listPrompts();
    expect(prompts.map((p) => p.name)).toContain('edit_video');
    const p = await s.client.getPrompt({ name: 'edit_video', arguments: { id, request: 'make the hook stronger' } });
    expect(JSON.stringify(p.messages)).toContain('make the hook stronger');
    const g = await call('get_guide');
    expect(g.text).toContain('#RRGGBBAA');
    expect(g.text).toContain('Catalog rules');
  });

  it('list_effects ranks effects by intent and hides rejected ones', async () => {
    const top = async (q: string) => ((await call('list_effects', { search: q })).data.effects as { name: string }[]).map((e) => e.name);
    expect((await top('zoom transition')).slice(0, 4)).toEqual(expect.arrayContaining(['zoom-in']));
    expect(await top('zoom transition')).not.toContain('whip');
    expect((await top('show these comments')).slice(0, 3)).toEqual(expect.arrayContaining(['messages']));
    expect((await top('subtitulos')).slice(0, 2)).toContain('captions');
    expect((await top('big number count up'))[0]).toBe('counter');
    expect(await top('whip')).toContain('whip');
    const all = (await call('list_effects', { category: 'transition' })).data;
    expect(all.effects.find((e: { name: string }) => e.name === 'whip')).toBeUndefined();
    const rej = (await call('list_effects', { status: 'rejected' })).data.effects.map((e: { name: string }) => e.name).sort();
    expect(rej).toEqual(['push-transition', 'slide', 'the-bill', 'whip']);
  });

  it('describe_effect explains params, position and presets; unknown names get a suggestion', async () => {
    const d = (await call('describe_effect', { name: 'text' })).data;
    expect(d.purpose).toBeTruthy();
    expect(d.position.model).toBe('params');
    const x = d.params.find((p: { key: string }) => p.key === 'x');
    expect(x).toMatchObject({ role: 'position', min: 0, max: 1 });
    expect(x.unit).toContain('fraction of the frame width');
    const color = d.params.find((p: { key: string }) => p.key === 'color');
    expect(color.help).toContain('#RRGGBBAA');
    expect(d.presets.length).toBeGreaterThan(3);
    expect(d.generic_params.map((p: { key: string }) => p.key)).toEqual(expect.arrayContaining(['opacity', 'fade_in', 'keyframes']));
    expect(d.example.fx).toBe('text');
    const z = (await call('describe_effect', { name: 'zoom-in' })).data;
    expect(z.swap_to.slice(0, 5)).not.toContain('whip');
    expect(z.position.model).toBe('cut');
    const bad = await call('describe_effect', { name: 'zoom-inn' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('did you mean "zoom-in"');
    const pr = (await call('list_presets', { fx: 'text', group: 'Animations' })).data;
    expect(pr.presets.every((p: { group: string }) => p.group === 'Animations')).toBe(true);
    expect(pr.groups).toContain('Looks');
  });

  it('edit_clips refuses bad edits with precise errors and saves nothing', async () => {
    const before = (await call('get_project', { id })).data.rev;
    const r = await call('edit_clips', {
      id,
      ops: [
        { op: 'add', fx: 'zoom-in', start: 3, end: 3.4, params: { at: 3.2, amout: 0.5 } },
        { op: 'add', fx: 'zoom-in', start: 6.6, end: 7, params: { at: 6.8, amount: 9 } },
        { op: 'add', fx: 'text', start: 1, end: 3, params: { text: 'Hi', pos: 'topp', color: 'yellowish' } },
        { op: 'add', fx: 'captions', start: 0, end: 2, track: 'overlay' },
        { op: 'add', fx: 'crash-zoom', start: 5.3, end: 5.6 },
        { op: 'add', fx: 'zoomin', start: 1, end: 2 },
        { op: 'add', fx: 'text', start: 11, end: 14, params: { text: 'late' } },
        { op: 'update', clipId: 'c_nope', params: { text: 'x' } },
        { op: 'add', fx: 'refs', start: 0, end: 2, params: { images: '@3|@40|missing.png' } },
      ],
    });
    expect(r.isError).toBe(true);
    const t = r.text;
    expect(t).toContain('nothing was saved');
    expect(t).toContain('has no param "amout" - did you mean "amount"?');
    expect(t).toMatch(/amount = 9 is out of range: allowed 0\.2 to 1\.5/);
    expect(t).toContain('pos = "topp" is not an option - did you mean "top"?');
    expect(t).toContain('is not a colour');
    expect(t).toContain('belongs on the "captions" lane');
    expect(t).toContain('not on a cut: the nearest cut is at 6.8 s');
    expect(t).toContain('unknown effect "zoomin" - did you mean "zoom-in"');
    expect(t).toContain('after the end of the video (12 s)');
    expect(t).toContain('clip c_nope not found');
    expect(t).toContain('"@40" is outside the video');
    expect(t).toContain('"missing.png" was not found');
    expect(t).toContain('add_asset');
    expect((await call('get_project', { id })).data.rev).toBe(before);
    // dry run reports the same without saving
    const dry = (await call('edit_clips', { id, dry_run: true, ops: [{ op: 'add', fx: 'zoom-in', start: 1, end: 1.4 }] })).data;
    expect(dry.ok).toBe(false);
    expect(dry.errors[0].msg).toContain('not on a cut');
    expect((await call('get_project', { id })).data.rev).toBe(before);
  });

  it('a batch is one revision and one undo step; snap, force, rejected and overlap warnings', async () => {
    const r = (
      await call('edit_clips', {
        id,
        snap: true,
        ops: [
          { op: 'add', fx: 'zoom-in', start: 3.0, end: 3.4, params: { at: 3.25 } },
          { op: 'add', fx: 'crash-zoom', params: { at: 6.8 } },
          { op: 'add', fx: 'zoom-out', start: 9.0, end: 9.4, ref: 'z3' },
          { op: 'update', clipId: 'z3', params: { amount: 0.6 } },
          { op: 'add', fx: 'text', start: 1, end: 3, params: { text: 'REAL PROBLEM', upper: true, color: '#FFD60A80' } },
          { op: 'add', fx: 'messages', start: 2, end: 4, params: { text: 'a|b' } },
        ],
      })
    ).data;
    expect(r.ok).toBe(true);
    const byFx = Object.fromEntries(r.clips.map((c: { fx: string }) => [c.fx, c]));
    expect(byFx['zoom-in'].at).toBe(3.2);
    expect(byFx['crash-zoom']).toMatchObject({ at: 6.8, start: 6.65, end: 6.95 });
    expect(byFx['zoom-out']).toMatchObject({ at: 9.5, amount: 0.6 });
    expect(byFx.text.upper).toBe('1');
    expect(r.warnings.some((w: { msg: string }) => w.msg.includes('two graphics at once'))).toBe(true);
    const h = (await call('history', { id })).data;
    const undo = (await call('undo', { id })).data;
    expect(undo.clips).toBe(0);
    expect(h.revisions.length).toBeGreaterThan(0);
    await call('redo', { id });
    // a rejected effect is allowed but warned about, with what to use instead
    const w = (await call('add_clip', { id, fx: 'whip', start: 9.35, end: 9.65, params: { at: 9.5 } })).data;
    expect(w.warnings.map((x: { msg: string; hint?: string }) => `${x.msg} ${x.hint}`).join()).toMatch(/rejected by the user.*zoom-in/);
    // force keeps an unknown param as a warning
    const f = (await call('update_clip', { id, clipId: w.clip.id, params: { wobble: 2 }, force: true })).data;
    expect(f.clip.wobble).toBe(2);
    expect(f.warnings[0].msg).toContain('kept: force');
    await call('remove_clip', { id, clipId: w.clip.id });
  });

  it('move shifts time params, swap keeps timing and content, presets restyle, get_clip shows values', async () => {
    const plan = (await call('get_plan', { id })).data;
    const zi = plan.effects.find((c: { fx: string }) => c.fx === 'zoom-in');
    const mv = (await call('move_clip', { id, clipId: zi.id, start: 6.6 })).data;
    expect(mv.clip).toMatchObject({ start: 6.6, end: 7, at: 6.8 });
    const sw = (await call('swap_effect', { id, clipId: zi.id, fx: 'zoom-through' })).data;
    expect(sw.clip).toMatchObject({ id: zi.id, fx: 'zoom-through', start: 6.6, end: 7, at: 6.8, track: 'transitions' });
    expect(sw.clip.amount).toBeUndefined();
    const text = plan.effects.find((c: { fx: string }) => c.fx === 'text');
    const pr = (await call('apply_preset', { id, clipId: text.id, preset: 'animations-typewriter' })).data;
    expect(pr.clip).toMatchObject({ anim: 'typewriter', text: 'REAL PROBLEM' });
    const badPreset = await call('apply_preset', { id, clipId: text.id, preset: 'animations-typewritr' });
    expect(badPreset.text).toContain('did you mean "animations-typewriter"');
    const g = (await call('get_clip', { id, clipId: text.id })).data;
    const anim = g.params.find((p: { key: string }) => p.key === 'anim');
    expect(anim).toMatchObject({ value: 'typewriter', set: true });
    expect(g.params.find((p: { key: string }) => p.key === 'font')).toMatchObject({ value: 'montb', set: false });
    // swapping to another lane's effect moves the clip there
    const k = (await call('edit_clips', { id, ops: [{ op: 'swap', clipId: text.id, fx: 'kinetic' }] })).data;
    expect(k.clips[0]).toMatchObject({ fx: 'kinetic', track: 'text', text: 'REAL PROBLEM' });
  });

  it('check_edit, get_timeline and find_phrase read the edit', async () => {
    const c = (await call('check_edit', { id })).data;
    expect(c.cuts_without_transition).toEqual([3.2]);
    expect(c.suggestions.join(' ')).toContain('hook');
    expect(c.warnings.some((w: { msg: string }) => w.msg.includes('two graphics at once'))).toBe(true);
    const t = (await call('get_timeline', { id })).data;
    expect(t.cuts.map((x: { t: number }) => x.t)).toEqual([3.2, 6.8, 9.5]);
    expect(t.cuts[0].transition).toBeNull();
    expect(t.cuts[1].transition.fx).toBe('zoom-through');
    expect(t.shots[1]).toMatchObject({ start: 6.8, text: 'Here are three tricks' });
    expect(t.free_for_graphics.some((f: { start: number }) => f.start >= 4)).toBe(true);
    expect(t.sentences.length).toBeGreaterThan(1);
    const f = (await call('find_phrase', { id, text: 'the REAL problem' })).data;
    expect(f.matches[0]).toMatchObject({ text: 'the real problem', start: 1.2 });
    const fuzzy = (await call('find_phrase', { id, text: 'captionz' })).data;
    expect(fuzzy.matches[0].text).toBe('captions');
    expect((await call('find_phrase', { id, text: 'banana' })).data.hint).toContain('not found');
  });

  it('add_asset stores images for effects; list_assets lists them', async () => {
    const a = (await call('add_asset', { id, data: PNG, name: 'logo.png' })).data;
    expect(a).toMatchObject({ name: 'logo.png', kind: 'image' });
    expect(a.use).toContain('images');
    const r = (await call('add_clip', { id, fx: 'cutaway', start: 10, end: 11.5, params: { images: 'logo.png' } })).data;
    expect(r.clip.images).toBe(a.path);
    expect((await call('list_assets', { id })).data.map((x: { name: string }) => x.name)).toContain('logo.png');
    const bad = await call('add_asset', { id, data: PNG, name: 'x.exe' });
    expect(bad.text).toContain('cannot be added');
    const none = await call('add_asset', { id, name: 'x.png' });
    expect(none.text).toContain('exactly one of');
    await call('remove_clip', { id, clipId: r.clip.id });
  });

  it('still returns the finished frame with the clips at t', async () => {
    const png = path.join(s.fx.dir, 'renders', 'fake.png');
    await fs.writeFile(png, Buffer.from(PNG, 'base64'));
    const real = s.studio.still.bind(s.studio);
    s.studio.still = async (_id, t) => ({ url: '/media/x/renders/fake.png', file: png, t });
    try {
      const r = await call('still', { id, t: 6.8 });
      expect(r.images).toBe(1);
      expect(r.data.clips.map((c: { fx: string }) => c.fx)).toContain('zoom-through');
    } finally {
      s.studio.still = real;
    }
  });

  it.skipIf(!hasFfmpeg)('grab_frame returns frames of the video and their @t refs', async () => {
    makeVideo(path.join(s.fx.dir, 'cut.mp4'));
    const r = await call('grab_frame', { id, times: [0.5, 1.5], width: 64 });
    expect(r.images).toBe(2);
    const meta = JSON.parse(r.text.split('\n').at(-1)!);
    expect(meta.frames.map((f: { ref: string }) => f.ref)).toEqual(['@0.5', '@1.5']);
    expect((await call('grab_frame', { id, t: 99 })).text).toContain('after the end');
  });
});

describe('editing endpoints over REST', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  let close: () => Promise<void>;
  let id: string;
  beforeAll(async () => {
    fx = await makeFixture({ plan: { effects: [] } });
    await fs.writeFile(path.join(fx.dir, 'cut.timeline.json'), JSON.stringify(TIMELINE));
    studio = new Studio(fx.cfg);
    studio.catalog.use(CATALOG);
    await studio.projects.scan();
    ({ app, close } = await buildApp(studio));
    id = (await studio.listProjects())[0]!.id;
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('searches, describes, edits in one batch, checks and documents it all in OpenAPI', async () => {
    const s = (await app.inject({ url: '/api/catalog/effects?search=zoom%20transition' })).json();
    expect(s.effects[0].name).toMatch(/zoom/);
    expect((await app.inject({ url: '/api/catalog/effects/messages' })).json().position.model).toBe('layer');
    expect((await app.inject({ url: '/api/catalog/effects/mesages' })).json().error).toContain('did you mean "messages"');
    const bad = await app.inject({ method: 'POST', url: `/api/projects/${id}/edits`, payload: { ops: [{ op: 'add', fx: 'flash', start: 1, end: 1.3 }] } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().details.errors[0]).toMatchObject({ op: 0, path: 'params.at' });
    const ok = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/edits`,
      payload: { ops: [{ op: 'add', fx: 'flash', params: { at: 3.2 }, start: 3.1 }, { op: 'add', fx: 'captions', start: 0, end: 3 }] },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().clips).toHaveLength(2);
    const check = (await app.inject({ url: `/api/projects/${id}/check` })).json();
    expect(check.cuts_without_transition).toEqual([6.8, 9.5]);
    expect((await app.inject({ url: `/api/projects/${id}/timeline` })).json().cuts[0].transition.fx).toBe('flash');
    expect((await app.inject({ url: `/api/catalog/guide` })).json().guide).toContain('Editorial rules');
    const spec = (await app.inject({ url: '/api/openapi.json' })).json();
    for (const p of ['/api/catalog/effects', '/api/catalog/effects/{name}', '/api/projects/{id}/edits', '/api/projects/{id}/check', '/api/projects/{id}/timeline', '/api/projects/{id}/find', '/api/projects/{id}/frames']) {
      expect(spec.paths[p], p).toBeTruthy();
    }
    expect(spec.paths['/api/projects/{id}/assets'].post).toBeTruthy();
  });
});
