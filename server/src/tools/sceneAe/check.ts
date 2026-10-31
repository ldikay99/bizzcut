// The frame comparison of an After Effects export, without After Effects: build.jsx runs against the stand-in DOM
// (mockAe.ts), the resulting compositions are drawn at chosen times in the same Chrome as the scene (absolutely
// placed boxes, pictures and text with the layers' evaluated transforms, keys, expressions, animators and mattes),
// and each drawing is compared with the scene's own frame at that time: SSIM on luma (ffmpeg), plus a sheet with the
// scene on the left and the rebuilt layers on the right. What this measures is the export and the build script (every
// layer where it should be, with its look and timing); After Effects' own renderer (fonts it lacks, its blur and
// shadow maths) is the part only aerender can check (--aerender).
import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { cleanEnv } from '../../config.js';
import { FAKE_ORIGIN } from '../../services/chromePipe.js';
import { openScene } from './export.js';
import { type MComp, type MLayer, Prop, runJsx } from './mockAe.js';
import { SAMPLER_JS } from './sampler.js';

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const arr = (v: unknown, d: number[]) => (Array.isArray(v) ? (v as number[]) : d);
const css = (c: number[], a = 1) => `rgba(${Math.round(c[0]! * 255)},${Math.round(c[1]! * 255)},${Math.round(c[2]! * 255)},${a})`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function xform(l: MLayer, t: number) {
  const g = l.property('ADBE Transform Group');
  const a = arr(g.property('ADBE Anchor Point').valueAt(t), [0, 0]);
  const x = num(g.property('ADBE Position_0').valueAt(t)), y = num(g.property('ADBE Position_1').valueAt(t));
  const s = arr(g.property('ADBE Scale').valueAt(t), [100, 100]);
  const r = num(g.property('ADBE Rotate Z').valueAt(t));
  const o = num(g.property('ADBE Opacity').valueAt(t), 100);
  return { a, x, y, s, r, o, css: `transform-origin:0 0;transform:translate(${x}px,${y}px) rotate(${r}deg) scale(${s[0]! / 100},${s[1]! / 100}) translate(${-a[0]!}px,${-a[1]!}px);opacity:${o / 100}` };
}

function shapeHtml(l: MLayer, t: number): string {
  let out = '';
  for (const g of [...l.property('ADBE Root Vectors Group').added].reverse()) {
    const items = g.property('ADBE Vectors Group').added;
    const rect = items.find((p) => p.matchName === 'ADBE Vector Shape - Rect');
    if (!rect) continue;
    const size = arr(rect.property('ADBE Vector Rect Size').valueAt(t), [0, 0]), pos = arr(rect.property('ADBE Vector Rect Position').valueAt(t), [0, 0]);
    const rr = num(rect.property('ADBE Vector Rect Roundness').valueAt(t));
    const fill = items.find((p) => p.matchName === 'ADBE Vector Graphic - Fill'), stroke = items.find((p) => p.matchName === 'ADBE Vector Graphic - Stroke');
    const sw = stroke ? num(stroke.property('ADBE Vector Stroke Width').valueAt(t)) : 0;
    const bg = fill ? css(arr(fill.property('ADBE Vector Fill Color').valueAt(t), [1, 0, 0]), num(fill.property('ADBE Vector Fill Opacity').valueAt(t), 100) / 100) : 'transparent';
    const bd = stroke ? `${sw}px solid ${css(arr(stroke.property('ADBE Vector Stroke Color').valueAt(t), [1, 1, 1]), num(stroke.property('ADBE Vector Stroke Opacity').valueAt(t), 100) / 100)}` : 'none';
    let sh = '';
    const ds = l.property('ADBE Effect Parade').added.find((p) => p.matchName === 'ADBE Drop Shadow');
    if (ds) {
      const dir = (num(ds.property('ADBE Drop Shadow-0003').valueAt(t)) * Math.PI) / 180, dist = num(ds.property('ADBE Drop Shadow-0004').valueAt(t));
      sh = `box-shadow:${dist * Math.sin(dir)}px ${-dist * Math.cos(dir)}px ${num(ds.property('ADBE Drop Shadow-0005').valueAt(t))}px ${css(arr(ds.property('ADBE Drop Shadow-0001').valueAt(t), [0, 0, 0]), num(ds.property('ADBE Drop Shadow-0002').valueAt(t)) / 255)};`;
    }
    out += `<div style="position:absolute;box-sizing:border-box;left:${pos[0]! - size[0]! / 2 - sw / 2}px;top:${pos[1]! - size[1]! / 2 - sw / 2}px;width:${size[0]! + sw}px;height:${size[1]! + sw}px;background:${bg};background-clip:padding-box;border:${bd};border-radius:${rr + sw / 2}px;${sh}"></div>`;
  }
  return out;
}

