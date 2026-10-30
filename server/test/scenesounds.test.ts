// Scene sounds (S() moments of a template computed without a browser, build_scene returns and stores them, scene_sound
// writes them on a media clip) and private sound packs (per project, isolated, activated by the plan's sound_pack).
import { existsSync, promises as fs, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunResult } from '../src/engine/engine.js';
import { buildApp } from '../src/http/app.js';
import { createMcpServer, TOOL_NAMES } from '../src/mcp/server.js';
import { SOUND_TOOL_NAMES } from '../src/mcp/soundTools.js';
import { checkParams, paletteColours, type TemplateSpec } from '../src/services/scenes.js';
import { loadSoundVocab, sceneSounds, type SoundVocab } from '../src/services/sceneSounds.js';
import { mcpActor } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { projectId } from '../src/util/ids.js';
import { makeFixture, SAMPLE_TIMELINE, type Fixture } from './helpers.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TPL = path.join(REPO, 'scenes', 'templates');
const text = (r: unknown) => (r as { content: { type: string; text?: string }[] }).content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
const hasVocab = existsSync(path.join(REPO, 'studio', 'sound', 'events.json'));

async function template(name: string) {
  const spec = JSON.parse(await fs.readFile(path.join(TPL, name, 'template.json'), 'utf8')) as TemplateSpec;
  const source = (await fs.readFile(path.join(TPL, name, 'scene.js'), 'utf8')).trim();
  return { spec, source };
}

/** What build_scene gives the runtime: the checked params without the common keys, the palette's colours. */
function inputFor(spec: TemplateSpec, source: string, duration: number, given: Record<string, unknown> = {}) {
  const { params } = checkParams(spec, given, duration);
  const { palette: _p, captions: _c, display_font: _d, name: _n, ...own } = params;
  return { source, spec: { base: spec.base, beats: spec.beats, design: spec.design }, params: own, colors: paletteColours({ bg: '#101820', accent: '#E0609F', accent2: '#5B8CFF' }), duration };
}

/** A fake `python -m studio sound pack` on the file system: packs in <--project>/sounds/<pack>/pack.json. */
function fakeEngine(calls: string[][]) {
  const ok = (result: Record<string, unknown>): RunResult => ({ ok: true, code: 0, result, error: null, detail: null, jsonMode: true, canceled: false, tail: [] });
  const bad = (error: string): RunResult => ({ ok: false, code: 1, result: {}, error, detail: null, jsonMode: true, canceled: false, tail: [] });
  return async (cmd: string, args: string[]): Promise<RunResult> => {
    calls.push([cmd, ...args]);
    if (cmd !== 'sound' || args[0] !== 'pack') return bad(`no engine for ${cmd} in this test`);
    const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1]! : undefined);
    const root = path.join(opt('--project')!, 'sounds');
    const packFile = (p: string) => path.join(root, p, 'pack.json');
    const read = async (p: string) => JSON.parse(await fs.readFile(packFile(p), 'utf8')) as { sounds: { name: string; event: string; duration: number; file: string }[] };
    switch (args[1]) {
      case 'add': {
        const pack = opt('--pack')!;
        const src = opt('--src')!;
        const name = opt('--name') ?? path.basename(src, path.extname(src)).toLowerCase();
        await fs.mkdir(path.join(root, pack), { recursive: true });
        const p = existsSync(packFile(pack)) ? await read(pack) : { sounds: [] };
        const sound = { name, file: path.join(root, pack, `${name}.wav`), event: opt('--event') ?? '', duration: 0.4, peak_db: -1 };
        await fs.copyFile(src, sound.file);
        p.sounds = [...p.sounds.filter((s) => s.name !== name), sound];
        await fs.writeFile(packFile(pack), JSON.stringify(p));
        return ok({ pack, sound });
      }
      case 'list': {
        const names = existsSync(root) ? readdirSync(root).filter((d) => existsSync(packFile(d))) : [];
        return ok({ packs: await Promise.all(names.map(async (n) => ({ name: n, sounds: (await read(n)).sounds.map(({ name, event, duration }) => ({ name, event, duration })) }))) });
      }
      case 'assign': {
        const pack = opt('--pack')!;
        if (!existsSync(packFile(pack))) return bad(`no pack ${pack}`);
        const p = await read(pack);
        const s = p.sounds.find((x) => x.name === opt('--sound'));
        if (!s) return bad('no such sound');
        s.event = opt('--event') ?? '';
        await fs.writeFile(packFile(pack), JSON.stringify(p));
        return ok({ pack, sound: s });
      }
      case 'remove': {
        const pack = opt('--pack')!;
        const sound = opt('--sound');
        if (!sound) {
          await fs.rm(path.join(root, pack), { recursive: true, force: true });
          return ok({ removed: [pack] });
        }
        const p = await read(pack);
        p.sounds = p.sounds.filter((x) => x.name !== sound);
        await fs.writeFile(packFile(pack), JSON.stringify(p));
        return ok({ removed: [sound] });
      }
    }
    return bad('unknown pack command');
  };
}

