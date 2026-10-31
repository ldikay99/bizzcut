// Scene -> After Effects data (owner-only tool): plays a built scene in the server's headless Chrome frame by frame,
// samples every painted element (sampler.ts) and turns the samples into layers with keyframes:
//   - one composition for the scene, one precomp per timed child of the root (its in / out = its window);
//   - per layer: position X / Y, scale, rotation, opacity tracks, reduced to the keys that matter (a key is kept only
//     where dropping it would move the curve by more than a tolerance: 0.25 px, 0.15 %, 0.05 deg, 0.4 % opacity);
//   - shapes keep size, corner radius, fill and border tracks; text keeps its string as a plan that After Effects can
//     hold without per-frame Source Text keys (static, counter, typing, split: text.ts);
//   - what a shape cannot carry is painted once by Chrome into a PNG (`paint`), pictures are copied as files.
// Writes <out>/scene_ae.json and <out>/assets/*.png. Nothing of the template or the runtime goes into the export: it
// holds the geometry, colours and texts of this one scene, as its rendered video shows them.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ChromePipe, FAKE_ORIGIN, findChrome } from '../../services/chromePipe.js';
import { SAMPLER_JS } from './sampler.js';
import { planText, type TextPlan } from './text.js';

export type Track = { v: number[] } | { k: [number, number[]][] };

export interface Sample {
  id: number | string; n: number; z: number[]; o: number; M: number[]; exact: boolean; w: number; h: number;
  clip: { id: number; M: number[]; w: number; h: number; r: number; kind: string } | null; host: number; blend?: string | null;
  t: 'box' | 'paint' | 'img' | 'text';
  bg?: number[] | null; bw?: number; bc?: number[] | null; r?: number; sh?: { x: number; y: number; blur: number; spread: number; c: number[] | null } | null;
  why?: string; src?: string; nw?: number; nh?: number; fit?: string;
  txt?: string; w0?: number; lx?: number; ly?: number; lh?: number; ff?: string; fw?: string; fst?: string; fs?: number; ls?: number; col?: number[]; lines?: number; align?: string; width?: number;
}

export interface AeLayer {
  key: string; type: 'shape' | 'paint' | 'image' | 'text' | 'precomp'; name: string; comp?: string; inF: number; outF: number; order: number[];
  pos: Track; scale: Track; rot: Track; op: Track;
  size?: Track; radius?: Track; fill?: Track; border?: Track; shadow?: { x: number; y: number; blur: number; c: number[] } | null;
  src?: string; pad?: number; srcW?: number; srcH?: number;
  text?: { plan: TextPlan; font: { family: string; weight: number; italic: boolean; size: number; tracking: number; leading: number }; color: Track; justify: string };
  matte?: string;
  blend?: string | null;
}
export interface AeComp { id: string; name: string; w: number; h: number; frames: number; startF: number; inF: number; outF: number; bg: number[] | null; layers: AeLayer[]; mattes: AeMatte[] }
export interface AeMatte { key: string; pos: Track; scale: Track; rot: Track; w: number; h: number; r: number }
export interface AeExport { version: 1; name: string; w: number; h: number; fps: number; duration: number; frames: number; comps: AeComp[]; fonts: string[]; warnings: string[]; stats: Record<string, number> }

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** Ramer-Douglas-Peucker over a sampled track: indexes of the frames to keep (first and last always). */
export function reduce(vals: number[][], tol: number[]): number[] {
  const n = vals.length;
  if (n <= 2) return [...Array(n).keys()];
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = -1, wv = 1;
    for (let i = a + 1; i < b; i++) {
      const f = (i - a) / (b - a);
      let d = 0;
      for (let k = 0; k < vals[i]!.length; k++) d = Math.max(d, Math.abs(vals[a]![k]! + (vals[b]![k]! - vals[a]![k]!) * f - vals[i]![k]!) / tol[k]!);
      if (d > wv) { wv = d; worst = i; }
    }
    if (worst >= 0) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
  }
  const out: number[] = [];
  keep.forEach((k, i) => k && out.push(i));
  return out;
}

export function track(frames: number[][], tol: number[]): Track {
  const first = JSON.stringify(frames[0]);
  if (frames.every((v) => JSON.stringify(v) === first)) return { v: frames[0]!.map(r4) };
  return { k: reduce(frames, tol).map((i) => [i, frames[i]!.map(r4)] as [number, number[]]) };
}