function textHtml(l: MLayer, t: number, layerOf: (n: string) => MLayer | undefined): string {
  const docP = l.property('ADBE Text Properties').property('ADBE Text Document');
  const td = (docP.valueAt(t) ?? {}) as Record<string, unknown>;
  let text = String(td.text ?? '');
  if (docP.expression) {
    const slider = l.property('ADBE Effect Parade').added.find((p) => p.matchName === 'ADBE Slider Control');
    const effect = () => () => (slider ? num(slider.property('ADBE Slider Control-0001').valueAt(t)) : 0);
    try { text = String(vm.runInNewContext(docP.expression, { effect, time: t, Math })); } catch { /* the stored text */ }
  }
  void layerOf;
  const m = /^scene font: (.+?) (\d{3})( italic)?/.exec(l.comment);
  const fam = m ? m[1]! : 'sans-serif', wt = m ? m[2]! : '400', it = m?.[3] ? 'italic' : 'normal';
  let color = arr(td.fillColor, [1, 1, 1]);
  let shown = text.length;
  for (const an of l.property('ADBE Text Properties').property('ADBE Text Animators').added) {
    const props = an.property('ADBE Text Animator Properties').added;
    const fc = props.find((p) => p.matchName === 'ADBE Text Fill Color');
    if (fc) color = arr(fc.valueAt(t), color);
    if (props.some((p) => p.matchName === 'ADBE Text Opacity')) {
      const sel = an.property('ADBE Text Selectors').added[0];
      if (sel) shown = Math.round((num(sel.property('ADBE Text Percent Start').valueAt(t)) / 100) * text.length);
    }
  }
  const just = String(td.justification);
  const shift = just === 'CENTER_JUSTIFY' ? '-50%' : just === 'RIGHT_JUSTIFY' ? '-100%' : '0';
  const lh = !td.autoLeading && num(td.leading) > 0 ? `${num(td.leading)}px` : 'normal';
  const vis = esc(text.slice(0, shown)).replace(/\r/g, '\n'), hid = esc(text.slice(shown)).replace(/\r/g, '\n');
  const font = `${it} ${wt} ${num(td.fontSize, 36)}px "${fam}"`;
  return `<div class="ae-text" data-font='${font.replace(/'/g, '&#39;')}' style="position:absolute;left:0;top:0;white-space:pre;font:${esc(font)};line-height:${lh};letter-spacing:${(num(td.tracking) / 1000) * num(td.fontSize, 36)}px;text-align:${just === 'CENTER_JUSTIFY' ? 'center' : just === 'RIGHT_JUSTIFY' ? 'right' : 'left'};color:${css(color)};transform:translateX(${shift})"><span class="ae-base" style="display:inline-block;width:0;height:0;vertical-align:baseline"></span>${vis}<span style="opacity:0">${hid}</span></div>`;
}

