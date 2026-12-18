// Scene kit runtime (server-side source: never served as is). build_scene bundles it with one template, the request's
// params and the brief into a single HTML (services/scenes.ts), minified, inside one closure.
//
// Contract the bundle satisfies (docs/CONTRACT.md "Scenes"): a root [data-composition-id] with data-width /
// data-height / data-duration / data-fps, a paused GSAP timeline in window.__timelines[id] (time 0 = first frame),
// children with data-start / data-duration only inside their window. Everything is a pure function of the timeline
// time: no onUpdate side effects, no timers, no randomness that is not seeded.
const SceneKit = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, html, parent) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  };

  // ---------- colours ----------
  // "#rrggbb", "#rgb" or "rgb(r, g, b)" -> [r, g, b]
  const hex = (h) => {
    const s = String(h || '');
    const f = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
    if (f) return [+f[1], +f[2], +f[3]].map((v) => Math.max(0, Math.min(255, Math.round(v))));
    const m3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s.trim());
    const m = m3 ? [0, m3[1] + m3[1] + m3[2] + m3[2] + m3[3] + m3[3]] : /^#?([0-9a-f]{6})/i.exec(s);
    const n = m ? parseInt(m[1], 16) : 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const rgba = (h, a) => `rgba(${hex(h).join(',')},${a})`;
  const toHex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, k) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * k)); };

  // ---------- text on colour (WCAG 2) ----------
  // Every text drawn on a coloured surface (a button, a bubble, a chip, a badge) takes its colour from here, never a
  // fixed white: a light accent (a yellow from the footage, the caption fallback #FFD60A, a brand's) would leave white
  // text at 1.3-1.8:1. `need`: 4.5 for text (WCAG AA), 3 for large text (24 px and up, or 19 px bold, at the size it
  // shows) and for glyphs.
  const lin = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => { const [r, g, b] = hex(c); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // the dark ink: the palette's darkest background once the scene boots (a near black in its hue)
  let DARK = '#0e0e12';
  // textOn(surface, need): white when it reads on every colour of the surface (one colour, or the stops of a
  // gradient), else the dark ink, else black; when none reaches `need`, the one that reads best
  function textOn(surface, need = 4.5) {
    const list = [].concat(surface).filter((c) => c != null && c !== '');
    if (!list.length) return '#ffffff';
    const worst = (c) => Math.min(...list.map((s) => contrast(c, s)));
    const cands = ['#ffffff', DARK, '#000000'];
    for (const c of cands) if (worst(c) >= need) return c;
    return cands.reduce((a, b) => (worst(b) > worst(a) ? b : a));
  }
  // readable(colour, grounds, need): a colour used as text or a glyph on known grounds (an accent on a white chip, on
  // a dark card), moved toward black or white - whichever changes it less - until it reaches `need` on all of them
  function readable(color, grounds, need = 4.5) {
    const list = [].concat(grounds);
    const ok = (c) => list.every((g) => contrast(c, g) >= need);
    if (ok(color)) return toHex(hex(color));
    let best = null;
    for (const to of ['#000000', '#ffffff']) {
      for (let k = 1; k <= 40; k++) {
        const c = mix(color, to, k / 40);
        if (ok(c)) { if (!best || k < best.k) best = { k, c }; break; }
      }
    }
    return best ? best.c : textOn(list, need);
  }
  // a filled surface of colour c that carries text: the text colour, and the far end of its gradient leaning away
  // from the text (deeper under white text, lighter under dark text) so the text reads on all of it
  function fill(c, need = 4.5) {
    const fg = textOn(c, need);
    const edge = mix(c, fg === '#ffffff' ? '#000000' : '#ffffff', 0.24);
    return { fg, edge, bg: `linear-gradient(150deg, ${c}, ${edge})` };
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- text that must fit its box ----------
  // fit(node, minScale): the font shrinks (6 % steps) until the text fits the node's box, not below minScale of its size;
  // what still does not fit is cut with an ellipsis (a single line). Build time only: the fonts are loaded by then.
  function fit(node, minScale = 0.7) {
    if (!node || !node.style || typeof getComputedStyle !== 'function') return 1;
    const base = parseFloat(getComputedStyle(node).fontSize) || 0;
    if (!base) return 1;
    // past its box: the scroll size (whole px), or the glyphs' own box against the content box (a part of a px that a
    // scale up to the frame turns into a visible cut)
    const over = () => {
      if (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1) return true;
      if (!node.firstChild || typeof document.createRange !== 'function') return false;
      const rg = document.createRange();
      rg.selectNodeContents(node);
      const a = rg.getBoundingClientRect(), b = node.getBoundingClientRect();
      if (!b.width || !a.width) return false;
      const cs = getComputedStyle(node), k = b.width / (node.offsetWidth || b.width);
      const l = b.left + ((parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0)) * k;
      const r = b.right - ((parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderRightWidth) || 0)) * k;
      return a.left < l - 0.5 * k || a.right > r + 0.5 * k;
    };
    let k = 1;
    for (let i = 0; i < 30 && k > minScale && over(); i++) {
      k = Math.max(minScale, k * 0.94);
      node.style.fontSize = `${base * k}px`;
    }
    // a near miss at the smallest size takes one more small step rather than an ellipsis for a letter's width
    if (over() && node.scrollWidth <= node.clientWidth * 1.04 + 1 && node.scrollHeight <= node.clientHeight + 1) {
      k *= 0.95;
      node.style.fontSize = `${base * k}px`;
    }
    if (over()) Object.assign(node.style, { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
    return k;
  }

  // scaleText(node, k): every font size inside node set to k times what it was at the first call (build time), so a
  // card or a column with long texts can be made to fit a height: measure, scale down, measure again
  function scaleText(node, k) {
    if (!node || !node.querySelectorAll || typeof getComputedStyle !== 'function') return;
    const all = [node, ...node.querySelectorAll('*')];
    for (const e of all) if (e.__fs == null) e.__fs = parseFloat(getComputedStyle(e).fontSize) || 0;
    for (const e of all) if (e.__fs && e.style) e.style.fontSize = `${e.__fs * k}px`;
  }

  // ---------- drawn icons (24x24 strokes) ----------
  const ICONS = {
    chat: '<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-4.5 3.5V17.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z"/>',
    wa: '<path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z"/><path d="M8.6 8.2c.3-.6.6-.6.9-.6h.6c.2 0 .4.1.5.4l.8 1.9c.1.3 0 .5-.1.7l-.5.6c-.1.2-.1.4 0 .6.6 1 1.4 1.8 2.4 2.4.2.1.4.1.6 0l.6-.5c.2-.2.4-.2.7-.1l1.9.8c.3.1.4.3.4.5v.6c0 .3 0 .6-.6.9-.6.3-1.9.6-3.9-.6s-3.5-3.2-4-4.6c-.4-1.4.1-2.4.5-3z" fill="currentColor" stroke="none"/>',
    ig: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/>',
    msg: '<path d="M12 3C7 3 3 6.7 3 11.3c0 2.6 1.3 4.9 3.3 6.4V21l3-1.7c.9.3 1.8.4 2.7.4 5 0 9-3.7 9-8.4S17 3 12 3z"/><path d="M7.5 13.5l3-3.2 2 2 3.5-2.8-3 3.2-2-2z" fill="currentColor" stroke-linejoin="round"/>',
    web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h3v3H8z" fill="currentColor" stroke="none"/>',
    crm: '<rect x="3" y="4" width="7" height="16" rx="2"/><rect x="14" y="4" width="7" height="9" rx="2"/><rect x="14" y="16" width="7" height="4" rx="1.5"/>',
    loop: '<path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6"/><path d="M17.5 3v3.8h-3.8M6.5 21v-3.8h3.8"/>',
    phone: '<path d="M6.6 3.5h2.6l1.5 4.2-2 1.4a11.5 11.5 0 0 0 6.2 6.2l1.4-2 4.2 1.5v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/>',
    team: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.4.2 4 1.7 4.5 4.4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    chart: '<path d="M4 20V10M10 20V5M16 20v-7M21 20H3"/>',
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c.8-3.8 3.7-6 7.5-6s6.7 2.2 7.5 6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
    cart: '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    bolt: '<path d="M13 2L5 13.5h6L10 22l8-11.5h-6z"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8z"/>',
    pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  };
  const icon = (name, color = 'currentColor', w = 1.8) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" style="color:${color}">${ICONS[name] || ICONS.spark}</svg>`;

  // ---------- background: gradient + slow drifting lights + grain + vignette ----------
  function background(root, tl, dur, W, H) {
    el('div', 'bg', null, root);
    const a = el('div', 'glow a', null, root);
    const b = el('div', 'glow b', null, root);
    const c = el('div', 'glow c', null, root);
    root.insertAdjacentHTML('beforeend', `<svg class="grain" width="${W}" height="${H}"><filter id="kg"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/></filter><rect width="100%" height="100%" filter="url(#kg)"/></svg>`);
    el('div', 'vignette', null, root);
    const u = Math.max(W, H) / 1920;
    tl.fromTo(a, { x: 0, y: 0 }, { x: 120 * u, y: 80 * u, duration: dur, ease: 'none' }, 0);
    tl.fromTo(b, { x: 0, y: 0 }, { x: -110 * u, y: -60 * u, duration: dur, ease: 'none' }, 0);
    tl.fromTo(c, { x: 0 }, { x: 80 * u, duration: dur, ease: 'none' }, 0);
  }

  // ---------- SVG paths that draw themselves ----------
  function drawLine(tl, path, t, d = 0.6) {
    const L = path.getTotalLength();
    tl.set(path, { strokeDasharray: L, strokeDashoffset: L }, 0).to(path, { strokeDashoffset: 0, duration: d, ease: 'power2.inOut' }, t);
    return L;
  }

  // ---------- captions in the project's caption style (the engine's `captions` effect) ----------
  // chunks: [{s, e, words: [{w, s, e}]}] in scene seconds; style: {size (x width), y (0-1, centre of the line), accent,
  // font, weight}. One chunk at a time, white words with a dark outline and a soft shadow, the word being said in the
  // accent colour, each chunk pops in (0.88 -> 1, back ease, 0.14 s) and stays until the next one starts.
  function captions(root, tl, chunks, style, W, H) {
    const S0 = (style.size || 0.074) * W;
    const box = el('div', 'kcap', null, root);
    Object.assign(box.style, { top: `${(style.y ?? 0.76) * H}px` });
    for (const ch of chunks) {
      const line = el('div', 'kcap-line', null, box);
      // the words sit in an inline block: its width is the text's (the line itself spans the frame)
      const inner = el('span', 'kcap-in', null, line);
      const spans = ch.words.map((w, i) => {
        const s = el('span', null, null, inner);
        s.textContent = w.w;
        if (i < ch.words.length - 1) inner.appendChild(document.createTextNode(' '));
        return s;
      });
      let S = S0;
      const fit = () => {
        line.style.fontSize = `${S}px`;
        line.style.webkitTextStroke = `${Math.max(2, S * 0.045) * 2}px rgb(20,20,22)`;
        line.style.textShadow = `0 ${S * 0.06}px ${S * 0.18}px rgba(0,0,0,.67)`;
      };
      fit();
      while (inner.offsetWidth > W * 0.86 && S > 20) { S *= 0.92; fit(); }
      gsap.set(line, { yPercent: -50 });
      tl.set(line, { autoAlpha: 0 }, 0)
        .fromTo(line, { autoAlpha: 0.34, scale: 0.88 }, { autoAlpha: 1, scale: 1, duration: 0.14, ease: 'back.out(1.7)', immediateRender: false }, Math.max(0, ch.s))
        .set(line, { autoAlpha: 0 }, ch.e);
      spans.forEach((sp, i) => {
        tl.set(sp, { color: '#fff' }, 0);
        tl.set(sp, { color: style.accent || '#FFD60A' }, Math.max(ch.s, ch.words[i].s - 0.02));
        if (i + 1 < spans.length) tl.set(sp, { color: '#fff' }, Math.max(ch.s, ch.words[i + 1].s - 0.02));
      });
    }
  }

  // ---------- emojis and stickers of our own library (docs/EMOJI.md) ----------
  // build_scene bundles only the items this scene names: emoji('<name>', {style}) literals in scene.js and params
  // marked "emoji": true in template.json, as inline SVG with their colours resolved ({tint: 'accent'} = the palette's).
  let EMOJI = {};
  // emoji(name, {style, size, x, y, parent, cls, tint}): a box with the item's SVG (design px; x / y = its centre)
  function emoji(name, o = {}) {
    const st = o.style === 'flat' ? 'flat' : 'volume';
    const svg = EMOJI[`${name}.${st}`] || EMOJI[`${name}.volume`] || EMOJI[`${name}.flat`] || '';
    const size = o.size || 160;
    const node = el('div', `kit-emoji${o.cls ? ` ${o.cls}` : ''}`, svg, o.parent);
    Object.assign(node.style, { width: `${size}px`, height: `${size}px` });
    if (o.x != null && o.y != null) Object.assign(node.style, { position: 'absolute', left: `${o.x - size / 2}px`, top: `${o.y - size / 2}px` });
    return node;
  }
  // emojiIn(tl, node, t, anim, size): the entrance of the `emoji` effect on the scene's timeline (same curves:
  // pop / bounce / wiggle / float / spin-in), hidden before t
  function emojiIn(tl, node, t, anim = 'pop', size = 160) {
    tl.set(node, { autoAlpha: 0, transformOrigin: '50% 50%' }, 0);
    tl.set(node, { autoAlpha: 1 }, t);
    if (anim === 'pop') {
      tl.fromTo(node, { scale: 0.2 }, { scale: 1, duration: 0.32, ease: 'back.out(1.7)', immediateRender: false }, t);
      tl.fromTo(node, { rotation: 20 }, { rotation: 0, duration: 0.32, ease: 'power3.out', immediateRender: false }, t);
    } else if (anim === 'bounce') {
      tl.fromTo(node, { y: -230 }, { y: 0, duration: 0.6, ease: 'bounce.out', immediateRender: false }, t);
    } else if (anim === 'wiggle') {
      tl.fromTo(node, { scale: 0.3 }, { scale: 1, duration: 0.25, ease: 'back.out(1.7)', immediateRender: false }, t);
      tl.fromTo(node, { rotation: 0 }, { keyframes: [8, -7, 5, -3, 1.5, 0].map((r) => ({ rotation: r, duration: 0.105 })), immediateRender: false }, t);
    } else if (anim === 'float') {
      tl.fromTo(node, { y: size * 0.25, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.5, ease: 'power3.out', immediateRender: false }, t);
    } else if (anim === 'spin-in') {
      tl.fromTo(node, { scale: 0.1, rotation: -360 }, { scale: 1, rotation: 0, duration: 0.5, ease: 'back.out(1.7)', immediateRender: false }, t);
    }
    return node;
  }

  // ---------- templates ----------
  const TEMPLATES = {};
  function template(spec, build) {
    TEMPLATES[spec.id] = { spec, build };
  }

  // ---------- parts: real devices and apps (scenes/kit/parts/<name>.js), bundled only into templates that declare
  // them in template.json "parts". A part registers a factory; each build gets parts.<name> made with the same
  // helpers as the template (tl, el, S, T, A...), so a part animates on the scene's own timeline and sound list.
  const PARTS = {};
  function part(name, factory) {
    PARTS[name] = factory;
  }

  // the stage: templates are drawn on a design canvas (e.g. 1080x1920) scaled to fit the output, centred; the
  // background and the captions use the whole output frame
  function boot(cfg) {
    window.__timelines = window.__timelines || {};
    EMOJI = cfg.emoji || {};
    const T0 = TEMPLATES[cfg.template];
    const [DW, DH] = T0.spec.design || [1080, 1920];
    const W = cfg.width, H = cfg.height, dur = cfg.duration;
    const fonts = (cfg.fontFaces || []).map((f) => document.fonts.load(f));
    Promise.all(fonts).then(() => document.fonts.ready).then(() => {
      const root = $('[data-composition-id]');
      const tl = gsap.timeline({ paused: true });
      background(root, tl, dur, W, H);
      const k = Math.min(W / DW, H / DH);
      const stage = el('div', 'stage', null, root);
      Object.assign(stage.style, { width: `${DW}px`, height: `${DH}px`, left: `${(W - DW * k) / 2}px`, top: `${(H - DH * k) / 2}px`, transform: `scale(${k})`, transformOrigin: '0 0' });
      const base = T0.spec.base || dur;
      const T = (s) => (s * dur) / base;
      // A(i, s): a moment of beat i written in the template's own seconds (s), moved with that beat (params.beats)
      const B0 = T0.spec.beats || [];
      const beats = cfg.params.beats || B0.map(T);
      const A = (i, s) => Math.max(0, Math.min(dur, beats[i] + (s - B0[i])));
      // S(event, t, opts): a sound event at local time t (the times of the tweens). It only records the moment for the
      // mix (the server computes the same list without a browser); nothing plays here and the timeline never changes.
      window.__sceneSounds = window.__sceneSounds || {};
      const sounds = (window.__sceneSounds[cfg.id] = []);
      const S = (event, t, opts) => void sounds.push(Object.assign({}, opts || {}, { t: Math.max(0, Math.min(dur, Number(t) || 0)), event: String(event) }));
      // the colours of text on the palette's filled surfaces (textOn): in C for the code, as CSS variables for the styles
      const C = cfg.colors;
      if (C.bg0 && lum(C.bg0) < 0.012) DARK = toHex(hex(C.bg0));
      const fa = fill(C.accent), f2 = fill(C.accent2);
      Object.assign(C, { onAccent: fa.fg, accentEdge: fa.edge, onAccent2: f2.fg, accent2Edge: f2.edge, onOk: textOn(C.ok || '#5fd39a'), dark: DARK });
      for (const [k, v] of [['--on-accent', fa.fg], ['--accent-edge', fa.edge], ['--on-accent-2', f2.fg], ['--accent-2-edge', f2.edge], ['--on-ok', C.onOk], ['--ink-dark', DARK]]) root.style.setProperty(k, v);
      const ctx = { root: stage, tl, el, icon, drawLine, rgba, esc, P: cfg.params, C, T, A, S, dur, W: DW, H: DH, gsap, $, textOn, readable, fill, mix, contrast, fit, scaleText, emoji, emojiIn };
      ctx.parts = {};
      for (const [name, factory] of Object.entries(PARTS)) ctx.parts[name] = factory(ctx);
      T0.build(ctx);
      // a part may have work left for the end of the build (a caret still blinking on the last line...)
      for (const p of Object.values(ctx.parts)) if (p && typeof p.finish === 'function') p.finish();
      if (cfg.captions && cfg.captions.mode === 'baked' && cfg.captions.chunks.length) captions(root, tl, cfg.captions.chunks, cfg.captions.style, W, H);
      tl.set({}, {}, dur);
      window.__timelines[cfg.id] = tl;
      if (location.search.includes('play')) tl.play();
    });
  }

  return { template, part, boot, icon, el, rgba, textOn, readable, fill };
})();