/** a 2x2 + translation matrix as After Effects transform values: position, scale (skew folded in), rotation */
export function decompose(M: number[]): { x: number; y: number; sx: number; sy: number; rot: number } {
  const sx = Math.hypot(M[0]!, M[1]!);
  const det = M[0]! * M[3]! - M[1]! * M[2]!;
  return { x: M[4]!, y: M[5]!, sx: sx * 100, sy: (sx > 1e-9 ? det / sx : Math.hypot(M[2]!, M[3]!)) * 100, rot: (Math.atan2(M[1]!, M[0]!) * 180) / Math.PI };
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.json': 'application/json' };

/** Serve one scene file, its own folder and fonts/<file> from `fontsDir`; nothing else (the scene lint's rule). */
export function sceneServer(file: string, html: Buffer, fontsDir: string, extraDir?: string) {
  const dir = path.dirname(file);
  return async (url: string) => {
    let u: URL;
    try { u = new URL(url); } catch { return null; }
    if (u.origin !== FAKE_ORIGIN) return null;
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    if (rel === 'scene.html') return { status: 200, type: MIME['.html']!, body: html };
    // the export's own files (the check draws its pictures): /__ae/<path inside the export folder>
    if (extraDir && rel.startsWith('__ae/')) {
      const sub = rel.slice(5);
      if (!sub || sub.includes('\\') || sub.split('/').some((p) => !p || p === '.' || p === '..')) return null;
      const f2 = path.resolve(extraDir, sub);
      if (!f2.startsWith(path.resolve(extraDir) + path.sep)) return null;
      const b2 = await fs.readFile(f2).catch(() => null);
      return b2 ? { status: 200, type: MIME[path.extname(f2).toLowerCase()] ?? 'application/octet-stream', body: b2 } : { status: 404, type: 'text/plain', body: Buffer.alloc(0) };
    }
    if (!rel || rel.includes('\0') || rel.includes('\\') || rel.split('/').some((p) => !p || p === '.' || p === '..')) return null;
    let f = path.resolve(dir, rel);
    if (!f.startsWith(path.resolve(dir) + path.sep)) return null;
    if (rel.startsWith('fonts/') && !rel.slice(6).includes('/')) {
      const alt = path.join(fontsDir, rel.slice(6));
      if (!(await fs.stat(f).catch(() => null))) f = alt;
    }
    const body = await fs.readFile(f).catch(() => null);
    return body ? { status: 200, type: MIME[path.extname(f).toLowerCase()] ?? 'application/octet-stream', body } : { status: 404, type: 'text/plain', body: Buffer.alloc(0) };
  };
}

export async function openScene(file: string, fontsDir: string, limitMs = 10 * 60 * 1000, extraDir?: string) {
  const exe = findChrome();
  if (!exe) throw new Error('no Chrome / Chromium on this machine (REEL_CHROME)');
  const html = await fs.readFile(file);
  const m = /data-width="(\d+)"[^>]*?data-height="(\d+)"|data-height="(\d+)"[^>]*?data-width="(\d+)"/.exec(html.toString('utf8'));
  const W = Number(m?.[1] ?? m?.[4] ?? 1080), H = Number(m?.[2] ?? m?.[3] ?? 1920);
  const c = await ChromePipe.launch(exe, { limitMs });
  const page = await c.page(W, H, sceneServer(file, html, fontsDir, extraDir));
  await page.send('Page.navigate', { url: `${FAKE_ORIGIN}/scene.html` });
  const ready = await page.waitFor("(() => { const r = document.querySelector('[data-composition-id]'); return !!(r && window.__timelines && window.__timelines[r.dataset.compositionId] && document.fonts.status === 'loaded'); })()", 20000);
  if (!ready) { await c.close(); throw new Error(`the scene never registered its timeline${page.errors.length ? `: ${page.errors.slice(0, 2).join(' | ')}` : ''}`); }
  return { c, page, W, H };
}

function famOf(ff: string) {
  return ff.split(',')[0]!.trim().replace(/^["']|["']$/g, '');
}

export async function exportScene(opts: { file: string; out: string; fontsDir: string; fps?: number; log?: (s: string) => void }): Promise<AeExport> {
  const log = opts.log ?? (() => undefined);
  const T0 = Date.now();
  await fs.mkdir(path.join(opts.out, 'assets'), { recursive: true });
  const { c, page, W, H } = await openScene(opts.file, opts.fontsDir);
  const warnings = new Set<string>();
  try {
    await page.eval(SAMPLER_JS);
    const info = await page.eval<{ duration: number; fps: number; bg: string }>('({ duration: window.__ae.duration, fps: window.__ae.fps, bg: window.__ae.bg })');
    const fps = opts.fps ?? info.fps ?? 30;
    const N = Math.max(1, Math.round(info.duration * fps));
    const hosts = await page.eval<{ id: number; s: number; e: number; label: string }[]>('window.__ae.hosts()');
    const byKey = new Map<string, (Sample | null)[]>();
    let samples = 0, inexact = 0;
    for (let f = 0; f < N; f++) {
      const s = await page.eval<Sample[]>(`(window.__ae.seek(${f / fps}), window.__ae.sample())`);
      for (const e of s) {
        const k = `${e.t}:${e.id}`;
        if (!byKey.has(k)) byKey.set(k, new Array(N).fill(null));
        byKey.get(k)![f] = e;
        samples++;
        if (!e.exact) inexact++;
      }
      if (f % 60 === 0) log(`  sampled ${f + 1}/${N} frames`);
    }
    if (inexact) warnings.add(`${inexact} of ${samples} element samples had a transform the matrix could not follow: placed by their box (no rotation)`);
    // paints and pictures: one PNG each, painted alone in a blank, transparent page of the same origin (its fonts and
    // pictures load the same way; nothing of the scene's page can bleed in)
    const sceneServe = sceneServer(opts.file, await fs.readFile(opts.file), opts.fontsDir);
    const blank = Buffer.from('<!doctype html><html style="background:transparent"><head><meta charset="utf-8"></head><body style="margin:0;background:transparent"></body></html>');
    const paintPage = await c.page(64, 64, async (url) => (url === `${FAKE_ORIGIN}/__paint.html` ? { status: 200, type: 'text/html; charset=utf-8', body: blank } : sceneServe(url)));
    await paintPage.send('Page.navigate', { url: `${FAKE_ORIGIN}/__paint.html` });
    await paintPage.waitFor('document.readyState === "complete"', 10000);
    await paintPage.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    const files = new Map<string, { src: string; pad: number; w: number; h: number }>();
    for (const [k, fr] of byKey) {
      const first = fr.find(Boolean)!;
      if (first.t === 'paint') {
        // painted where it shows most: svg drawings (lines that draw on) at their last visible frame, the rest when
        // they are most opaque
        let fi = fr.findIndex(Boolean);
        if (first.why === 'svg') { for (let i = fr.length - 1; i >= 0; i--) if (fr[i]) { fi = i; break; } }
        else fr.forEach((e, i) => { if (e && e.o > (fr[fi]?.o ?? 0) + 1e-3) fi = i; });
        await page.eval(`window.__ae.seek(${fi / fps})`);
        const box = await page.eval<{ html: string; w: number; h: number; pad: number } | null>(`window.__ae.paintHtml(${JSON.stringify(first.id)})`);
        if (!box) continue;
        await paintPage.send('Emulation.setDeviceMetricsOverride', { width: Math.max(1, box.w), height: Math.max(1, box.h), deviceScaleFactor: 1, mobile: false });
        await paintPage.eval(`(() => { document.body.innerHTML = ${JSON.stringify(box.html)}; return Promise.all(Array.from(document.images).map((i) => i.decode().catch(() => null))).then(() => document.fonts.ready).then(() => true); })()`);
        await new Promise((r) => setTimeout(r, 20));
        const png = await paintPage.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: box.w, height: box.h, scale: 1 } });
        const name = `assets/paint_${String(first.id)}.png`;
        await fs.writeFile(path.join(opts.out, name), Buffer.from(png.data, 'base64'));
        files.set(k, { src: name, pad: box.pad, w: box.w, h: box.h });
        if (first.why) warnings.add(`painted as pictures (still editable as layers: move, scale, fade): ${first.why}`);
      } else if (first.t === 'img' && first.src) {
        const data = await page.eval<string | null>(`window.__ae.picture(${JSON.stringify(first.src)})`);
        if (!data) { warnings.add('a picture could not be read (another origin): left out'); continue; }
        const name = `assets/img_${String(first.id)}.png`;
        await fs.writeFile(path.join(opts.out, name), Buffer.from(data.split(',')[1]!, 'base64'));
        files.set(k, { src: name, pad: 0, w: first.nw ?? first.w, h: first.nh ?? first.h });
      }
    }
    await page.send('Emulation.setDefaultBackgroundColorOverride', {});
    // compositions: the root and one per timed child of the root
    const comps: AeComp[] = [{ id: 'root', name: path.basename(opts.file, '.html'), w: W, h: H, frames: N, startF: 0, inF: 0, outF: N, bg: rgbaOf(info.bg), layers: [], mattes: [] }];
    for (const h of hosts) comps.push({ id: `p${h.id}`, name: `${h.label}`.slice(0, 40) || `part ${h.id}`, w: W, h: H, frames: N, startF: 0, inF: Math.round(h.s * fps), outF: Math.min(N, Math.round(h.e * fps)), bg: null, layers: [], mattes: [] });
    const compOf = (host: number) => comps.find((c) => c.id === (host ? `p${host}` : 'root')) ?? comps[0]!;
    const fonts = new Set<string>();
    for (const [k, fr] of byKey) {
      const first = fr.find(Boolean)!;
      const fi = fr.findIndex(Boolean);
      let li = fr.length - 1;
      while (li > 0 && !fr[li]) li--;
      // absent frames hold the nearest state, invisible
      let last = first;
      const full = fr.map((e) => (e ? (last = e) : { ...last, o: 0 }));
      const tr = full.map((e) => decompose(e.M));
      const layer: AeLayer = {
        key: k, type: first.t === 'box' ? 'shape' : first.t === 'img' ? 'image' : first.t === 'paint' ? 'paint' : 'text',
        name: first.t === 'text' ? (first.txt ?? '').slice(0, 40) : `${first.t} ${first.id}`, inF: fi, outF: li + 1, order: [...first.z, first.n],
        pos: track(tr.map((t) => [t.x, t.y]), [0.25, 0.25]), scale: track(tr.map((t) => [t.sx, t.sy]), [0.15, 0.15]),
        rot: track(tr.map((t) => [t.rot]), [0.05]), op: track(full.map((e) => [e.o * 100]), [0.4]),
      };
      if (first.t === 'box') {
        layer.size = track(full.map((e) => [e.w, e.h]), [0.25, 0.25]);
        layer.radius = track(full.map((e) => [e.r ?? 0]), [0.25]);
        layer.fill = track(full.map((e) => e.bg ?? [0, 0, 0, 0]), [0.004, 0.004, 0.004, 0.004]);
        layer.border = track(full.map((e) => [e.bw ?? 0, ...(e.bc ?? [0, 0, 0, 0])]), [0.1, 0.004, 0.004, 0.004, 0.004]);
        const sh = first.sh && first.sh !== null && typeof first.sh === 'object' && first.sh.c ? first.sh : null;
        layer.shadow = sh ? { x: sh.x, y: sh.y, blur: sh.blur, c: sh.c! } : null;
      } else if (first.t === 'paint' || first.t === 'img') {
        const f = files.get(k);
        if (!f) continue;
        Object.assign(layer, { src: f.src, pad: f.pad, srcW: f.w, srcH: f.h });
        if (first.t === 'img' && first.nw && first.nh) layer.scale = track(tr.map((t, i) => [(t.sx * full[i]!.w) / first.nw!, (t.sy * full[i]!.h) / first.nh!]), [0.15, 0.15]);
      } else {
        // text: the layer's anchor is the first line's baseline-left; a text that changes becomes a plan
        const keys: [number, string][] = [];
        full.forEach((e, i) => { if (!keys.length || keys[keys.length - 1]![1] !== e.txt) keys.push([i, e.txt ?? '']); });
        // one line: left-justified at its own left edge (exact); several lines keep the scene's alignment, anchored on
        // the first line's centre / right edge
        const multi = full.some((e) => (e.lines ?? 1) > 1);
        const justify = !multi ? 'left' : first.align === 'center' ? 'center' : first.align === 'right' || first.align === 'end' ? 'right' : 'left';
        const shift = (e: Sample) => (justify === 'center' ? (e.w0 ?? 0) / 2 : justify === 'right' ? e.w0 ?? 0 : 0);
        const lx = first.lx ?? 0, ly = first.ly ?? 0;
        layer.pos = track(full.map((e) => { const M = e.M, x = (e.lx ?? lx) + shift(e) / Math.max(1e-6, Math.hypot(M[0]!, M[1]!)), y = e.ly ?? ly; return [M[0]! * x + M[2]! * y + M[4]!, M[1]! * x + M[3]! * y + M[5]!]; }), [0.25, 0.25]);
        const fam = famOf(first.ff ?? 'sans-serif');
        fonts.add(`${fam} ${first.fw}${first.fst === 'italic' ? ' italic' : ''}`);
        layer.text = {
          plan: planText(keys, fps),
          font: { family: fam, weight: parseInt(first.fw ?? '400', 10) || 400, italic: first.fst === 'italic', size: first.fs ?? 16, tracking: first.fs ? Math.round(((first.ls ?? 0) / first.fs) * 1000) : 0, leading: first.lh ?? 0 },
          color: track(full.map((e) => (e.col ?? [1, 1, 1, 1]).slice(0, 3)), [0.004, 0.004, 0.004]),
          justify,
        };
        if (multi) warnings.add('text of several lines keeps its line breaks from the font; check where the lines break if the font is a stand-in');
      }
      const comp = compOf(first.host);
      if (first.clip) {
        const mk = `clip:${first.clip.id}`;
        if (!comp.mattes.some((m) => m.key === mk)) {
          const ct = full.map((e) => decompose(e.clip ? e.clip.M : first.clip!.M));
          comp.mattes.push({ key: mk, pos: track(ct.map((t) => [t.x, t.y]), [0.25, 0.25]), scale: track(ct.map((t) => [t.sx, t.sy]), [0.15, 0.15]), rot: track(ct.map((t) => [t.rot]), [0.05]), w: first.clip.w, h: first.clip.h, r: first.clip.r });
        }
        layer.matte = mk;
      }
      if (first.blend) layer.blend = first.blend;
      comp.layers.push(layer);
    }
    const cmp = (a: number[], b: number[]) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d; } return 0; };
    for (const c2 of comps) c2.layers.sort((a, b) => cmp(a.order, b.order));
    const kept = comps.filter((c2) => c2.id === 'root' || c2.layers.length);
    // each part sits in the scene's composition where its own first layer paints
    for (const c2 of kept.slice(1)) {
      comps[0]!.layers.push({ key: `precomp:${c2.id}`, type: 'precomp', comp: c2.id, name: c2.name, inF: c2.inF, outF: c2.outF, order: c2.layers[0]!.order,
        pos: { v: [0, 0] }, scale: { v: [100, 100] }, rot: { v: [0] }, op: { v: [100] } });
    }
    comps[0]!.layers.sort((a, b) => cmp(a.order, b.order));
    const stats = { frames: N, layers: kept.reduce((s, c2) => s + c2.layers.length, 0), precomps: kept.length - 1, keys: 0, pictures: files.size, seconds: 0 };
    for (const c2 of kept) for (const l of c2.layers) for (const t of [l.pos, l.scale, l.rot, l.op]) if ('k' in t) stats.keys += t.k.length;
    stats.seconds = Math.round((Date.now() - T0) / 100) / 10;
    const ex: AeExport = { version: 1, name: path.basename(opts.file, '.html'), w: W, h: H, fps, duration: N / fps, frames: N, comps: kept, fonts: [...fonts], warnings: [...warnings], stats };
    await fs.writeFile(path.join(opts.out, 'scene_ae.json'), JSON.stringify(ex));
    return ex;
  } finally {
    await c.close();
  }
}

function rgbaOf(s: string): number[] | null {
  const m = /rgba?\(([^)]+)\)/.exec(s || '');
  if (!m) return null;
  const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
  return (p[3] ?? 1) > 0.01 ? [p[0]! / 255, p[1]! / 255, p[2]! / 255] : null;
}
