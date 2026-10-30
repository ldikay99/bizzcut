// The brand kit (services/brand.ts): set / get over MCP, REST and the reel CLI, validation and contrast warnings,
// strict project isolation, the idea vault, and what reads it - scene_brief, build_scene (palette, fonts, app name,
// avatar initial; params win), captions and text clips added through the API, and check_edit warnings.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { run } from '../src/cli/index.js';
import { createMcpServer } from '../src/mcp/server.js';
import { TOOL_NAMES } from '../src/mcp/server.js';
import { brandScenePalette, brandSceneParams, contrast, onPalette, type BrandKit } from '../src/services/brand.js';
import { mcpActor } from '../src/services/scope.js';
import type { ServerEvent } from '../src/services/events.js';
import type { Catalog } from '../src/types.js';
import { CATALOG, PNG, session, type Call } from './ai-helpers.js';

const REPO = path.resolve(import.meta.dirname, '..', '..');
const FONT = path.join(REPO, 'vendor', 'fonts', 'SpaceMono-Bold.ttf');

/** the fixture catalog with the font param the engine's captions effect has */
function catalogWithCaptionFont(): Catalog {
  const c = JSON.parse(JSON.stringify(CATALOG)) as Catalog;
  const cap = c.effects.find((e) => e.name === 'captions')!;
  if (!cap.params.some((p) => p.key === 'font')) cap.params.push({ key: 'font', type: 'font', default: 'uib', label: 'Font' });
  return c;
}

