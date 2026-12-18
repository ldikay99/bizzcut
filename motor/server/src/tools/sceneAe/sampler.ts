// The page side of the After Effects export (owner-only tool, never sent to a client): evaluated inside a built scene
// in the server's headless Chrome. It seeks the scene like the renderer (t + 0.1 ms, timed children shown only inside
// their window, CSS animations paused at t) and reports, per frame, every painted element of the scene as what After
// Effects can rebuild natively:
//   box   a rectangle with a flat fill, rounded corners, a uniform border and at most one outer shadow (a shape layer)
//   paint anything else that paints itself (gradients, images in CSS, several shadows, backdrop blur, svg, canvas):
//         one PNG painted by Chrome on first sight (`bake`), placed and animated like a box
//   img   a picture (footage)
//   text  a text node: its lines, font, size, colour, letter spacing and the baseline origin of the first line
// with the element's composed transform in the scene (2x2 matrix + translation of its local top-left), its opacity
// (the product down the tree), its paint order and the clip box (overflow / clip-path inset) that crops it.
// Plain JS in a string: the server is compiled without DOM types.
export const SAMPLER_JS = String.raw`(() => {
  if (window.__ae) return true;
  const root = document.querySelector('[data-composition-id]');
  const tl = window.__timelines[root.dataset.compositionId];
  tl.pause();
  const W = +root.dataset.width || innerWidth, H = +root.dataset.height || innerHeight;
  const timed = Array.from(root.querySelectorAll('[data-start]')).map((el) => ({ el, s: +el.dataset.start || 0, e: (+el.dataset.start || 0) + (+el.dataset.duration || 1e9) }));
  const seek = (t) => {
    for (const c of timed) c.el.style.visibility = t >= c.s && t < c.e ? '' : 'hidden';
    tl.seek(t + 1e-4, true);
    for (const a of (document.getAnimations ? document.getAnimations() : [])) { try { a.pause(); a.currentTime = t * 1000; } catch (e) {} }
  };
  let next = 1;
  const idOf = (el) => el.__aeId || (el.__aeId = next++);
  const rgba = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1]; };
  const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
  const apply = (M, x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
  const base = () => root.getBoundingClientRect();
  // the element's local box -> scene: its layout position, then its own transform about its origin
  const own = (el, cs) => {
    if (!cs.transform || cs.transform === 'none') return [1, 0, 0, 1, 0, 0];
    const m = new DOMMatrix(cs.transform);
    const o = cs.transformOrigin.split(' ').map(parseFloat);
    return mul(mul([1, 0, 0, 1, o[0], o[1]], [m.a, m.b, m.c, m.d, m.e, m.f]), [1, 0, 0, 1, -o[0], -o[1]]);
  };
  const matrixOf = (el) => {
    const chain = [];
    for (let a = el; a && a !== root; a = a.parentElement) chain.push(a);
    // offsets are relative to the offset parent; transforms of every ancestor apply about their own origin
    let M = [1, 0, 0, 1, 0, 0];
    const b0 = base();
    for (let i = chain.length - 1; i >= 0; i--) {
      const a = chain[i], cs = getComputedStyle(a);
      const p = a.parentElement;
      let ox = a.offsetLeft, oy = a.offsetTop;
      if (ox === undefined) {                                     // an svg element: no offset box
        const r = a.getBoundingClientRect(), b = base();
        const det = M[0] * M[3] - M[1] * M[2] || 1, dx = r.left - b.left - M[4], dy = r.top - b.top - M[5];
        ox = (M[3] * dx - M[2] * dy) / det; oy = (-M[1] * dx + M[0] * dy) / det;
        M = mul(M, mul([1, 0, 0, 1, ox, oy], own(a, cs)));
        continue;
      }
      if (a.offsetParent === p) {                                 // from the parent's padding edge: add its border
        const pcs = getComputedStyle(p); ox += parseFloat(pcs.borderLeftWidth) || 0; oy += parseFloat(pcs.borderTopWidth) || 0;
      } else if (p && a.offsetParent === p.offsetParent) { ox -= p.offsetLeft; oy -= p.offsetTop; }   // both from the same ancestor
      else if (p === root) { ox -= root.offsetLeft; oy -= root.offsetTop; }
      M = mul(M, mul([1, 0, 0, 1, ox, oy], own(a, cs)));
    }
    // check against the browser's own box; a matrix that does not land there falls back to the plain box
    const r = el.getBoundingClientRect(), w = el.offsetWidth || parseFloat(getComputedStyle(el).width) || r.width, h = el.offsetHeight || parseFloat(getComputedStyle(el).height) || r.height;
    const pts = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => apply(M, x, y));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const ok = Math.abs(Math.min(...xs) - (r.left - b0.left)) < 1.5 && Math.abs(Math.min(...ys) - (r.top - b0.top)) < 1.5 && Math.abs(Math.max(...xs) - (r.right - b0.left)) < 1.5;
    if (!ok) return { M: [r.width / Math.max(1, w), 0, 0, r.height / Math.max(1, h), r.left - b0.left, r.top - b0.top], exact: false };
    return { M, exact: true };
  };
  const opacityOf = (el) => { let o = 1; for (let a = el; a && a !== document.documentElement; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.display === 'none') return 0; o *= +cs.opacity; } return o; };
  const hidden = (el) => getComputedStyle(el).visibility === 'hidden';
  const zKey = (el) => { const k = []; for (let a = el; a && a !== root; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.position !== 'static' && cs.zIndex !== 'auto') k.unshift(+cs.zIndex || 0); } return k; };
  const clipOf = (el) => {
    for (let a = el.parentElement; a && a !== root; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const cp = cs.clipPath && cs.clipPath !== 'none';
      if (cs.overflow !== 'visible' || cs.overflowX !== 'visible' || cp) {
        const { M } = matrixOf(a);
        return { id: idOf(a), M, w: a.offsetWidth, h: a.offsetHeight, r: parseFloat(cs.borderTopLeftRadius) || 0, kind: cp ? 'clip-path' : 'overflow' };
      }
    }
    return null;
  };
  const paints = (cs) => {
    const bg = rgba(cs.backgroundColor), bw = parseFloat(cs.borderTopWidth) || 0, bc = rgba(cs.borderTopColor);
    const img = cs.backgroundImage && cs.backgroundImage !== 'none';
    const sh = cs.boxShadow && cs.boxShadow !== 'none';
    const bf = cs.backdropFilter && cs.backdropFilter !== 'none';
    return { bg, bw: bw > 0 && cs.borderTopStyle !== 'none' && bc && bc[3] > 0.01 ? bw : 0, bc, img, sh, bf, any: (bg && bg[3] > 0.01) || (bw > 0 && bc && bc[3] > 0.01) || img || sh || bf };
  };
  const shadow1 = (s) => {
    if (!s || s === 'none') return null;
    if (/,(?![^(]*\))/.test(s) || /inset/.test(s)) return 'complex';
    const c = rgba(s); const n = s.replace(/rgba?\([^)]*\)/, '').trim().split(/\s+/).map(parseFloat);
    return { x: n[0] || 0, y: n[1] || 0, blur: n[2] || 0, spread: n[3] || 0, c };
  };
  const uniformRadius = (cs) => new Set([cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius]).size === 1 && !/ /.test(cs.borderTopLeftRadius);
  const uniformBorder = (cs) => ['Right', 'Bottom', 'Left'].every((s) => cs['border' + s + 'Width'] === cs.borderTopWidth && cs['border' + s + 'Color'] === cs.borderTopColor);
  const ascent = {}; const ctx = document.createElement('canvas').getContext('2d');
  const asc = (cs) => { const f = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; if (!(f in ascent)) { ctx.font = f; const m = ctx.measureText('Hg'); ascent[f] = [m.fontBoundingBoxAscent, m.fontBoundingBoxDescent]; } return ascent[f]; };
  const caseOf = (t, tt) => (tt === 'uppercase' ? t.toUpperCase() : tt === 'lowercase' ? t.toLowerCase() : t);

  function sample() {
    const out = []; let order = 0;
    const b0 = base();
    const walk = (el) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none') return;
      const tag = el.tagName.toLowerCase();
      if (/^(script|style|template|audio|link|meta)$/.test(tag)) return;
      const visible = !hidden(el);
      const op = visible ? opacityOf(el) : 0;
      const isRoot = el === root;
      const timedHost = !isRoot && el.dataset && el.dataset.start !== undefined ? idOf(el) : null;
      if (!isRoot && op > 0.002) {
        const { M, exact } = matrixOf(el);
        const br = el.getBoundingClientRect();
        // svg elements have no offset box: their own width / height (or their box on screen)
        const w = el.offsetWidth ?? (parseFloat(cs.width) || br.width), h = el.offsetHeight ?? (parseFloat(cs.height) || br.height);
        const common = { id: idOf(el), n: order++, z: zKey(el), o: op, M, exact, w, h, clip: clipOf(el), host: hostOf(el), blend: cs.mixBlendMode && cs.mixBlendMode !== 'normal' ? cs.mixBlendMode : null };
        if (tag === 'img') { out.push({ ...common, t: 'img', src: el.currentSrc || el.src, nw: el.naturalWidth, nh: el.naturalHeight, fit: cs.objectFit }); return; }
        if (tag === 'svg' || tag === 'canvas' || tag === 'video') { if (w > 0 && h > 0) out.push({ ...common, t: 'paint', why: tag }); return; }
        const p = paints(cs);
        if (p.any && w > 0 && h > 0) {
          const s1 = shadow1(cs.boxShadow);
          const simple = !p.img && !p.bf && s1 !== 'complex' && uniformRadius(cs) && uniformBorder(cs) && !(cs.filter && cs.filter !== 'none');
          if (simple) out.push({ ...common, t: 'box', bg: p.bg, bw: p.bw, bc: p.bc, r: Math.min(/%$/.test(cs.borderTopLeftRadius) ? (parseFloat(cs.borderTopLeftRadius) / 100) * Math.min(w, h) : parseFloat(cs.borderTopLeftRadius) || 0, Math.min(w, h) / 2), sh: s1 });
          else out.push({ ...common, t: 'paint', why: p.bf ? 'backdrop blur' : p.img ? 'gradient / image' : s1 === 'complex' ? 'several shadows' : 'corners / border / filter' });
        }
        let ti = 0;
        for (const node of el.childNodes) {
          if (node.nodeType !== 3 || !/\S/.test(node.nodeValue)) continue;
          const range = document.createRange(); range.selectNodeContents(node);
          const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
          if (!rects.length) { ti++; continue; }
          const lines = []; for (const r of rects) { const last = lines[lines.length - 1]; if (last && Math.abs(last.top - r.top) < 2) { last.right = Math.max(last.right, r.right); } else lines.push({ top: r.top, left: r.left, right: r.right, h: r.height }); }
          // the words of each rendered line (After Effects point text breaks only where told to)
          const rows = []; const words = node.nodeValue.matchAll(/\S+/g);
          for (const wd of words) {
            const rr = document.createRange(); rr.setStart(node, wd.index); rr.setEnd(node, wd.index + wd[0].length);
            const b = rr.getClientRects()[0]; if (!b) continue;
            const last = rows[rows.length - 1];
            if (last && Math.abs(last.top - b.top) < Math.max(2, b.height * 0.5)) last.words.push(wd[0]); else rows.push({ top: b.top, words: [wd[0]] });
          }
          const [a, d] = asc(cs);
          const col = rgba(cs.color) || [1, 1, 1, 1];
          // the first line's baseline-left in the element's local box: the screen point back through M, then the
          // half leading and the ascent in local units
          const det = M[0] * M[3] - M[1] * M[2] || 1;
          const dx = lines[0].left - b0.left - M[4], dy = lines[0].top - b0.top - M[5];
          const lx = (M[3] * dx - M[2] * dy) / det, ly0 = (-M[1] * dx + M[0] * dy) / det;
          const sy = Math.hypot(M[2], M[3]) || 1;
          // the baseline itself: a zero-size inline block put before the text sits on it (removed at once)
          const mk = document.createElement('span'); mk.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;border:0;vertical-align:baseline';
          node.parentNode.insertBefore(mk, node);
          const mb = mk.getBoundingClientRect().top - lines[0].top; mk.remove();
          const ly = Number.isFinite(mb) ? ly0 + mb / sy : ly0 + (lines[0].h / sy - (a + d)) / 2 + a;
          const txt = caseOf(rows.map((r) => r.words.join(' ')).join('\r') || node.nodeValue.replace(/\s+/g, ' ').trim(), cs.textTransform);
          out.push({ ...common, id: idOf(el) + '.t' + ti, n: order++, o: op * col[3], t: 'text', txt, lines: lines.length, lx, ly,
            lh: lines.length > 1 ? (lines[1].top - lines[0].top) / sy : parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2,
            ff: cs.fontFamily, fw: cs.fontWeight, fst: cs.fontStyle, fs: parseFloat(cs.fontSize), ls: cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing),
            col, align: cs.textAlign, w0: lines[0].right - lines[0].left, width: Math.max(...lines.map((l) => l.right)) - Math.min(...lines.map((l) => l.left)) });
          ti++;
        }
      }
      if (timedHost !== null && !visible) return;
      for (const ch of el.children) walk(ch);
    };
    // the composition's own paint (a gradient background): the bottom layer
    const rcs = getComputedStyle(root);
    if (rcs.backgroundImage && rcs.backgroundImage !== 'none') out.push({ id: idOf(root), n: order++, z: [-1e9], o: 1, M: [1, 0, 0, 1, 0, 0], exact: true, w: W, h: H, clip: null, host: 0, blend: null, t: 'paint', why: 'gradient / image' });
    walk(root);
    return out;
  }
  // the timed child of the root an element belongs to (it becomes a precomp), or 0 for the root comp
  const hostOf = (el) => { for (let a = el; a && a !== root; a = a.parentElement) if (a.dataset && a.dataset.start !== undefined && a.parentElement === root) return idOf(a); return 0; };
  const hosts = () => timed.filter((c) => c.el.parentElement === root).map((c) => ({ id: idOf(c.el), s: c.s, e: Math.min(c.e, +root.dataset.duration || c.e), label: c.el.className || c.el.id || 'part' }));
  // one element painted alone, untransformed, on a transparent page: returns its box in the page (for a screenshot)
  let iso = null;
  function isolate(id) {
    const el = (function find(a) { if (a.__aeId === id) return a; for (const c of a.children) { const r = find(c); if (r) return r; } return null; })(root);
    if (!el) return null;
    unisolate();
    const cs = getComputedStyle(el);
    const tag = el.tagName.toLowerCase();
    const blur = /blur\(([\d.]+)px\)/.exec(cs.filter || '');
    const shadowRoom = cs.boxShadow && cs.boxShadow !== 'none' ? Math.max(0, ...cs.boxShadow.replace(/rgba?\([^)]*\)/g, '').split(/[\s,]+/).map((v) => Math.abs(parseFloat(v)) || 0)) * 2 : 0;
    const pad = 48 + Math.ceil(blur ? 3 * parseFloat(blur[1]) : 0) + Math.ceil(shadowRoom);
    const ew = el.offsetWidth ?? (parseFloat(cs.width) || el.getBoundingClientRect().width), eh = el.offsetHeight ?? (parseFloat(cs.height) || el.getBoundingClientRect().height);
    const clone = tag === 'svg' || tag === 'canvas' ? el.cloneNode(true) : document.createElement('div');
    if (tag === 'svg') {
      // the drawing's own colours resolved (classes and palette variables do not follow a copy out of the scene)
      const a = [el, ...el.querySelectorAll('*')], b = [clone, ...clone.querySelectorAll('*')];
      const props = ['fill', 'stroke', 'strokeWidth', 'strokeOpacity', 'fillOpacity', 'opacity', 'strokeDasharray', 'strokeDashoffset', 'strokeLinecap', 'strokeLinejoin', 'color', 'stopColor', 'stopOpacity', 'visibility', 'display'];
      a.forEach((x, i) => { const s = getComputedStyle(x); for (const k of props) b[i].style[k] = s[k]; });
    }
    if (tag === 'canvas') { const c2 = clone; c2.getContext('2d').drawImage(el, 0, 0); }
    const keep = ['background', 'backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'backgroundClip', 'border', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft',
      'borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius', 'boxShadow', 'backdropFilter', 'filter', 'color', 'fill', 'stroke'];
    for (const k of keep) clone.style[k] = cs[k];
    Object.assign(clone.style, { position: 'fixed', left: pad + 'px', top: pad + 'px', width: ew + 'px', height: eh + 'px', margin: '0', transform: 'none', opacity: '1', boxSizing: 'border-box', visibility: 'visible' });
    const holder = document.createElement('div');
    Object.assign(holder.style, { position: 'fixed', left: '0', top: '0', width: (ew + 2 * pad) + 'px', height: (eh + 2 * pad) + 'px', zIndex: '2147483647', background: 'transparent' });
    holder.appendChild(clone); document.body.appendChild(holder);
    root.style.visibility = 'hidden';
    holder.__bg = [document.documentElement.style.background, document.body.style.background];
    // nothing else of the page may paint into the picture: the other children of <body> and the page's pseudo layers
    holder.__hid = Array.from(document.body.children).filter((x) => x !== holder && x.style.visibility !== 'hidden').map((x) => { x.style.visibility = 'hidden'; return x; });
    holder.__css = document.createElement('style'); holder.__css.textContent = 'html::before,html::after,body::before,body::after{display:none!important}'; document.head.appendChild(holder.__css);
    document.documentElement.style.background = 'transparent'; document.body.style.background = 'transparent';
    iso = holder;
    return { x: 0, y: 0, w: Math.ceil(ew + 2 * pad), h: Math.ceil(eh + 2 * pad), pad };
  }
  // the same element as a stand-alone piece of HTML (resolved styles inline, untransformed, at pad, pad), to be painted
  // in a blank page: nothing of the scene's page can bleed into the picture
  function paintHtml(id) {
    const box = isolate(id);
    if (!box) return null;
    const node = iso.firstChild;
    if (node.tagName && node.tagName.toLowerCase() === 'canvas') { const im = document.createElement('img'); im.src = node.toDataURL('image/png'); im.style.cssText = node.style.cssText; node.replaceWith(im); }
    const html = iso.innerHTML;
    unisolate();
    return { html, w: box.w, h: box.h, pad: box.pad };
  }
  function unisolate() { if (iso) { for (const x of iso.__hid) x.style.visibility = ''; iso.__css.remove(); document.documentElement.style.background = iso.__bg[0]; document.body.style.background = iso.__bg[1]; iso.remove(); iso = null; root.style.visibility = ''; } }
  // a picture's pixels as a PNG data url (same-origin files only)
  function picture(src) { const im = Array.from(document.images).find((i) => (i.currentSrc || i.src) === src); if (!im || !im.naturalWidth) return null; const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); try { return c.toDataURL('image/png'); } catch (e) { return null; } }
  window.__ae = { seek, sample, hosts, isolate, unisolate, paintHtml, picture, size: [W, H], duration: +root.dataset.duration, fps: +root.dataset.fps || 30, bg: getComputedStyle(root).backgroundColor };
  return true;
})()`;