describe.skipIf(!hasVocab)('scene sounds', () => {
  let vocab: SoundVocab;
  beforeAll(async () => {
    vocab = (await loadSoundVocab(REPO))!;
  });

  it.each(['voice-agent', 'lead-priority', 'omnichannel-booking', 'node-graph'])('%s marks sound events without a browser', async (name) => {
    const { spec, source } = await template(name);
    const dur = spec.duration.typical;
    const { sounds, warnings } = sceneSounds(inputFor(spec, source, dur), vocab);
    expect(warnings).toEqual([]);
    expect(sounds.length).toBeGreaterThan(3);
    const ts = sounds.map((s) => s.t);
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
    for (const s of sounds) {
      expect(s.t).toBeGreaterThanOrEqual(0);
      expect(s.t).toBeLessThanOrEqual(dur);
      expect(vocab.events.has(s.event)).toBe(true);
      expect(Object.keys(s).every((k) => ['t', 'event', 'gain_db', 'pan', 'dur', 'serie'].includes(k))).toBe(true);
    }
    // at most one impact, and something lands as the payoff
    expect(sounds.filter((s) => s.event === 'impact').length).toBeLessThanOrEqual(1);
  });

  it('times follow T() and A(): a moved beat moves its events by the same offset', async () => {
    const { spec, source } = await template('voice-agent');
    const dur = 6;
    // the default beats are spec.beats scaled to the duration (ms precision), exactly what the runtime gets
    const T = (s: number) => Math.round(((s * dur) / spec.base) * 1000) / 1000;
    const base = sceneSounds(inputFor(spec, source, dur), vocab).sounds;
    // the first call rings when its phone shakes: A(0, 0.15) + 0.2 with the default beats = T(0) + 0.35; the said line: A(2, 3.75) = T(3.75)
    expect(base.find((s) => s.event === 'call_ring')!.t).toBeCloseTo(T(0) + 0.35, 4);
    expect(base.find((s) => s.event === 'message_in')!.t).toBeCloseTo(T(3.75), 4);
    expect(base.some((s) => s.event === 'counter_tick')).toBe(false);
    // beat 2 moved 0.5 s later: its events move 0.5 s, the others stay
    const beats = spec.beats.map(T);
    beats[2] = beats[2]! + 0.5;
    const moved = sceneSounds(inputFor(spec, source, dur, { beats }), vocab).sounds;
    expect(moved.find((s) => s.event === 'message_in')!.t).toBeCloseTo(beats[2]!, 4);
    expect(moved.find((s) => s.event === 'call_answer')!.t).toBeCloseTo(beats[2]! + (4.1 - 3.75), 4);
    expect(moved.find((s) => s.event === 'call_ring')!.t).toBeCloseTo(base.find((s) => s.event === 'call_ring')!.t, 4);
    // typing runs carry their length
    const om = await template('omnichannel-booking');
    const typing = sceneSounds(inputFor(om.spec, om.source, om.spec.duration.typical), vocab).sounds.find((s) => s.event === 'typing')!;
    expect(typing.dur).toBeGreaterThan(0.5);
  });

  it('a template that throws or loops gives no events and a warning; unknown events and keys are dropped', () => {
    const spec = { base: 4, beats: [0, 2], design: [1080, 1920] as [number, number] };
    const run = (source: string) => sceneSounds({ source, spec, params: {}, colors: {}, duration: 4 }, vocab);
    const thrown = run("({ S }) => { S('pop', 1); throw new Error('nope'); }");
    expect(thrown.sounds).toEqual([]);
    expect(thrown.warnings[0]).toMatch(/could not be computed/);
    const loop = run('({ S }) => { for (;;) {} }');
    expect(loop.sounds).toEqual([]);
    expect(loop.warnings[0]).toMatch(/too long/);
    const mixed = run("({ S, A, tl, el, root }) => { const x = el('div', 'a', '', root); x.style.left = x.offsetWidth + 'px'; for (const k of x.querySelectorAll('i')) S('pop', 0); " +
      "S('ring', A(1, 2.5), { gain_db: 40, pan: -3, color: 'red' }); S('nope', 1); S('pack:my-ding', 9); S('tick', -1, { serie: true }); tl.to(x, {}, 0).set(x, {}, 1); }");
    expect(mixed.sounds).toEqual([
      { t: 0, event: 'tick', serie: true },
      { t: 2.5, event: 'call_ring', gain_db: 6, pan: -1 },
      { t: 4, event: 'pack:my-ding' },
    ]);
    expect(mixed.warnings[0]).toMatch(/1 event dropped.*"nope"/);
  });
});

