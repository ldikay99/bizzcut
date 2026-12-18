// A scripted editing session done purely through MCP tools, the way a connected model works: read the guide and the
// timeline, search the catalog, apply realistic requests in batches, recover from a refused edit using the error it
// returned, verify with check_edit and stills, undo a batch. The resulting plan is checked at the end.
// REEL_DEMO_TRANSCRIPT=<file> writes the session (calls and short answers) as text.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PNG, session, type Call, type CallResult } from './ai-helpers.js';

type Clip = { id: string; fx: string; track: string; start: number; end: number; [k: string]: unknown };

describe('a model session over MCP', () => {
  let s: Awaited<ReturnType<typeof session>>;
  const log: string[] = [];
  let call: Call;

  beforeAll(async () => {
    s = await session();
    // stills need the engine: here the verification step gets a placeholder image of the right shape
    const png = path.join(s.fx.dir, 'renders', 'still.png');
    await fs.writeFile(png, Buffer.from(PNG, 'base64'));
    s.studio.still = async (_id, t) => ({ url: '/media/x/renders/still.png', file: png, t });
    call = async (name, args = {}) => {
      const r = await s.call(name, args);
      const shown = JSON.stringify(args, (k, v) => (k === 'id' ? undefined : v));
      log.push(`> ${name} ${shown === '{}' ? '' : shown}`.trim());
      log.push(`< ${summary(name, r)}`);
      return r;
    };
  });
  afterAll(async () => {
    if (process.env.REEL_DEMO_TRANSCRIPT) await fs.writeFile(process.env.REEL_DEMO_TRANSCRIPT, log.join('\n') + '\n');
    await s.close();
  });

  it('edits a reel from requests, verifies it and keeps every batch undoable', async () => {
    const id = s.id;
    const plan = async () => (await call('get_plan', { id })).data.effects as Clip[];

    // read first
    expect((await call('get_guide')).text).toContain('Editorial rules');
    const tl = (await call('get_timeline', { id })).data;
    const cuts = tl.cuts.map((c: { t: number }) => c.t) as number[];
    expect(cuts).toEqual([3.2, 6.8, 9.5]);

    // "put a zoom transition at every cut" - zooms chosen by what each cut does
    const found = (await call('list_effects', { search: 'zoom transition' })).data.effects as { name: string; status: string }[];
    const zooms = found.filter((e) => e.name.includes('zoom') && e.status === 'recommended').map((e) => e.name);
    expect(zooms).toEqual(expect.arrayContaining(['zoom-in', 'zoom-out', 'zoom-through']));
    const pick = ['zoom-in', 'zoom-through', 'zoom-out'];
    const tr = (await call('edit_clips', { id, ops: cuts.map((t, i) => ({ op: 'add', fx: pick[i], params: { at: t } })) })).data;
    expect(tr.ok).toBe(true);

    // "use frames of the video as cards in the hook" - @t of the later shots, video pushed down under them
    const later = (tl.shots as { start: number; end: number }[]).map((x) => Math.round(((x.start + x.end) / 2) * 10) / 10);
    const desc = (await call('describe_effect', { name: 'refs' })).data;
    expect(desc.media[0].key).toBe('images');
    await call('edit_clips', {
      id,
      ops: [{ op: 'add', fx: 'refs', start: 0.2, end: 3.0, _label: 'Hook cards', params: { images: [...later, 10.6].map((t) => `@${t}`).join('|'), labels: 'The problem|3 tricks|Result', mode: 'push', live: '1' } }],
    });

    // "show these 3 comments" right where the tricks are announced
    const at = (await call('find_phrase', { id, text: 'three tricks' })).data.matches[0];
    const msg = (await call('list_effects', { search: 'show comments' })).data.effects[0].name;
    expect(['messages', 'comment-box']).toContain(msg);
    await call('add_clip', { id, fx: 'messages', start: at.start, end: at.start + 3, params: { text: 'which app is this?|send the template|how long did it take?', title: 'Comments' } });

    // "a big title on the problem" - first try is wrong, the error says how to fix it
    const line = (await call('find_phrase', { id, text: 'the real problem' })).data.matches[0];
    const title = { op: 'add', fx: 'text', start: Math.max(3.4, line.start), end: 5.6, params: { text: 'THE REAL PROBLEM', pos: 'center', size: 0.5, color: '#FFD60A' } };
    const dry = (await call('edit_clips', { id, dry_run: true, ops: [title] })).data;
    expect(dry.ok).toBe(false);
    const fixed = { ...title.params } as Record<string, unknown>;
    for (const e of dry.errors as { path: string; msg: string; hint?: string }[]) {
      const key = e.path.replace('params.', '');
      const range = /allowed ([\d.]+) to ([\d.]+)/.exec(e.msg);
      if (range) fixed[key] = Number(range[2]);
      else if (e.msg.includes('not an option')) fixed[key] = /"(middle)"/.exec(e.hint ?? '')?.[1] ?? 'auto';
    }
    expect(fixed).toMatchObject({ pos: 'middle', size: 0.3 });
    const t = (await call('edit_clips', { id, ops: [{ ...title, params: fixed }] })).data;
    const titleId = t.clips[0].id as string;

    // "captions where nothing else is on screen"
    const free = (await call('get_timeline', { id })).data.free_for_graphics as { start: number; end: number }[];
    expect(free.length).toBeGreaterThan(0);
    await call('edit_clips', { id, ops: free.filter((f) => f.end - f.start >= 1.5).map((f) => ({ op: 'add', fx: 'captions', start: f.start, end: f.end })) });

    // "make the title pop" and "the middle transition should hit harder"
    const looks = (await call('list_presets', { id, fx: 'text', group: 'Looks' })).data.presets as { id: string; label: string }[];
    const pop = looks.find((p) => p.label.startsWith('Pop'))!;
    await call('apply_preset', { id, clipId: titleId, preset: pop.id });
    const mid = (await plan()).find((c) => c.fx === 'zoom-through')!;
    await call('swap_effect', { id, clipId: mid.id, fx: 'crash-zoom' });

    // verify: the rules, then a frame in the middle of each new clip
    const check = (await call('check_edit', { id })).data;
    expect(check.problems).toEqual([]);
    expect(check.cuts_without_transition).toEqual([]);
    expect(check.warnings.filter((w: { msg: string }) => /two graphics|captions overlap|overlaps captions/.test(w.msg))).toEqual([]);
    for (const c of (await plan()).filter((x) => x.track !== 'transitions')) {
      const st = await call('still', { id, t: Math.round(((c.start + c.end) / 2) * 100) / 100 });
      expect(st.images).toBe(1);
      expect(st.data.clips.map((x: { id: string }) => x.id)).toContain(c.id);
    }

    // a batch the user did not like goes away in one undo
    const before = await plan();
    const junk = (await call('edit_clips', { id, ops: [{ op: 'add', fx: 'lean-in', start: 4, end: 5 }, { op: 'remove', clipId: titleId }] })).data;
    expect(junk.ok).toBe(true);
    await call('undo', { id });
    expect(await plan()).toEqual(before);

    // the result
    const final = await plan();
    const trans = final.filter((c) => c.track === 'transitions');
    expect(trans.map((c) => [c.fx, c.at])).toEqual([['zoom-in', 3.2], ['crash-zoom', 6.8], ['zoom-out', 9.5]]);
    for (const c of trans) expect(c.start < (c.at as number) && (c.at as number) < c.end).toBe(true);
    const refs = final.find((c) => c.fx === 'refs')!;
    expect(refs).toMatchObject({ mode: 'push', live: '1', _label: 'Hook cards' });
    expect(String(refs.images).split('|')).toHaveLength(3);
    expect(final.find((c) => c.fx === 'messages')!.start).toBe(at.start);
    expect(final.find((c) => c.id === titleId)).toMatchObject({ pos: 'middle', size: 0.3, anim: 'pop', text: 'THE REAL PROBLEM' });
    const caps = final.filter((c) => c.fx === 'captions');
    expect(caps.length).toBeGreaterThan(0);
    const graphics = final.filter((c) => c.fx !== 'captions' && ['overlay', 'text'].includes(c.track));
    for (const c of caps) for (const g of graphics) expect(Math.min(c.end, g.end) - Math.max(c.start, g.start)).toBeLessThanOrEqual(0.15);
    const h = (await call('history', { id })).data;
    expect(h.canRedo).toBe(true);
  });
});