function matteClip(m: MLayer, t: number): string {
  const x = xform(m, t);
  const g = m.property('ADBE Root Vectors Group').added[0];
  const rect = g?.property('ADBE Vectors Group').added.find((p) => p.matchName === 'ADBE Vector Shape - Rect');
  if (!rect) return '';
  const size = arr(rect.property('ADBE Vector Rect Size').valueAt(t), [0, 0]), pos = arr(rect.property('ADBE Vector Rect Position').valueAt(t), [0, 0]);
  const rad = (x.r * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
  const pt = (px: number, py: number) => {
    const lx = ((px - x.a[0]!) * x.s[0]!) / 100, ly = ((py - x.a[1]!) * x.s[1]!) / 100;
    return `${x.x + lx * c - ly * s}px ${x.y + lx * s + ly * c}px`;
  };
  const x0 = pos[0]! - size[0]! / 2, y0 = pos[1]! - size[1]! / 2;
  return `clip-path:polygon(${pt(x0, y0)},${pt(x0 + size[0]!, y0)},${pt(x0 + size[0]!, y0 + size[1]!)},${pt(x0, y0 + size[1]!)});`;
}

function compHtml(c: MComp, t: number, assets: (file: string) => string): string {
  let out = '';
  const fps = c.frameRate;
  for (const l of [...c.layers.list].reverse()) {
    if (!l.enabled) continue;
    if (t < l.inPoint - 1e-6 || t >= l.outPoint - 1e-6 / fps) continue;
    const x = xform(l, t);
    let inner = '';
    if (l.kind === 'shape') inner = shapeHtml(l, t);
    else if (l.kind === 'text') inner = textHtml(l, t, () => undefined);
    else if (l.kind === 'solid') inner = `<div style="position:absolute;left:0;top:0;width:${c.width}px;height:${c.height}px;background:${css(l.color ?? [0, 0, 0])}"></div>`;
    else if (l.kind === 'footage' && l.source?.file) inner = `<img src="${assets(l.source.file)}" style="position:absolute;left:0;top:0">`;
    else if (l.kind === 'comp' && l.source) inner = compHtml(l.source as MComp, t - l.startTime, assets);
    const blend = l.blendingMode ? `mix-blend-mode:${l.blendingMode === 'ADD' ? 'plus-lighter' : l.blendingMode.toLowerCase().replace(/_/g, '-')};` : '';
    const el = `<div style="position:absolute;left:0;top:0;${x.css};${blend}">${inner}</div>`;
    out += l.matte ? `<div style="position:absolute;left:0;top:0;width:${c.width}px;height:${c.height}px;${matteClip(l.matte, t)}">${el}</div>` : el;
  }
  return out;
}

export function previewHtml(root: MComp, t: number, fontCss: string, assets: (file: string) => string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss}
html,body{margin:0;padding:0;background:#000}#c{position:relative;overflow:hidden;width:${root.width}px;height:${root.height}px;background:${css(root.bgColor)}}</style></head>
<body><div id="c">${compHtml(root, t, assets)}</div>
<script>
// point text sits on its baseline: lift each block so its first baseline is at the layer's anchor
for (const d of document.querySelectorAll('.ae-text')) { const b = d.querySelector('.ae-base'); d.style.top = (-(b.getBoundingClientRect().top - d.getBoundingClientRect().top)) + 'px'; }
window.__done = true;
</script></body></html>`;
}

export interface CheckRow { t: number; ssim: number; scene: string; rebuilt: string }

/** Run build.jsx on the stand-in DOM, draw it at `times` and compare with the scene's frames. */
export async function checkExport(opts: { file: string; out: string; fontsDir: string; times: number[]; log?: (s: string) => void }) {
  const jsxPath = path.join(opts.out, 'build.jsx');
  const T0 = Date.now();
  const built = runJsx(await fs.readFile(jsxPath, 'utf8'), jsxPath);
  const tBuild = Date.now() - T0;
  const rootName = path.basename(opts.file, '.html');
  const root = built.comps.find((c) => c.name === rootName) ?? built.comps[0]!;
  const layers = built.comps.reduce((s, c) => s + c.layers.list.length, 0);
  let keys = 0, sourceTextKeys = 0;
  const walk = (p: Prop) => { keys += p.keys.length; if (p.matchName === 'ADBE Text Document') sourceTextKeys += p.keys.length; for (const c of p.children.values()) walk(c); for (const c of p.added) walk(c); };
  for (const c of built.comps) for (const l of c.layers.list) walk(l.root);
  const vdir = path.join(opts.out, 'check');
  await fs.mkdir(vdir, { recursive: true });
  const { c, page, W, H } = await openScene(opts.file, opts.fontsDir, undefined, opts.out);
  const rows: CheckRow[] = [];
  try {
    await page.eval(SAMPLER_JS);
    const fontCss = await page.eval<string>("Array.from(document.styleSheets).flatMap((s) => { try { return Array.from(s.cssRules); } catch (e) { return []; } }).filter((r) => r.type === CSSRule.FONT_FACE_RULE).map((r) => r.cssText).join('\\n')");
    for (const t of opts.times) {
      await page.eval(`window.__ae.seek(${t})`);
      await new Promise((r) => setTimeout(r, 30));
      const a = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
      const sceneFile = path.join(vdir, `scene_${t.toFixed(2)}.png`);
      await fs.writeFile(sceneFile, Buffer.from(a.data, 'base64'));
      rows.push({ t, ssim: 0, scene: sceneFile, rebuilt: '' });
    }
    // the rebuilt layers, drawn in a page of the same origin (the scene's fonts load the same way)
    const assets = (file: string) => `${FAKE_ORIGIN}/__ae/${encodeURIComponent(path.relative(opts.out, file).replace(/\\/g, '/'))}`;
    for (const r of rows) {
      const html = previewHtml(root, r.t, fontCss, assets);
      await fs.writeFile(path.join(vdir, 'preview.html'), html);
      await page.eval(`(() => { document.open(); document.write(${JSON.stringify(html)}); document.close(); return true; })()`);
      await page.waitFor('window.__done === true && document.fonts.status === "loaded" && Array.from(document.images).every((i) => i.complete)', 15000);
      await new Promise((res) => setTimeout(res, 40));
      const b = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
      r.rebuilt = path.join(vdir, `rebuilt_${r.t.toFixed(2)}.png`);
      await fs.writeFile(r.rebuilt, Buffer.from(b.data, 'base64'));
    }
  } finally {
    await c.close();
  }
  for (const r of rows) {
    const s = spawnSync('ffmpeg', ['-hide_banner', '-i', r.scene, '-i', r.rebuilt, '-lavfi', '[0]format=gray[x];[1]format=gray[y];[x][y]ssim', '-f', 'null', '-'], { encoding: 'utf8', windowsHide: true, env: cleanEnv() });
    r.ssim = Number(/All:([\d.]+)/.exec(s.stderr ?? '')?.[1] ?? 0);
  }
  // the sheet: scene | rebuilt, one row per moment, 360 px wide each
  const inputs = rows.flatMap((r) => ['-i', r.scene, '-i', r.rebuilt]);
  const fc = rows.map((_, i) => `[${2 * i}]scale=360:-2[a${i}];[${2 * i + 1}]scale=360:-2[b${i}];[a${i}][b${i}]hstack[r${i}]`).join(';') + ';' + rows.map((_, i) => `[r${i}]`).join('') + `vstack=inputs=${rows.length}[o]`;
  if (rows.length > 1) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', fc, '-map', '[o]', path.join(vdir, 'compare.png')], { windowsHide: true, env: cleanEnv() });
  const mean = rows.reduce((s, r) => s + r.ssim, 0) / Math.max(1, rows.length);
  return { mean_ssim: Math.round(mean * 10000) / 10000, min_ssim: Math.round(Math.min(...rows.map((r) => r.ssim)) * 10000) / 10000, rows: rows.map((r) => ({ t: r.t, ssim: Math.round(r.ssim * 10000) / 10000 })), comps: built.comps.length, layers, keys, source_text_keys: sourceTextKeys, footage: built.footage.length, build_ms: tBuild, log: built.log, sheet: path.join(vdir, 'compare.png') };
}