describe('brand kit', () => {
  let s: Awaited<ReturnType<typeof session>>;
  let call: Call;
  let id: string;
  let other: string;

  beforeAll(async () => {
    s = await session({ effects: [] });
    // a second project in the same media root, and a font of the first one
    const dir2 = path.join(s.fx.root, 'second.studio');
    await fs.cp(s.fx.dir, dir2, { recursive: true });
    await fs.copyFile(s.fx.video, path.join(s.fx.root, 'second.mp4'));
    await fs.mkdir(path.join(s.fx.dir, 'fonts'), { recursive: true });
    await fs.copyFile(FONT, path.join(s.fx.dir, 'fonts', 'House.ttf'));
    await fs.mkdir(path.join(s.fx.dir, 'assets'), { recursive: true });
    await fs.writeFile(path.join(s.fx.dir, 'assets', 'logo.png'), Buffer.from(PNG, 'base64'));
    await fs.writeFile(path.join(s.fx.dir, 'assets', 'logo-white.png'), Buffer.from(PNG, 'base64'));
    await fs.writeFile(path.join(s.fx.dir, 'assets', 'notes.srt'), '1\n');
    s.studio.catalog.use(catalogWithCaptionFont());
    s.fx.cfg.sceneLimits = { build_scene: 50, scene_brief: 50, get_scene_guide: 50, list_scene_templates: 50 };
    await s.studio.projects.scan();
    call = s.call;
    id = s.id;
    other = (await s.studio.listProjects()).map((p) => p.id).find((x) => x !== id)!;
    expect(other).toBeTruthy();
  });
  afterAll(async () => {
    await s.close();
  });

  it('the tools exist, and an empty kit tells the AI to ask the user once', async () => {
    expect(TOOL_NAMES).toEqual(expect.arrayContaining(['get_brand_kit', 'set_brand_kit']));
    const r = (await call('get_brand_kit', { id })).data;
    expect(r).toMatchObject({ scope: 'project', source: 'none', kit: null, warnings: [] });
    expect(r.next).toMatch(/ask the user once/);
  });

  it('sets, validates, merges, replaces and clears', async () => {
    const set = await call('set_brand_kit', {
      id,
      name: 'Casa Lume',
      palette: { primary: '#1f6feb', secondary: '#0B1F3A', accent: '#fb0', background: '#0B1220', text: '#FFFFFF' },
      fonts: { display: 'montserrat:800', ui: 'user:House' },
      logo: { asset: 'logo.png', light: 'assets/logo-white.png', placement: 'top-right' },
      tone: ['warm', 'direct', 'warm'],
      banned: ['no purple gradients', 'no neon'],
      captions: { preset: 'styles-punchy', accent: '#FFBB00' },
      handle: '@casalume',
      cta: 'Comment GUIDE and we send it',
      keyword: 'GUIDE',
      language: 'es',
    });
    expect(set.isError, set.text).toBeFalsy();
    const k = set.data.kit as BrandKit;
    // normalised: colours upper case #RRGGBB, catalogue font in its canonical spelling, logo by its asset name, no duplicates
    expect(k.palette).toEqual({ primary: '#1F6FEB', secondary: '#0B1F3A', accent: '#FFBB00', background: '#0B1220', text: '#FFFFFF' });
    expect(k.fonts).toEqual({ display: 'Montserrat:800', ui: 'user:House' });
    expect(k.logo).toEqual({ asset: 'logo.png', light: 'logo-white.png', placement: 'top-right' });
    expect(k.tone).toEqual(['warm', 'direct']);
    expect(set.data.scene_palette).toEqual({ bg: '#0B1220', accent: '#1F6FEB', accent2: '#FFBB00' });
    expect(JSON.parse(await fs.readFile(path.join(s.fx.dir, 'brand.json'), 'utf8')).name).toBe('Casa Lume');

    // every problem at once, nothing saved
    const bad = await call('set_brand_kit', {
      id,
      palette: { primary: 'blue', accnt: '#000000' },
      fonts: { display: 'Robotto' },
      logo: { asset: '../plan.json' },
      captions: { preset: 'styles-punchyy' },
      language: 'Spanish',
    });
    expect(bad.isError).toBe(true);
    for (const m of [/palette.primary: a colour as #RRGGBB/, /palette.accnt: unknown - did you mean "accent"/, /did you mean "Roboto"/, /logo.asset: give the file name/, /did you mean "styles-punchy"/, /language: a language code/]) expect(bad.text).toMatch(m);
    expect((await call('get_brand_kit', { id })).data.kit.palette.primary).toBe('#1F6FEB');
    expect((await call('set_brand_kit', { id, logo: { dark: 'missing.png' } })).text).toMatch(/no file "missing.png"/);
    expect((await call('set_brand_kit', { id, logo: { dark: 'notes.srt' } })).text).toMatch(/not an image/);

    // merge: a key of the palette changes, null removes one, the rest stays
    const m = (await call('set_brand_kit', { id, palette: { secondary: null, accent: '#22C55E' }, handle: null })).data.kit;
    expect(m.palette).toEqual({ primary: '#1F6FEB', accent: '#22C55E', background: '#0B1220', text: '#FFFFFF' });
    expect(m.handle).toBeUndefined();
    expect(m.name).toBe('Casa Lume');

    // contrast warnings: text on background, primary on background, an accent that disappears on a dark scene
    const low = (await call('set_brand_kit', { id, palette: { primary: '#101A2C', text: '#1A2333' } })).data;
    expect(low.warnings.join('\n')).toMatch(/palette.text #1A2333 on palette.background #0B1220 has contrast 1\.\d+:1/);
    expect(low.warnings.join('\n')).toMatch(/palette.primary #101A2C .* contrast/);
    expect(low.warnings.join('\n')).toMatch(/scenes draw on a dark background/);

    // replace starts over, clear deletes
    const rep = (await call('set_brand_kit', { id, replace: true, name: 'Only name' })).data.kit;
    expect(Object.keys(rep).sort()).toEqual(['name', 'updated', 'version']);
    expect((await call('set_brand_kit', { id, clear: true })).data.kit).toBeNull();
    await expect(fs.stat(path.join(s.fx.dir, 'brand.json'))).rejects.toThrow();
  });

  it('a kit is reachable only through its own project', async () => {
    await call('set_brand_kit', { id, name: 'Casa Lume', palette: { primary: '#1F6FEB' } });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(s.studio, mcpActor({ projects: new Set([other]) })).connect(a);
    const client = new Client({ name: 'outsider', version: '1' });
    await client.connect(b);
    const outsider = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text?: string }[] };
      return { isError: r.isError, text: r.content.map((c) => c.text ?? '').join('\n') };
    };
    for (const [tool, args] of [
      ['get_brand_kit', { id }],
      ['set_brand_kit', { id, name: 'Hijacked' }],
    ] as const) {
      const r = await outsider(tool, args);
      expect(r.isError, tool).toBe(true);
      expect(r.text, tool).toMatch(/not found/);
    }
    // its own project has no kit, and cannot use the other project's font or logo
    expect(JSON.parse((await outsider('get_brand_kit', { id: other })).text).kit).toBeNull();
    const steal = await outsider('set_brand_kit', { id: other, fonts: { ui: 'user:House' }, logo: { asset: 'logo.png' } });
    expect(steal.isError).toBe(true);
    expect(steal.text).toMatch(/no user font "House"/);
    expect(steal.text).toMatch(/no file "logo.png"/);
    await client.close();
    expect((await call('get_brand_kit', { id })).data.kit.name).toBe('Casa Lume');
  });

  it('REST, events and the idea vault (no names, handles or user fonts in it)', async () => {
    const { app, close } = await buildApp(s.studio);
    const events: ServerEvent[] = [];
    const off = s.studio.bus.on((e) => events.push(e));
    try {
      const g = await app.inject({ url: `/api/projects/${id}/brand` });
      expect(g.statusCode).toBe(200);
      expect(g.json().kit.name).toBe('Casa Lume');
      const p = await app.inject({ method: 'PATCH', url: `/api/projects/${id}/brand`, payload: { handle: '@casalume', fonts: { ui: 'user:House' }, palette: { accent: '#FFBB00' } } });
      expect(p.statusCode, p.body).toBe(200);
      expect(p.json().kit).toMatchObject({ name: 'Casa Lume', handle: '@casalume', palette: { primary: '#1F6FEB', accent: '#FFBB00' } });
      const bad = await app.inject({ method: 'PATCH', url: `/api/projects/${id}/brand`, payload: { palette: { primary: '#12' } } });
      expect(bad.statusCode).toBe(400);
      const put = await app.inject({ method: 'PUT', url: `/api/projects/${id}/brand`, payload: { name: 'Casa Lume', palette: { primary: '#1F6FEB', accent: '#FFBB00' }, fonts: { ui: 'user:House' }, handle: 'me@example.com' } });
      expect(put.json().kit.fonts).toEqual({ ui: 'user:House' });
      expect(events.filter((e) => e.type === 'brand' && e.id === id).length).toBe(2);
      const spec = (await app.inject({ url: '/api/openapi.json' })).json();
      const ops = new Set(Object.values(spec.paths as Record<string, Record<string, { operationId?: string }>>).flatMap((x) => Object.values(x).map((o) => o.operationId)));
      for (const op of ['getBrandKit', 'setBrandKit', 'replaceBrandKit', 'deleteBrandKit']) expect(ops.has(op), op).toBe(true);
    } finally {
      off();
      await close();
    }
    const everything = await s.studio.scenes.vault.read();
    const vault = everything.filter((e) => !e.type && (e.tool === 'set_brand_kit' || e.tool === 'get_brand_kit'));
    expect(vault.length).toBeGreaterThan(5);
    expect(vault.some((e) => !e.ok && e.error)).toBe(true);
    // nothing of the kit anywhere in the vault: detail records, MCP and REST call records
    expect(everything.some((e) => e.type === 'call' && e.via === 'rest' && e.tool.endsWith('/brand'))).toBe(true);
    const text = JSON.stringify(everything);
    for (const secret of ['Casa Lume', '@casalume', 'me@example.com', 'House', 'GUIDE', 'logo.png']) expect(text).not.toContain(secret);
    const last = vault.filter((e) => e.tool === 'set_brand_kit' && e.ok).at(-1)!;
    expect(last.brand).toMatchObject({ fields: expect.arrayContaining(['name', 'palette', 'fonts', 'handle']), fonts: { ui: 'user' } });
  });

  it('the reel CLI reads and changes it', async () => {
    const { app, close } = await buildApp(s.studio);
    await app.listen({ port: 0, host: '127.0.0.1' });
    const url = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
    const out: string[] = [];
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation((c: string | Uint8Array) => (out.push(String(c)), true));
    try {
      await run(['brand', id, 'palette.text=#F5F5F5', 'tone=warm,direct', 'handle=', '--url', url, '--json']);
      const r = JSON.parse(out.join(''));
      expect(r.kit.palette.text).toBe('#F5F5F5');
      expect(r.kit.tone).toEqual(['warm', 'direct']);
      expect(r.kit.handle).toBeUndefined();
      out.length = 0;
      await run(['brand', id, '--url', url]);
      expect(out.join('')).toMatch(/name\s+Casa Lume/);
      expect(out.join('')).toMatch(/tone\s+warm, direct/);
    } finally {
      spy.mockRestore();
      await close();
    }
  });

  it('captions and text clips added through the API take the brand fonts and colours (params win)', async () => {
    await call('set_brand_kit', { id, fonts: { display: 'Montserrat:800', ui: 'user:House' }, captions: { preset: null, accent: '#FFBB00' } });
    const r = await call('edit_clips', {
      id,
      ops: [
        { op: 'add', fx: 'captions', start: 0, end: 3 },
        { op: 'add', fx: 'text', start: 3.3, end: 5, params: { text: 'Hola', accent: '#22C55E' } },
        { op: 'add', fx: 'lean-in', start: 7, end: 8 },
      ],
    });
    expect(r.isError, r.text).toBeFalsy();
    const [cap, txt] = r.data.clips;
    expect(cap).toMatchObject({ fx: 'captions', font: 'user:House', accent: '#FFBB00' });
    expect(txt).toMatchObject({ fx: 'text', font: 'Montserrat:800', accent: '#22C55E', color: '#F5F5F5' });
    expect(r.data.brand_defaults.map((x: { fx: string }) => x.fx)).toEqual(['captions', 'text']);
    // a caption preset of the kit comes first, its own fields over it, the op's params over everything
    await call('set_brand_kit', { id, captions: { preset: 'colours-sky' } });
    const sky = (CATALOG.effects.find((e) => e.name === 'captions')!.presets as { id: string; params: Record<string, unknown> }[]).find((p) => p.id === 'colours-sky')!;
    const c2 = (await call('add_clip', { id, fx: 'captions', start: 6, end: 6.7, params: { y: 0.5 } })).data;
    const clip = c2.clip ?? c2.clips?.[0] ?? c2;
    for (const [k, v] of Object.entries(sky.params)) if (k !== 'accent' && v !== null) expect(clip[k], k).toEqual(v);
    expect(clip.accent).toBe('#FFBB00');
    expect(clip.y).toBe(0.5);
  });

  it('check_edit warns about clips that ignore the brand, without blocking', async () => {
    await call('edit_clips', { id, ops: [{ op: 'add', fx: 'text', start: 9.6, end: 11, params: { text: 'Off', accent: '#FF00FF', font: 'anton' } }] });
    const r = (await call('check_edit', { id })).data;
    expect(r.ok).toBe(true);
    const mine = r.warnings.filter((w: { msg: string }) => /brand/.test(w.msg));
    expect(mine.some((w: { path: string; msg: string }) => w.path === 'params.accent' && /#FF00FF/.test(w.msg))).toBe(true);
    expect(mine.some((w: { path: string; msg: string }) => w.path === 'params.font' && /anton/.test(w.msg))).toBe(true);
    // the clips that follow the brand raise nothing
    expect(mine.every((w: { msg: string }) => !/Montserrat|House|#FFBB00/.test(w.msg))).toBe(true);
    expect(r.brand).toMatchObject({ source: 'project' });
  });

  it('scene_brief carries the brand; build_scene uses it as defaults and params win', async () => {
    await call('set_brand_kit', { id, replace: true, name: 'Casa Lume', palette: { primary: '#1F6FEB', accent: '#FFBB00', background: '#FFFFFF' }, fonts: { display: 'user:House', ui: 'user:House' } });
    // a 12 s stretch fits the phone chat template
    const brief = (await call('scene_brief', { id, start: 0, end: 11.5 })).data;
    expect(brief.palette.source).toBe('brand');
    // a light brand background gives way to a deep shade of the primary (scenes are dark)
    expect(brief.palette.suggested.accent).toBe('#1F6FEB');
    expect(brief.palette.suggested.accent2).toBe('#FFBB00');
    expect(brief.palette.suggested.bg).not.toBe('#FFFFFF');
    expect(brief.brand).toMatchObject({ source: 'project', name: 'Casa Lume', scene_defaults: { display_font: 'brand', ui_font: 'brand' } });

    const b = await call('build_scene', { id, template: 'phone-chat-assistant', start: 0, end: 11.5 });
    expect(b.isError, b.text).toBeFalsy();
    expect(b.data.palette).toEqual(brief.palette.suggested);
    expect(b.data.brand.used).toEqual(expect.arrayContaining(['palette', 'app_name', 'avatar', 'display_font', 'ui_font']));
    const html = await fs.readFile(path.join(s.fx.dir, b.data.file), 'utf8');
    // one font for both roles is inlined once
    expect(html.split("font-family:'BrandUI';src:").length).toBe(2);
    expect(html).not.toContain("font-family:'BrandDisplay'");
    expect(html).toContain("--font-display:'BrandUI','KitSans'");
    expect(html).toContain('Casa Lume');
    expect(html).toMatch(/"?avatar"?:"CL"/);
    // the sidecar keeps the palette (check_edit reads it)
    const side = JSON.parse(await fs.readFile(path.join(s.fx.dir, 'scenes', `${b.data.scene}.sounds.json`), 'utf8'));
    expect(side).toMatchObject({ palette: brief.palette.suggested, display_font: 'brand', ui_font: 'brand' });
    // the vault's copy of the source never carries the brand's font bytes
    const entry = (await s.studio.scenes.vault.read()).find((e) => e.watermark === b.data.watermark)!;
    const { gunzipSync } = await import('node:zlib');
    const src = gunzipSync(await fs.readFile(path.join(s.studio.scenes.vault.dir, entry.source!))).toString();
    expect(src).not.toContain("font-family:'BrandUI'");

    // params win: palette, app name, fonts
    const own = await call('build_scene', {
      id,
      template: 'phone-chat-assistant',
      start: 0,
      end: 11.5,
      params: { name: 'own-take', app_name: 'Helper', palette: { bg: '#101010', accent: '#FF5E3A', accent2: '#3BB7E8' }, display_font: 'serif', ui_font: 'kit' },
    });
    expect(own.isError, own.text).toBeFalsy();
    expect(own.data.palette.accent).toBe('#FF5E3A');
    expect(own.data.brand.used).toEqual(['avatar']);
    const html2 = await fs.readFile(path.join(s.fx.dir, own.data.file), 'utf8');
    expect(html2).not.toContain("font-family:'BrandUI'");
    expect(html2).toContain('Helper');
    // the off-brand scene is reported by check_edit
    const chk = (await call('check_edit', { id })).data;
    expect(chk.warnings.some((w: { scene?: string; msg: string }) => w.scene === own.data.scene && /#FF5E3A/.test(w.msg))).toBe(true);
    expect(chk.warnings.some((w: { scene?: string }) => w.scene === b.data.scene)).toBe(false);
    // two brand fonts: two faces, each in its role
    await fs.copyFile(FONT, path.join(s.fx.dir, 'fonts', 'Head.ttf'));
    await call('set_brand_kit', { id, fonts: { display: 'user:Head' } });
    const two = await call('build_scene', { id, template: 'node-graph', start: 0, end: 7, params: { name: 'two-fonts' } });
    expect(two.isError, two.text).toBeFalsy();
    const html3 = await fs.readFile(path.join(s.fx.dir, two.data.file), 'utf8');
    expect(html3).toContain("font-family:'BrandDisplay';src:");
    expect(html3).toContain("font-family:'BrandUI';src:");
    expect(html3).toContain("--font-display:'BrandDisplay','KitSans'");
    // "brand" fonts without a kit font are refused with the fix
    await call('set_brand_kit', { id, fonts: null });
    const no = await call('build_scene', { id, template: 'node-graph', start: 0, end: 7, params: { display_font: 'brand' } });
    expect(no.text).toMatch(/has no display font/);
  }, 60_000);
});

describe('brand helpers', () => {
  it('contrast, palette membership, scene palette and scene params', () => {
    expect(contrast('#FFFFFF', '#000000')).toBe(21);
    expect(contrast('#777777', '#777777')).toBe(1);
    const kit: BrandKit = { version: 1, name: 'Northwind', palette: { primary: '#1F6FEB', accent: '#FFB000' } };
    expect(onPalette('#2070F0', kit)).toBe(true);
    expect(onPalette('#FFFFFF', kit)).toBe(true);
    expect(onPalette('#00000080', kit)).toBe(true);
    expect(onPalette('#E0609F', kit)).toBe(false);
    expect(brandScenePalette({ version: 1, palette: { secondary: '#123456' } })).toBeNull();
    const sp = brandScenePalette({ version: 1, palette: { primary: '#1F6FEB' } })!;
    expect(sp.accent).toBe('#1F6FEB');
    expect(sp.accent2).toMatch(/^#[0-9A-F]{6}$/);
    expect(brandSceneParams(kit, { app_name: { type: 'string', max: 5 }, avatar: { type: 'string' }, other: { type: 'string' } })).toEqual({ app_name: 'North', avatar: 'N' });
    expect(brandSceneParams(null, { app_name: { type: 'string' } })).toEqual({});
  });
});