function summary(name: string, r: CallResult): string {
  if (r.isError) return `ERROR ${r.text.split('\n').slice(0, 4).join(' | ')}`;
  const d = r.data;
  if (r.images) return `${r.images} image(s) ${JSON.stringify(d?.clips?.map((c: { fx: string }) => c.fx) ?? d?.frames ?? '')}`;
  if (!d) return r.text.slice(0, 120).replace(/\n/g, ' ') + '...';
  switch (name) {
    case 'get_timeline':
      return `cuts ${JSON.stringify(d.cuts.map((c: { t: number; transition: { fx: string } | null }) => [c.t, c.transition?.fx ?? null]))}, free ${JSON.stringify(d.free_for_graphics.map((f: { start: number; end: number }) => [f.start, f.end]))}`;
    case 'list_effects':
      return d.effects.slice(0, 5).map((e: { name: string; status: string }) => `${e.name} (${e.status})`).join(', ');
    case 'list_presets':
      return `${d.presets.length} presets: ${d.presets.slice(0, 4).map((p: { id: string }) => p.id).join(', ')} ...`;
    case 'describe_effect':
      return `${d.name}: ${d.purpose} position=${d.position.model}, media=${JSON.stringify(d.media?.map((m: { key: string }) => m.key))}`;
    case 'find_phrase':
      return d.matches.map((m: { start: number; end: number; text: string }) => `[${m.start}-${m.end}] ${m.text}`).join('; ') || d.hint;
    case 'edit_clips':
      if (d.dry_run && !d.ok) return `dry run refused: ${d.errors.map((e: { path: string; msg: string }) => `${e.path}: ${e.msg}`).join(' / ')}`;
      return `rev ${d.rev ?? '-'} ${d.results.map((x: { action: string; clipId: string; fx?: string; start?: number; end?: number }) => `${x.action} ${x.fx ?? ''} ${x.clipId}${x.start !== undefined ? ` ${x.start}-${x.end}` : ''}`).join('; ')}${d.warnings.length ? ` | warnings: ${d.warnings.map((w: { msg: string }) => w.msg).join(' / ')}` : ''}`;
    case 'add_clip':
    case 'swap_effect':
    case 'apply_preset':
      return `${d.result?.action} ${d.clip?.id} ${d.clip?.fx} ${d.clip?.start}-${d.clip?.end}`;
    case 'check_edit':
      return `problems ${d.problems.length}, warnings ${d.warnings.length}, cuts without transition ${JSON.stringify(d.cuts_without_transition)}, suggestions: ${d.suggestions.join(' / ') || 'none'}`;
    case 'get_plan':
      return `${d.effects.length} clips: ${d.effects.map((c: { fx: string; start: number }) => `${c.fx}@${c.start}`).join(', ')}`;
    case 'undo':
      return `ok ${d.ok}, rev ${d.rev}, ${d.clips} clips`;
    case 'history':
      return `${d.revisions.length} revisions, canUndo ${d.canUndo}, canRedo ${d.canRedo}`;
    default:
      return JSON.stringify(d).slice(0, 160);
  }
}
