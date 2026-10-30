// The page side of the scene lint (services/sceneLint.ts): evaluated inside the scene page in the server's headless
// Chrome, never sent to a client. It seeks the scene's timeline exactly like the renderer and reports, per moment,
// the geometry of what is on screen: text blocks (glyph boxes, the box that clips them, font, colours, opacity) and
// the outer elements that cross the frame edge, plus a compact signature of everything for the motion check.
// Plain JS in a string: the server is compiled without DOM types.
export const PROBE_JS = String.raw`(() => {
  if (window.__lint) return true;
  const root = document.querySelector('[data-composition-id]');
  const tl = window.__timelines[root.dataset.compositionId];
  tl.pause();
  const W = +root.dataset.width || innerWidth, H = +root.dataset.height || innerHeight;
  const clips = Array.from(root.querySelectorAll('[data-start]')).map((el) => ({ el, s: +el.dataset.start || 0, e: (+el.dataset.start || 0) + (+el.dataset.duration || 1e9) }));
  const anims = () => (document.getAnimations ? document.getAnimations() : []);
  const seek = (t) => {
    for (const c of clips) c.el.style.visibility = t >= c.s && t < c.e ? '' : 'hidden';
    tl.seek(t + 1e-4, true);
    for (const a of anims()) { try { a.pause(); a.currentTime = t * 1000; } catch (e) {} }
  };
  // the template's content: the design stage of built scenes, else the whole composition
  const stage = root.querySelector(':scope > .stage') || root;
  let next = 1;
  const idOf = (el) => el.__lintId || (el.__lintId = next++);
  const r1 = (x) => Math.round(x * 10) / 10;
  const isCaption = (el) => !!(el.closest && el.closest('.kcap'));
  const blurred = (el) => {
    for (let a = el; a && a !== root; a = a.parentElement) { const f = style(a).filter; if (f && f !== 'none' && /blur\((?!0px)/.test(f)) return true; }
    return false;
  };
  // inside a layer bigger than the frame (a camera zoom / pan over a desktop or a page): its edges are cropped on purpose
  const zoomed = (el) => {
    for (let a = el.parentElement; a && a !== stage && a !== root; a = a.parentElement) {
      const r = a.getBoundingClientRect();
      if (r.width >= W * 0.98 && r.height >= H * 0.6 && (r.left < -2 || r.top < -2 || r.right > W + 2 || r.bottom > H + 2)) return true;
    }
    return false;
  };

  // per-sample caches
  let cs = new Map(), op = new Map();
  const style = (el) => { let s = cs.get(el); if (!s) { s = getComputedStyle(el); cs.set(el, s); } return s; };
  const opacity = (el) => {
    if (!el || el === document.documentElement) return 1;
    let o = op.get(el);
    if (o === undefined) { const s = style(el); o = s.display === 'none' ? 0 : (+s.opacity) * opacity(el.parentElement); op.set(el, o); }
    return o;
  };
  const visible = (el) => style(el).visibility !== 'hidden' && opacity(el) > 0.02;
  const decor = (el) => {
    const f = style(el).filter;
    if (f && f !== 'none') { const m = /blur\(([\d.]+)px\)/.exec(f); if (m && +m[1] >= 6) return true; }
    return false;
  };
  const rgba = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };

  // text blocks: text nodes grouped by their nearest non-inline ancestor
  function blocks() {
    const out = new Map();
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      let b = n.parentElement;
      if (!b || b.closest('script,style,svg defs')) continue;
      while (b !== root && b.parentElement && (style(b).display === 'inline' || style(b).display === 'contents')) b = b.parentElement;
      let g = out.get(b);
      if (!g) out.set(b, (g = []));
      g.push(n);
    }
    return out;
  }

  function textInfo(b, nodes) {
    if (!visible(b)) return null;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, tops = new Set(), txt = '';
    for (const n of nodes) {
      const p = n.parentElement;
      if (!p || !visible(p)) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) {
        if (r.width < 0.5 || r.height < 0.5) continue;
        x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); tops.add(Math.round(r.top / 4));
      }
      txt += n.nodeValue;
    }
    if (x1 <= x0) return null;
    txt = txt.replace(/\s+/g, ' ').trim();
    const s = style(b);
    const br = b.getBoundingClientRect();
    const k = b.offsetWidth ? br.width / b.offsetWidth : 1;
    // the nearest ancestor that clips (overflow other than visible), up to the composition root; a text entirely
    // outside any ancestor that clips (a dock pushed past a desktop's edge by a camera zoom) is not drawn at all
    // vis: the part of the text all those boxes let through (what can be drawn at all)
    let clip = null, clipId = 0, away = false;
    const vis = [x0, y0, x1, y1];
    for (let a = b; a && a !== root; a = a.parentElement) {
      const as = style(a);
      if (as.overflowX !== 'visible' || as.overflowY !== 'visible') {
        const r = a.getBoundingClientRect();
        if (!clip) { clip = [r1(r.left), r1(r.top), r1(r.right), r1(r.bottom)]; clipId = idOf(a); }
        if (x1 <= r.left || x0 >= r.right || y1 <= r.top || y0 >= r.bottom) { away = true; break; }
        vis[0] = Math.max(vis[0], r.left); vis[1] = Math.max(vis[1], r.top); vis[2] = Math.min(vis[2], r.right); vis[3] = Math.min(vis[3], r.bottom);
      }
    }
    if (vis[2] <= vis[0] || vis[3] <= vis[1]) away = true;
    // shown: inside the boxes that clip it and not covered by something drawn above it (sampled at its middle)
    let shown = !away;
    if (clip && (x1 <= clip[0] || x0 >= clip[2] || y1 <= clip[1] || y0 >= clip[3])) shown = false;
    if (shown) {
      const cx = Math.min(Math.max((x0 + x1) / 2, 1), W - 1), cy = Math.min(Math.max((y0 + y1) / 2, 1), H - 1);
      const top = document.elementFromPoint(cx, cy);
      // (a text that lets the pointer through, pointer-events: none, cannot be told from what covers it: kept)
      if (top && !(b.contains(top) || top.contains(b)) && s.pointerEvents !== 'none') shown = false;
    }
    const fill = s.webkitTextFillColor && s.webkitTextFillColor !== s.color ? s.webkitTextFillColor : s.color;
    return {
      id: idOf(b), text: txt.slice(0, 160), chars: txt.length,
      r: [r1(x0), r1(y0), r1(x1), r1(y1)], box: [r1(br.left), r1(br.top), r1(br.right), r1(br.bottom)], clip, clipId, vis: away ? null : vis.map(r1),
      lines: tops.size, px: r1(parseFloat(s.fontSize) * k), weight: +s.fontWeight || 400,
      color: rgba(fill), stroke: parseFloat(s.webkitTextStrokeWidth) > 0.5 ? rgba(s.webkitTextStrokeColor) : null, shadow: s.textShadow && s.textShadow !== 'none',
      clipText: (s.backgroundClip || s.webkitBackgroundClip) === 'text',
      ellipsis: s.textOverflow === 'ellipsis' && b.scrollWidth > b.clientWidth + 1,
      op: r1(opacity(b)), shown: shown, blurred: blurred(b), zoomed: zoomed(b), caption: isCaption(b), inStage: stage === root || stage.contains(b),
    };
  }

  // elements of the content that cross the frame edge (outermost only), and the motion signature
  function elements() {
    const list = stage === root ? Array.from(root.querySelectorAll('*')) : [stage].concat(Array.from(stage.querySelectorAll('*')));
    const sig = [], cut = [], crossing = new Map();
    for (const el of list) {
      if (el.closest('defs') || el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue;
      if (!visible(el) || decor(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const s = style(el);
      sig.push(idOf(el) + ':' + Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + ',' + Math.round(r.height) + ',' + Math.round(opacity(el) * 25) + ',' + s.color + s.backgroundColor + (el instanceof SVGGeometryElement ? s.strokeDashoffset : '') + (el.childElementCount ? '' : '|' + (el.textContent || '').slice(0, 40)));
      if (el === stage) continue;
      const big = r.width * r.height > W * H * 0.85;
      if (big) continue;
      const tol = (v) => Math.max(3, v * 0.02);
      const edges = [];
      if (r.left < -tol(r.width) && r.right > 0) edges.push('left');
      if (r.right > W + tol(r.width) && r.left < W) edges.push('right');
      if (r.top < -tol(r.height) && r.bottom > 0) edges.push('top');
      if (r.bottom > H + tol(r.height) && r.top < H) edges.push('bottom');
      if (!edges.length) continue;
      // cut by a box of its own before the frame (a chat scrolled up inside a phone): not cut by the frame
      let inside = false;
      for (let a = el.parentElement; a && a !== root && !inside; a = a.parentElement) {
        const as = style(a);
        if (as.overflowX === 'visible' && as.overflowY === 'visible') continue;
        const c = a.getBoundingClientRect();
        if (c.left >= -tol(r.width) && c.right <= W + tol(r.width) && c.top >= -tol(r.height) && c.bottom <= H + tol(r.height)) inside = true;
      }
      if (inside) continue;
      crossing.set(el, edges.join('+'));
      if (zoomed(el)) continue;
      const pe = crossing.get(el.parentElement);
      if (pe && pe === edges.join('+')) continue;
      const out = Math.max(0, -r.left) + Math.max(0, r.right - W) + Math.max(0, -r.top) + Math.max(0, r.bottom - H);
      const span = edges.some((e) => e === 'left' || e === 'right') ? r.width : r.height;
      cut.push({ id: idOf(el), edges: edges.join('+'), r: [r1(r.left), r1(r.top), r1(r.right), r1(r.bottom)], outside: r1(out / span), text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80), kind: el instanceof SVGElement ? 'graphic' : el.childElementCount || (el.textContent || '').trim() ? 'element' : 'shape' });
    }
    return { sig, cut };
  }

  function sample(t) {
    seek(t);
    cs = new Map(); op = new Map();
    const texts = [];
    for (const [b, nodes] of blocks()) { const i = textInfo(b, nodes); if (i) texts.push(i); }
    const e = elements();
    return { t: t, texts: texts, cut: e.cut, sig: e.sig };
  }

  // the pixels behind the text: every glyph, stroke and text shadow made transparent
  const hide = document.createElement('style');
  hide.textContent = '* { color: transparent !important; -webkit-text-fill-color: transparent !important; -webkit-text-stroke-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; } svg text { fill: transparent !important; stroke: transparent !important; }';
  window.__lint = {
    W: W, H: H, dur: +root.dataset.duration || tl.duration(), fps: +root.dataset.fps || 30,
    samples: (ts) => ts.map(sample),
    seek: (t) => { seek(t); return true; },
    hideText: (on) => { if (on) document.head.appendChild(hide); else hide.remove(); return true; },
  };
  return true;
})()`;
