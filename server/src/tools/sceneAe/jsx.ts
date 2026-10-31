// The ExtendScript (ES3) that rebuilds an exported scene in After Effects as editable layers: File > Scripts > Run
// Script File... on build.jsx (next to its assets/ folder) in an empty project. It makes a folder with the scene's
// composition and one precomp per timed part, shape layers (rounded rectangles: fill, border, drop shadow), text layers
// (live text: counters as a slider + expression, typing as a Text Animator, a few strings as trimmed layers; never
// per-frame Source Text keys), footage for pictures and painted parts, track mattes for clipped parts, and keyframes
// for position (X / Y separated), scale, rotation, opacity, size, corner radius and colours. Fonts: the scene's family
// and weight when After Effects has it, else a common face of the same kind (the original is in the layer comment).
import type { AeExport } from './export.js';

const BODY = String.raw`
var BASE = File($.fileName).parent.fsName.replace(/\\/g, "/") + "/";
var FPS = D.fps, HOLD = KeyframeInterpolationType.HOLD;
function isK(tr) { return tr && tr.k !== undefined; }
function first(tr) { return isK(tr) ? tr.k[0][1] : tr.v; }
function anyOf(tr, fn) { if (!tr) return false; if (!isK(tr)) return fn(tr.v); for (var i = 0; i < tr.k.length; i++) if (fn(tr.k[i][1])) return true; return false; }
function put(prop, tr, map, hold) {
  if (!tr) return;
  if (!isK(tr)) { prop.setValue(map(tr.v)); return; }
  var ts = [], vs = [];
  for (var i = 0; i < tr.k.length; i++) { ts.push(tr.k[i][0] / FPS); vs.push(map(tr.k[i][1])); }
  prop.setValuesAtTimes(ts, vs);
  if (hold) for (var j = 1; j <= prop.numKeys; j++) prop.setInterpolationTypeAtKey(j, HOLD, HOLD);
}
function transform(layer, L, anchor) {
  var g = layer.property("ADBE Transform Group");
  g.property("ADBE Anchor Point").setValue(anchor || [0, 0]);
  g.property("ADBE Position").dimensionsSeparated = true;
  put(g.property("ADBE Position_0"), L.pos, function (v) { return v[0]; });
  put(g.property("ADBE Position_1"), L.pos, function (v) { return v[1]; });
  put(g.property("ADBE Scale"), L.scale, function (v) { return [v[0], v[1]]; });
  put(g.property("ADBE Rotate Z"), L.rot, function (v) { return v[0]; });
  if (L.op) put(g.property("ADBE Opacity"), L.op, function (v) { return v[0]; });
}
function trim(layer, a, b) { layer.inPoint = a / FPS; if (b !== null && b !== undefined) layer.outPoint = b / FPS; }
function rect(contents, name, L, grow) {
  var g = contents.addProperty("ADBE Vector Group"); g.name = name;
  var v = g.property("ADBE Vectors Group");
  var r = v.addProperty("ADBE Vector Shape - Rect");
  var bw = L.border ? first(L.border)[0] : 0;
  put(r.property("ADBE Vector Rect Size"), L.size, function (s) { return [Math.max(0, s[0] - bw + grow), Math.max(0, s[1] - bw + grow)]; });
  put(r.property("ADBE Vector Rect Position"), L.size, function (s) { return [s[0] / 2, s[1] / 2]; });
  put(r.property("ADBE Vector Rect Roundness"), L.radius, function (x) { return Math.max(0, x[0] - bw / 2); });
  return v;
}
function shapeLayer(comp, L) {
  var layer = comp.layers.addShape();
  var v = rect(layer.property("ADBE Root Vectors Group"), "Box", L, 0);
  if (anyOf(L.border, function (b) { return b[0] > 0 && b[4] > 0.01; })) {
    var st = v.addProperty("ADBE Vector Graphic - Stroke");
    put(st.property("ADBE Vector Stroke Width"), L.border, function (b) { return b[0]; });
    put(st.property("ADBE Vector Stroke Color"), L.border, function (b) { return [b[1], b[2], b[3]]; });
    put(st.property("ADBE Vector Stroke Opacity"), L.border, function (b) { return b[0] > 0 ? b[4] * 100 : 0; });
  }
  if (anyOf(L.fill, function (c) { return c[3] > 0.01; })) {
    var fl = v.addProperty("ADBE Vector Graphic - Fill");
    put(fl.property("ADBE Vector Fill Color"), L.fill, function (c) { return [c[0], c[1], c[2]]; });
    put(fl.property("ADBE Vector Fill Opacity"), L.fill, function (c) { return c[3] * 100; });
  }
  if (L.shadow) {
    var ds = layer.property("ADBE Effect Parade").addProperty("ADBE Drop Shadow");
    ds.property("ADBE Drop Shadow-0001").setValue([L.shadow.c[0], L.shadow.c[1], L.shadow.c[2]]);
    ds.property("ADBE Drop Shadow-0002").setValue(L.shadow.c[3] * 255);
    ds.property("ADBE Drop Shadow-0003").setValue(Math.atan2(L.shadow.x, -L.shadow.y) * 180 / Math.PI);
    ds.property("ADBE Drop Shadow-0004").setValue(Math.sqrt(L.shadow.x * L.shadow.x + L.shadow.y * L.shadow.y));
    ds.property("ADBE Drop Shadow-0005").setValue(L.shadow.blur);
  }
  transform(layer, L);
  return layer;
}
var BLEND = { "multiply": "MULTIPLY", "screen": "SCREEN", "overlay": "OVERLAY", "darken": "DARKEN", "lighten": "LIGHTEN", "color-dodge": "COLOR_DODGE", "color-burn": "COLOR_BURN",
  "hard-light": "HARD_LIGHT", "soft-light": "SOFT_LIGHT", "difference": "DIFFERENCE", "exclusion": "EXCLUSION", "hue": "HUE", "saturation": "SATURATION", "color": "COLOR", "luminosity": "LUMINOSITY", "plus-lighter": "ADD" };
var FOOT = {};
function footage(src, folder) {
  if (FOOT[src]) return FOOT[src];
  var it = app.project.importFile(new ImportOptions(new File(BASE + src)));
  it.parentFolder = folder; FOOT[src] = it; return it;
}
function pictureLayer(comp, L, folder) {
  var layer = comp.layers.add(footage(L.src, folder));
  transform(layer, L, [L.pad || 0, L.pad || 0]);
  return layer;
}
var FALLBACK = { sans: ["Inter", "Helvetica Neue", "Arial"], serif: ["Georgia", "Times New Roman"], mono: ["Consolas", "Courier New"] };
var WEIGHTS = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };
function fontName(f) {
  var w = WEIGHTS[Math.round(f.weight / 100) * 100] || "Regular";
  var ps = f.family.replace(/\s+/g, "") + "-" + (w === "Regular" && f.italic ? "Italic" : w + (f.italic ? "Italic" : ""));
  return ps;
}
function textLayer(comp, L, str) {
  var layer = comp.layers.addText(str || " ");
  var sp = layer.property("ADBE Text Properties").property("ADBE Text Document");
  var td = sp.value;
  td.resetCharStyle(); td.resetParagraphStyle();
  td.text = str || " ";
  var f = L.text.font, want = fontName(f);
  try { td.font = want; } catch (e1) {}
  if (td.font !== want) {
    var kind = /mono|code|consol|courier/i.test(f.family) ? "mono" : /serif|georgia|times|playfair|garamond/i.test(f.family) && !/sans/i.test(f.family) ? "serif" : "sans";
    for (var i = 0; i < FALLBACK[kind].length; i++) {
      var alt = FALLBACK[kind][i].replace(/\s+/g, "") + "-" + (WEIGHTS[Math.round(f.weight / 100) * 100] || "Regular");
      try { td.font = alt; } catch (e2) {}
      if (td.font === alt) break;
    }
  }
  td.fontSize = f.size; td.applyFill = true; td.fillColor = first(L.text.color); td.applyStroke = false; td.tracking = f.tracking;
  if (f.leading > 0) { try { td.autoLeading = false; td.leading = f.leading; } catch (e3) {} }
  td.justification = L.text.justify === "center" ? ParagraphJustification.CENTER_JUSTIFY : L.text.justify === "right" ? ParagraphJustification.RIGHT_JUSTIFY : ParagraphJustification.LEFT_JUSTIFY;
  sp.setValue(td);
  layer.comment = "scene font: " + f.family + " " + f.weight + (f.italic ? " italic" : "") + (td.font !== want ? " (stand-in: " + td.font + ")" : "");
  transform(layer, L);
  if (isK(L.text.color)) {
    var an = layer.property("ADBE Text Properties").property("ADBE Text Animators").addProperty("ADBE Text Animator"); an.name = "Colour";
    an.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
    put(an.property("ADBE Text Animator Properties").addProperty("ADBE Text Fill Color"), L.text.color, function (c) { return [c[0], c[1], c[2]]; }, true);
  }
  layer.name = (str || "text").substr(0, 40);
  return layer;
}
function q(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\r") + '"'; }
function texts(comp, L) {
  var P = L.text.plan, out = [], i, lay;
  if (P.mode === "static") out.push(textLayer(comp, L, P.text));
  else if (P.mode === "split") { for (i = 0; i < P.parts.length; i++) if (P.parts[i][0] !== "") { lay = textLayer(comp, L, P.parts[i][0]); trim(lay, Math.max(L.inF, P.parts[i][1]), P.parts[i][2] === null ? L.outF : P.parts[i][2]); out.push(lay); } }
  else if (P.mode === "typing") {
    for (i = 0; i < P.before.length; i++) if (P.before[i][0] !== "") { lay = textLayer(comp, L, P.before[i][0]); trim(lay, Math.max(L.inF, P.before[i][1]), P.before[i][2]); out.push(lay); }
    lay = textLayer(comp, L, P.text); trim(lay, P.keys[0][0], L.outF); out.push(lay);
    var an = lay.property("ADBE Text Properties").property("ADBE Text Animators").addProperty("ADBE Text Animator"); an.name = "Typing";
    an.property("ADBE Text Animator Properties").addProperty("ADBE Text Opacity").setValue(0);
    var sel = an.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
    put(sel.property("ADBE Text Percent Start"), { k: P.keys }, function (n) { return 100 * n / Math.max(1, P.text.length); }, true);
  } else if (P.mode === "counter") {
    lay = textLayer(comp, L, P.prefix + P.keys[0][1] + P.suffix); out.push(lay);
    var sl = lay.property("ADBE Effect Parade").addProperty("ADBE Slider Control"); sl.name = "Count";
    put(sl.property("ADBE Slider Control-0001"), { k: P.keys }, function (n) { return n; }, true);
    lay.property("ADBE Text Properties").property("ADBE Text Document").expression =
      "// the Count slider drives the number\nvar v = effect(\"Count\")(1); var d = " + P.decimals + ", sep = " + q(P.sep) + ";\n" +
      "var s = Math.abs(v).toFixed(d), p = s.split(\".\"), w = p[0], o = \"\";\nwhile (sep && w.length > 3) { o = sep + w.substr(w.length - 3) + o; w = w.substr(0, w.length - 3); }\n" +
      q(P.prefix) + " + (v < 0 ? \"-\" : \"\") + w + o + (d ? (sep === \".\" ? \",\" : \".\") + p[1] : \"\") + " + q(P.suffix) + ";";
  }
  for (i = 0; i < out.length; i++) if (P.mode === "static" || P.mode === "counter") trim(out[i], L.inF, L.outF);
  return out;
}
function matteLayer(comp, M) {
  var layer = comp.layers.addShape(); layer.name = "matte " + M.key;
  var g = layer.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
  var v = g.property("ADBE Vectors Group"), r = v.addProperty("ADBE Vector Shape - Rect");
  r.property("ADBE Vector Rect Size").setValue([M.w, M.h]); r.property("ADBE Vector Rect Position").setValue([M.w / 2, M.h / 2]); r.property("ADBE Vector Rect Roundness").setValue(M.r);
  v.addProperty("ADBE Vector Graphic - Fill").property("ADBE Vector Fill Color").setValue([1, 1, 1]);
  transform(layer, M);
  layer.enabled = false;
  return layer;
}
(function () {
  var proj = app.project, made = {}, total = 0, failed = 0;
  var top = proj.items.addFolder(D.name + " (scene)"), fFoot = proj.items.addFolder("Pictures"), fParts = proj.items.addFolder("Parts");
  fFoot.parentFolder = top; fParts.parentFolder = top;
  for (var c = 0; c < D.comps.length; c++) {
    var C = D.comps[c];
    var comp = proj.items.addComp(C.id === "root" ? D.name : C.name, C.w, C.h, 1, Math.max(1, C.frames) / FPS, FPS);
    comp.parentFolder = C.id === "root" ? top : fParts;
    if (C.bg) comp.bgColor = C.bg;
    made[C.id] = comp;
  }
  for (var c2 = 0; c2 < D.comps.length; c2++) {
    var C2 = D.comps[c2], comp2 = made[C2.id], mattes = {};
    if (C2.bg) { var solid = comp2.layers.addSolid(C2.bg, "Background", C2.w, C2.h, 1, comp2.duration); solid.locked = true; }
    for (var m = 0; m < C2.mattes.length; m++) mattes[C2.mattes[m].key] = matteLayer(comp2, C2.mattes[m]);
    for (var i = 0; i < C2.layers.length; i++) {
      var L = C2.layers[i], ls = [];
      try {
        if (L.type === "shape") ls = [shapeLayer(comp2, L)];
        else if (L.type === "image" || L.type === "paint") ls = [pictureLayer(comp2, L, fFoot)];
        else if (L.type === "text") ls = texts(comp2, L);
        else if (L.type === "precomp") ls = [comp2.layers.add(made[L.comp])];
        for (var j = 0; j < ls.length; j++) {
          if (L.type !== "text") { ls[j].name = L.name; trim(ls[j], L.inF, L.outF); }
          if (L.blend && BLEND[L.blend]) { try { ls[j].blendingMode = BlendingMode[BLEND[L.blend]]; } catch (eB) {} }
          if (L.matte && mattes[L.matte]) { try { ls[j].setTrackMatte(mattes[L.matte], TrackMatteType.ALPHA); } catch (eM) {} }
          total++;
        }
      } catch (e) { failed++; }
    }
  }
  made.root.openInViewer && made.root.openInViewer();
  $.writeln("scene rebuilt: " + D.comps.length + " compositions, " + total + " layers" + (failed ? ", " + failed + " failed" : ""));
})();
`;

/** The build script with the export embedded (ES3: the data is an object literal). */
export function writeJsx(ex: AeExport): string {
  return `// ${ex.name}: rebuild this scene in After Effects as editable layers. File > Scripts > Run Script File... with this
// file next to its assets/ folder, in an empty project (it adds a folder "${ex.name.replace(/[\r\n]/g, ' ')} (scene)").
// ${ex.comps.length} compositions, ${ex.stats.layers} layers, ${ex.frames} frames at ${ex.fps} fps. Fonts used: ${ex.fonts.join(', ').replace(/[\r\n]/g, ' ') || 'none'}.
var D = ${JSON.stringify(ex)};
${BODY}`;
}