describe.skipIf(!hasVocab)('build_scene sounds, scene_sound and sound packs', () => {
  let fx: Fixture;
  let studio: Studio;
  let idA: string;
  let idB: string;
  let dirB: string;
  let owner: Client;
  let onlyB: Client;
  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  let close: () => Promise<void>;
  const calls: string[][] = [];

  beforeAll(async () => {
    fx = await makeFixture({
      plan: {
        effects: [
          { id: 'take', fx: 'media', start: 1, end: 6, track: 'video-2', src: 'assets/take.mp4', layout: 'full' },
          { id: 'cap', fx: 'captions', start: 0, end: 3 },
        ],
      },
    });
    await fs.mkdir(path.join(fx.dir, 'assets'), { recursive: true });
    await fs.writeFile(path.join(fx.dir, 'assets', 'take.mp4'), Buffer.alloc(64));
    await fs.writeFile(path.join(fx.dir, 'assets', 'ding.wav'), Buffer.alloc(256, 1));
    await fs.writeFile(path.join(fx.dir, 'assets', 'notes.txt'), 'x');
    // a second project next to it
    dirB = path.join(fx.root, 'other.studio');
    await fs.copyFile(fx.video, path.join(fx.root, 'other.mp4'));
    await fs.mkdir(path.join(dirB, 'assets'), { recursive: true });
    for (const f of ['cut.mp4', 'edl.json', 'analysis.json', 'words_out.json']) await fs.copyFile(path.join(fx.dir, f), path.join(dirB, f));
    await fs.writeFile(path.join(dirB, 'cut.timeline.json'), JSON.stringify(SAMPLE_TIMELINE));
    await fs.writeFile(path.join(dirB, 'plan.json'), JSON.stringify({ effects: [{ id: 'bt', fx: 'media', start: 0, end: 4, track: 'video-2', src: 'assets/b.mp4' }] }));
    await fs.writeFile(path.join(dirB, 'assets', 'b.mp4'), Buffer.alloc(64));
    await fs.writeFile(path.join(dirB, 'assets', 'bell.wav'), Buffer.alloc(256, 2));
    studio = new Studio(fx.cfg);
    (studio.engine as unknown as { run: unknown }).run = fakeEngine(calls);
    await studio.projects.scan();
    idA = projectId(fx.dir);
    idB = projectId(dirB);
    const ids = (await studio.listProjects()).map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([idA, idB]));
    const link = async (actor: ReturnType<typeof mcpActor>) => {
      const [a, b] = InMemoryTransport.createLinkedPair();
      await createMcpServer(studio, actor).connect(a);
      const c = new Client({ name: 'test', version: '1' });
      await c.connect(b);
      return c;
    };
    owner = await link(mcpActor({ key: 'mcp:all' }));
    onlyB = await link(mcpActor({ projects: new Set([idB]), key: 'mcp:b' }));
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await owner.close();
    await onlyB.close();
    await close();
    await studio.close();
    await fx.cleanup();
  });

  it('lists the sound tools', async () => {
    const names = (await owner.listTools()).tools.map((t) => t.name);
    for (const n of SOUND_TOOL_NAMES) expect(names).toContain(n);
    expect(TOOL_NAMES).toEqual(expect.arrayContaining(SOUND_TOOL_NAMES));
  });

  it('build_scene returns its sound events and stores them next to the html; the vault keeps only their count', async () => {
    const r = await owner.callTool({ name: 'build_scene', arguments: { id: idA, template: 'voice-agent', start: 1, end: 6, params: { name: 'calls' } } });
    expect(r.isError, text(r)).toBeFalsy();
    const meta = JSON.parse(text(r));
    expect(meta.scene).toBe('calls');
    expect(meta.sounds_file).toBe('scenes/calls.sounds.json');
    expect(meta.sounds.length).toBeGreaterThan(5);
    expect(meta.sounds.every((s: { t: number }) => s.t >= 0 && s.t <= meta.duration)).toBe(true);
    const stored = JSON.parse(await fs.readFile(path.join(fx.dir, 'scenes', 'calls.sounds.json'), 'utf8'));
    expect(stored).toMatchObject({ scene: 'calls', watermark: meta.watermark, template: 'voice-agent', sounds: meta.sounds });
    const html = await fs.readFile(path.join(fx.dir, 'scenes', 'calls.html'), 'utf8');
    expect(html).toContain('__sceneSounds');
    const v = (await studio.scenes.vault.read()).find((e) => e.watermark === meta.watermark)!;
    expect(v.sound_events).toBe(meta.sounds.length);
    expect(JSON.stringify(v)).not.toContain('call_ring');
    // REST: the same
    const rest = await app.inject({ method: 'POST', url: `/api/projects/${idA}/scenes/build`, payload: { template: 'node-graph', start: 2, end: 9, params: { name: 'graph' } } });
    expect(rest.statusCode).toBe(200);
    expect(rest.json().sounds.some((s: { event: string }) => s.event === 'success')).toBe(true);
  });

  it('scene_sound writes scene_sounds on the media clip as one undo-able edit, off removes it', async () => {
    const before = (await studio.history(idA)).revisions.length;
    const r = await owner.callTool({ name: 'scene_sound', arguments: { id: idA, clipId: 'take', scene: 'calls', gain_db: -3 } });
    expect(r.isError, text(r)).toBeFalsy();
    const res = JSON.parse(text(r));
    const clip = (await studio.getPlan(idA)).effects.find((c) => c.id === 'take')!;
    expect(typeof clip.scene_sounds).toBe('string');
    const list = JSON.parse(String(clip.scene_sounds));
    expect(list).toEqual(res.sounds);
    expect(list.length).toBe(res.events);
    expect(Number(clip.sfx_gain)).toBe(-3);
    const h = (await studio.history(idA)).revisions;
    expect(h.length).toBeGreaterThan(before);
    expect(h.at(-1)!.summary).toMatch(/scene sounds \(scene calls\)/);
    // a list given directly is checked (aliases mapped, unknown events refused)
    const direct = JSON.parse(text(await owner.callTool({ name: 'scene_sound', arguments: { id: idA, clipId: 'take', sounds: [{ t: 2, event: 'ring' }, { t: 0.5, event: 'pack:ding' }] } })));
    expect(direct.sounds).toEqual([{ t: 0.5, event: 'pack:ding' }, { t: 2, event: 'call_ring' }]);
    const bad = await owner.callTool({ name: 'scene_sound', arguments: { id: idA, clipId: 'take', sounds: [{ t: 1, event: 'popp' }] } });
    expect(bad.isError).toBe(true);
    expect(text(bad)).toMatch(/unknown sound event "popp".*did you mean "pop"/);
    // undo brings the scene's list back
    await studio.undo(idA);
    expect(JSON.parse(String((await studio.getPlan(idA)).effects.find((c) => c.id === 'take')!.scene_sounds))).toEqual(res.sounds);
    const off = await app.inject({ method: 'POST', url: `/api/projects/${idA}/scenes/sound`, payload: { clipId: 'take', off: true } });
    expect(off.statusCode).toBe(200);
    expect((await studio.getPlan(idA)).effects.find((c) => c.id === 'take')!.scene_sounds).toBeUndefined();
  });

  it('scene_sound refuses a non-media clip, another project\'s scene and traversal', async () => {
    const cap = await owner.callTool({ name: 'scene_sound', arguments: { id: idA, clipId: 'cap', scene: 'calls' } });
    expect(text(cap)).toMatch(/is a captions clip/);
    const foreign = await owner.callTool({ name: 'scene_sound', arguments: { id: idB, clipId: 'bt', scene: 'calls' } });
    expect(foreign.isError).toBe(true);
    expect(text(foreign)).toMatch(/no sound events of a scene "calls" in this project/);
    for (const scene of ['../../clip.studio/scenes/calls', '..', '/etc/passwd', 'a/b']) {
      const t = await owner.callTool({ name: 'scene_sound', arguments: { id: idB, clipId: 'bt', scene } });
      expect(t.isError, scene).toBe(true);
    }
    // a session bound to project B cannot reach project A at all
    const out = await onlyB.callTool({ name: 'scene_sound', arguments: { id: idA, clipId: 'take', scene: 'calls' } });
    expect(text(out)).toMatch(/not found/);
    expect((await studio.getPlan(idB)).effects[0]!.scene_sounds).toBeUndefined();
  });

  it('packs: add, list, assign, activate (one revision), remove', async () => {
    const add = await owner.callTool({ name: 'sound_pack_add', arguments: { id: idA, pack: 'mine', asset: 'ding.wav', event: 'notification' } });
    expect(add.isError, text(add)).toBeFalsy();
    const a = JSON.parse(text(add));
    expect(a.sound).toMatchObject({ name: 'ding', event: 'notify', file: 'ding.wav' });
    const call = calls.find((c) => c[2] === 'add')!;
    expect(call[call.indexOf('--project') + 1]).toBe(fx.dir);
    expect(call[call.indexOf('--src') + 1]).toBe(path.join(fx.dir, 'assets', 'ding.wav'));
    // the asset is copied, never moved
    expect(existsSync(path.join(fx.dir, 'assets', 'ding.wav'))).toBe(true);
    await owner.callTool({ name: 'sound_pack_add', arguments: { id: idA, pack: 'mine', asset: path.join(fx.dir, 'assets', 'ding.wav'), name: 'ding-2' } });
    const list = JSON.parse(text(await owner.callTool({ name: 'list_sound_packs', arguments: { id: idA } })));
    expect(list.active).toBeNull();
    expect(list.packs).toEqual([{ name: 'mine', sounds: [{ name: 'ding', event: 'notify', duration: 0.4 }, { name: 'ding-2', event: null, duration: 0.4 }] }]);
    expect(JSON.parse(text(await owner.callTool({ name: 'sound_pack_assign', arguments: { id: idA, pack: 'mine', sound: 'ding-2', event: 'success' } }))).sound).toMatchObject({ event: 'success' });
    expect((await owner.callTool({ name: 'sound_pack_assign', arguments: { id: idA, pack: 'mine', sound: 'ding-2', event: 'boom' } })).isError).toBe(true);
    const revs = (await studio.history(idA)).revisions.length;
    const on = JSON.parse(text(await owner.callTool({ name: 'set_sound_pack', arguments: { id: idA, pack: 'mine' } })));
    expect(on.sound_pack).toBe('mine');
    expect((await studio.getPlan(idA)).sound_pack).toBe('mine');
    expect((await studio.history(idA)).revisions.length).toBe(revs + 1);
    expect((await studio.history(idA)).revisions.at(-1)!.summary).toBe('sound pack mine');
    expect(JSON.parse(text(await owner.callTool({ name: 'list_sound_packs', arguments: { id: idA } }))).active).toBe('mine');
    // REST: remove one sound, then the pack (the plan stops using it)
    const rm1 = await app.inject({ method: 'DELETE', url: `/api/projects/${idA}/sound-packs/mine/sounds/ding-2` });
    expect(rm1.json()).toMatchObject({ removed: ['ding-2'], deactivated: false });
    const rm = await app.inject({ method: 'DELETE', url: `/api/projects/${idA}/sound-packs/mine` });
    expect(rm.json()).toMatchObject({ removed: ['mine'], deactivated: true });
    expect((await studio.getPlan(idA)).sound_pack).toBeUndefined();
    expect((await app.inject({ url: `/api/projects/${idA}/sound-packs` })).json()).toEqual({ packs: [], active: null });
    // the vault never hears about packs
    // (nor its sound names in other calls: "pack:<sound>" is kept as "pack:[name]")
    expect(JSON.stringify(await studio.scenes.vault.read())).not.toMatch(/ding|mine|sound_pack/);
  });

  it('packs are private to their project: B cannot list, assign, activate or reach A\'s pack or files', async () => {
    await owner.callTool({ name: 'sound_pack_add', arguments: { id: idA, pack: 'house', asset: 'ding.wav' } });
    // a session bound to B: project A does not exist for it
    for (const [name, args] of [
      ['list_sound_packs', { id: idA }],
      ['sound_pack_assign', { id: idA, pack: 'house', sound: 'ding', event: 'pop' }],
      ['set_sound_pack', { id: idA, pack: 'house' }],
      ['sound_pack_remove', { id: idA, pack: 'house' }],
      ['sound_pack_add', { id: idA, pack: 'house', asset: 'ding.wav' }],
    ] as const) {
      const r = await onlyB.callTool({ name, arguments: args });
      expect(r.isError, name).toBe(true);
      expect(text(r), name).toMatch(/not found/);
    }
    // inside B, A's pack is not there
    expect(JSON.parse(text(await onlyB.callTool({ name: 'list_sound_packs', arguments: { id: idB } }))).packs).toEqual([]);
    expect(text(await onlyB.callTool({ name: 'set_sound_pack', arguments: { id: idB, pack: 'house' } }))).toMatch(/no sound pack "house" in this project/);
    expect(text(await onlyB.callTool({ name: 'sound_pack_assign', arguments: { id: idB, pack: 'house', sound: 'ding', event: 'pop' } }))).toMatch(/no sound pack "house"/);
    expect((await studio.getPlan(idB)).sound_pack).toBeUndefined();
    // assets outside B's assets folder are refused: A's files, traversal, server files, other types
    const refused: [string, RegExp][] = [
      [path.join(fx.dir, 'assets', 'ding.wav'), /not a file of this project's assets/],
      ['../../clip.studio/assets/ding.wav', /".."/],
      ['/etc/hostname', /not a file of this project's assets/],
      [path.join(dirB, 'plan.json'), /not a file of this project's assets/],
      ['missing.wav', /no file "missing.wav"/],
    ];
    for (const [asset, msg] of refused) {
      const r = await onlyB.callTool({ name: 'sound_pack_add', arguments: { id: idB, pack: 'b', asset } });
      expect(r.isError, asset).toBe(true);
      expect(text(r), asset).toMatch(msg);
    }
    await fs.writeFile(path.join(dirB, 'assets', 'notes.txt'), 'x');
    expect(text(await onlyB.callTool({ name: 'sound_pack_add', arguments: { id: idB, pack: 'b', asset: 'notes.txt' } }))).toMatch(/\.wav \.mp3/);
    expect((await onlyB.callTool({ name: 'sound_pack_add', arguments: { id: idB, pack: '../x', asset: 'bell.wav' } })).isError).toBe(true);
    // B's own pack works and stays in B
    const okB = await onlyB.callTool({ name: 'sound_pack_add', arguments: { id: idB, pack: 'b', asset: 'bell.wav', event: 'pop' } });
    expect(okB.isError, text(okB)).toBeFalsy();
    expect(existsSync(path.join(dirB, 'sounds', 'b', 'pack.json'))).toBe(true);
    expect(JSON.parse(text(await owner.callTool({ name: 'list_sound_packs', arguments: { id: idA } }))).packs.map((p: { name: string }) => p.name)).toEqual(['house']);
    // a plan cannot name a pack by path either
    const r = await app.inject({ method: 'PUT', url: `/api/projects/${idB}/plan`, payload: { effects: [], sound_pack: '../../clip.studio/sounds/house' } });
    expect(r.statusCode).toBe(400);
  });
});
