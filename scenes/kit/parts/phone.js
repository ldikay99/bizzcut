// Scene kit part: phone. A real-looking iPhone-style device drawn by us (titanium band with its reflection, side
// buttons, bezel, Dynamic Island, status bar) and the apps people use on it (lock screen, home screen, chat, a generic
// app screen), with the motion that sells real use: taps with a touch and its ripple, typing on the keyboard with keys
// lighting, messages arriving with a spring, typing dots, scrolling that keeps the newest message in view, notifications,
// unlock, app launch. No brand artwork: our own wallpapers, icons and glyphs; names come from the template's params.
//
// Everything is a pure function of the timeline time (sets and tweens only). Layout is measured once, at build time,
// in device points (screen 393 x 852): the part scales the device to the width asked for.
//
//   const P = ctx.parts.phone.create({ x, y, width = 580, finish: 'natural'|'black'|'white'|'blue', time: '9:41',
//                                       carrier: 'Carrier', battery: 0.8, tint: '#0a84ff', wallpaper: 'palette'|... })
//   P.wrap / P.cam / P.screenEl               wrapper to move the phone (template's own tweens) / the camera layer
//                                              (focus zooms) / the screen element
//   const L = P.lock({ date, time, widget: {icon, value, label}, wallpaper })     lock screen view
//     L.push(n, t) -> card                    a notification into the lock stack (n: {icon, colors, title, subtitle, body, time})
//     L.count(values, times)                  the widget's value steps (one per time, with a tick)
//     L.expand(card, t, actions) -> {rows, close(t)}   long-press view: the card enlarged, action rows below
//     L.confirm(card, text, t)                the card shows a green confirmation line (after the last push)
//   const H = P.home({ apps: [{g, name, colors?, badge?}], dock: [...], search: 'Search' })   home screen view
//     H.icon(name) -> the icon element (to tap or to open an app from)
//   const C = P.chat({ name, status, avatar: glyph | initials, avatarColors, online, right: 'video'|'dots'|null,
//                       dark, placeholder, keys: ['space', 'return'] })    chat app view
//     C.sep(text, t)  C.user(text, t) -> el  C.reply(text, t, {cards}) -> {el, cards}  C.typing(t0, t1)
//     C.chips(list, t, tOff) -> [el]  C.receipt(text, t, tOff)  C.keyboard(t0, t1)
//     C.type(text, t, {dur | speed}) -> end   types into the composer (caret, keys, suggestions, one typing sound)
//     C.send(t, text) -> el                    taps send: the composer empties and the bubble goes out
//     C.ask(text, t, {dur, keep}) -> {el, sent, end}   tap field, keyboard up, type, send, keyboard down
//     cards: {type: 'confirm', title, detail} | {type: 'list', title?, rows: [{icon?, colors?, title, sub?, value?}]}
//            | {type: 'progress', rows: [{label, note?, value: 0..1, color?}]} | {type: 'buttons', items: [text], primary: 0}
//   const A = P.screen({ title, subtitle, back, groups: [{rows: [{icon, colors?, title, sub?, value?, on?}]}],
//                         button: {text, icon}, dark, plain })    generic app screen; A.rows, A.button
//   P.show(view, t, 'cut'|'fade')  P.unlock(t, view)  P.open(view, t, fromEl)  P.notify(n, t, {hold})
//   P.tap(target | {x, y}, t, {hold, sound, gain, press})   P.swipe(x0, y0, x1, y1, t, d)
//   P.type(el, text, t, speed)               plain typing into any element (caret, no keyboard)
//   P.scrollTo(view, dy, t, {dur})           scrolls a screen view's content (with the finger's swipe)
//   P.island(t, {glyph, color, text, hold, sound})   Dynamic Island live activity
//   P.sheen(t, d)  P.focus(target | null, t, {zoom, dur, y})   reflection sweep / camera zoom toward a target
//   P.commit()                               LAST: measures the layout per moment and writes the timeline
//
// Sounds (S): tap 'tap', a typing run 'typing' (dur), sent 'message_out', reply 'message_in', card 'card_land',
// notification 'notify', unlock 'swish', island / confirm as asked; every helper takes {sound: false} to stay silent.
SceneKit.part('phone', (ctx) => {
  const { tl, el, esc, S, rgba, C } = ctx;
  // colours that must read (the runtime's WCAG helpers): text / glyphs on a coloured surface, a tint used as text
  const on = (surface, need) => (ctx.textOn ? ctx.textOn(surface, need) : '#fff');
  const legible = (c, grounds, need) => (ctx.readable ? ctx.readable(c, grounds, need) : c);
  // a long text shrinks a little to stay whole (the runtime's fit; build time)
  const fit = (node, k) => (ctx.fit && node ? ctx.fit(node, k) : 1);
  // the green of a confirmation line, dark enough to read on a light frosted card over any wallpaper
  const OK_INK = legible('#1e9e48', ['#f6f6fa', '#c0c0c3'], 4.5);
  const SW = 393, SH = 852, F = 15, DW = SW + 2 * F, DH = SH + 2 * F;
  const num = (v, d) => (v !== undefined && v !== null && Number.isFinite(+v) ? +v : d);
  const rnd = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

  // ---------- glyphs (24 x 24 strokes, ours) ----------
  const G = {
    chevL: '<path d="M15.5 4.5L8 12l7.5 7.5"/>',
    chevR: '<path d="M9 5l7 7-7 7"/>',
    plus: '<path d="M12 5.5v13M5.5 12h13"/>',
    up: '<path d="M12 19V5.5M6 11.5l6-6 6 6"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.3 14.3c1 1.4 2.2 2.1 3.7 2.1s2.7-.7 3.7-2.1"/><circle cx="9" cy="9.8" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="9.8" r="1.1" fill="currentColor" stroke="none"/>',
    camera: '<path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.3" r="3.6"/>',
    torch: '<path d="M8 2.5h8v4l-2 3.5v11.5h-4V10L8 6.5z"/><path d="M8 6.5h8M12 13v2.5"/>',
    photo: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M3.5 17l5-5 4 4 2.5-2.5 5.5 5"/>',
    music: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 9.5h18M7 15h4"/>',
    bag: '<path d="M5 8h14l-1 12.5H6z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
    video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3z"/>',
    dots: '<circle cx="5.5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/>',
    book: '<path d="M4 5.5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20.5a2 2 0 0 1 2-2h13v3H6"/>',
    note: '<rect x="4.5" y="3.5" width="15" height="17" rx="2.5"/><path d="M8 8.5h8M8 12.5h8M8 16.5h5"/>',
    trend: '<path d="M3.5 17l6-6 4 4 7-7.5"/><path d="M15 7.5h5.5V13"/>',
    dollar: '<path d="M12 3v18M16.5 7.5c-.6-1.6-2.3-2.5-4.5-2.5-2.6 0-4.5 1.3-4.5 3.3 0 4.7 9.5 2.3 9.5 7.2 0 2-2 3.5-5 3.5-2.4 0-4.3-1-5-2.8"/>',
    box: '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    shift: '<path d="M12 4.5l7.5 7.5h-4v7h-7v-7h-4z"/>',
    del: '<path d="M8.5 5.5H20a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H8.5L2.5 12z"/><path d="M11.5 9.5l5 5M16.5 9.5l-5 5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    checkc: '<circle cx="12" cy="12" r="9"/><path d="M7.8 12.3l2.9 2.9 5.5-5.7"/>',
  };
  const glyph = (name, color = 'currentColor', w = 1.9) => (G[name]
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" style="color:${color}">${G[name]}</svg>`
    : ctx.icon(name, color, w));
  const WIFI = '<svg class="iph-wifi" viewBox="0 0 16 12"><path fill="currentColor" d="M8 11.6l2.3-2.7a3.5 3.5 0 0 0-4.6 0zM3.3 6.4l1.3 1.5a5.4 5.4 0 0 1 6.8 0l1.3-1.5a7.4 7.4 0 0 0-9.4 0zM.8 3.5l1.3 1.5a9.2 9.2 0 0 1 11.8 0l1.3-1.5a11.2 11.2 0 0 0-14.4 0z"/></svg>';

  // ---------- app icons: our gradients and glyphs ----------
  const ICON_BG = {
    mail: ['#5aa4ff', '#1f6fe5'], cal: ['#ff7a6b', '#e8344a'], photo: ['#ffc061', '#ff7b3a'], camera: ['#a2a2aa', '#5c5c62'],
    sun: ['#5ec8ff', '#2b7fe0'], clock: ['#3a3a3e', '#0c0c0e'], pin: ['#6fe08f', '#24a35a'], note: ['#ffd36a', '#f2a516'],
    card: ['#34343a', '#111114'], music: ['#ff7a93', '#e8264f'], heart: ['#ff8fb1', '#ff3d6e'], bag: ['#8c9bff', '#5257e5'],
    book: ['#ffad5c', '#f07316'], trend: ['#34343a', '#0b0b0c'], doc: ['#7ccaff', '#3a8ff0'], gear: ['#b4b4ba', '#6d6d73'],
    phone: ['#5fe0b0', '#15a77a'], chat: ['#7fd0ff', '#2f86f0'], web: ['#74b4ff', '#3657e8'], cart: ['#ffb86b', '#f0661a'],
    box: ['#d2a77c', '#93683f'], dollar: ['#5ee39a', '#16a35a'], user: ['#a9b4c8', '#677388'], team: ['#8fd0ff', '#4b7bec'],
    bell: ['#ff7b70', '#e5372c'], crm: ['#7d8bff', '#4b4fd9'], chart: ['#6ee7b7', '#10b981'], target: ['#ff8a7a', '#e5484d'],
    video: ['#68e08a', '#1f9d55'], star: ['#ffd36a', '#f59e0b'], doc2: ['#9aa7b8', '#5b6576'],
  };
  const appIcon = (g, size, colors) => {
    const [a, b] = colors && colors.length ? [colors[0], colors[1] || colors[0]] : ICON_BG[g] || [C.accent, C.accentDeep];
    return `<div class="iph-ai" style="width:${size}px;height:${size}px;background:linear-gradient(160deg,${a},${b})">${glyph(g, on([a, b], 3), 1.9)}</div>`;
  };

  // ---------- wallpapers: gradients only (the palette's or fixed ones) ----------
  const wallpaper = (kind) => {
    // the palette's colours, deepened where white text sits on them (status bar, date, clock: a light accent such as a
    // yellow would leave them unreadable); the lower corner carries glyph buttons only
    const a = legible(C.accent, '#ffffff', 4.5), b = legible(C.accent2, '#ffffff', 3), d = legible(C.accentDeep, '#ffffff', 4.5), k = C.bg1 || '#101018';
    const W = {
      palette: `radial-gradient(85% 55% at 18% 16%, ${rgba(a, 0.95)} 0%, ${rgba(a, 0)} 70%), radial-gradient(80% 55% at 88% 94%, ${rgba(b, 0.9)} 0%, ${rgba(b, 0)} 66%), radial-gradient(70% 50% at 86% 36%, ${rgba(d, 0.85)} 0%, ${rgba(d, 0)} 70%), linear-gradient(165deg, ${k} 0%, ${d} 55%, ${b} 100%)`,
      aurora: 'radial-gradient(90% 60% at 18% 12%, #4f5ff0 0%, rgba(79,95,240,0) 62%), radial-gradient(90% 60% at 92% 96%, #ff9466 0%, rgba(255,148,102,0) 60%), radial-gradient(70% 50% at 80% 40%, #c05bd6 0%, rgba(192,91,214,0) 65%), linear-gradient(165deg, #141a46 0%, #4a2f86 50%, #b8577e 100%)',
      dusk: 'radial-gradient(90% 55% at 80% 10%, #ffb37a 0%, rgba(255,179,122,0) 60%), radial-gradient(80% 60% at 10% 70%, #7a3cff 0%, rgba(122,60,255,0) 65%), linear-gradient(175deg, #2a1846 0%, #6a2c70 45%, #f08a5d 100%)',
      ocean: 'radial-gradient(90% 60% at 20% 15%, #3fd0ff 0%, rgba(63,208,255,0) 60%), radial-gradient(90% 60% at 90% 90%, #2f6bff 0%, rgba(47,107,255,0) 65%), linear-gradient(170deg, #062a4a 0%, #0b4f8a 55%, #12a3b8 100%)',
      graphite: 'radial-gradient(80% 50% at 25% 15%, #5a5f6b 0%, rgba(90,95,107,0) 65%), radial-gradient(80% 60% at 85% 90%, #3a3f4a 0%, rgba(58,63,74,0) 65%), linear-gradient(170deg, #1b1d22 0%, #2b2e36 55%, #15161a 100%)',
    };
    return W[kind] || W.palette;
  };

  const FIN = {
    natural: { band: 'linear-gradient(90deg,#77736c 0%,#e7e3dc 2.2%,#a29d95 5%,#857f77 14%,#9a958d 50%,#827d75 86%,#a8a39b 95%,#ece8e1 97.8%,#77736c 100%)', btn: 'linear-gradient(90deg,#6f6b64,#c9c4bc 60%,#8e8a83)' },
    black: { band: 'linear-gradient(90deg,#1e1e20 0%,#8d8d92 2.2%,#3c3c40 5%,#2a2a2d 14%,#353539 50%,#2a2a2d 86%,#3e3e42 95%,#9a9aa0 97.8%,#1e1e20 100%)', btn: 'linear-gradient(90deg,#222225,#6c6c72 60%,#333337)' },
    white: { band: 'linear-gradient(90deg,#b9b8b4 0%,#ffffff 2.2%,#dddcd8 5%,#cfcec9 14%,#e2e1dd 50%,#cfcec9 86%,#e0dfdb 95%,#ffffff 97.8%,#b9b8b4 100%)', btn: 'linear-gradient(90deg,#b2b1ad,#f4f3ef 60%,#c9c8c4)' },
    blue: { band: 'linear-gradient(90deg,#2c3442 0%,#a3adbd 2.2%,#4b5566 5%,#3a4352 14%,#465061 50%,#3a4352 86%,#4e586a 95%,#aeb8c8 97.8%,#2c3442 100%)', btn: 'linear-gradient(90deg,#2f3746,#8792a4 60%,#424b5b)' },
  };

  // offset of an element inside an ancestor (layout only: transforms ignored), its centre
  const centreIn = (node, anc) => {
    let x = 0, y = 0, e = node;
    const w = num(node.offsetWidth, 0), h = num(node.offsetHeight, 0);
    for (let n = 0; e && e !== anc && n < 40; n++) { x += num(e.offsetLeft, 0); y += num(e.offsetTop, 0); e = e.offsetParent; }
    return { x: x + w / 2, y: y + h / 2 };
  };

  function create(o = {}) {
    const width = num(o.width, 580), k = width / DW;
    const fin = FIN[o.finish] || FIN.natural;
    const wrap = el('div', 'iph', null, o.parent || ctx.root);
    Object.assign(wrap.style, { left: `${num(o.x, (ctx.W - width) / 2)}px`, top: `${num(o.y, 100)}px`, width: `${width}px`, height: `${DH * k}px` });
    const tint = o.tint || '#0a84ff';
    wrap.style.setProperty('--iph-tint', tint);
    // text and glyphs on the tint (sent bubbles, buttons, send), and the tint as text on white / black apps (chips,
    // links): each picked to read (WCAG 4.5:1)
    wrap.style.setProperty('--iph-on-tint', on(tint));
    wrap.style.setProperty('--iph-tint-ink', legible(tint, ['#ffffff', '#efeff1', '#e9e9eb'], 4.5));
    wrap.style.setProperty('--iph-tint-ink-dk', legible(tint, ['#000000', '#1c1c1e', '#262629'], 4.5));
    const cam = el('div', 'iph-cam', null, wrap);
    Object.assign(cam.style, { position: 'absolute', left: '0px', top: '0px', width: `${width}px`, height: `${DH * k}px`, transformOrigin: '0 0' });
    el('div', 'iph-shadow', null, cam);
    const dev = el('div', 'iph-dev', null, cam);
    Object.assign(dev.style, { width: `${DW}px`, height: `${DH}px`, transform: `scale(${k})` });
    for (const [side, y, h] of [['l', 128, 30], ['l', 186, 58], ['l', 256, 58], ['r', 212, 92]]) {
      const b = el('i', `iph-btn ${side}`, null, dev);
      Object.assign(b.style, { top: `${y}px`, height: `${h}px`, background: fin.btn });
    }
    const frame = el('div', 'iph-frame', null, dev);
    frame.style.background = fin.band;
    const sheenEl = el('div', 'iph-sheen', null, frame);
    for (const [x, y, w, h] of [[0, 92, 5, 2.4], [DW - 5, 92, 5, 2.4], [0, DH - 96, 5, 2.4], [DW - 5, DH - 96, 5, 2.4], [96, DH - 5, 2.4, 5], [DW - 98, 0, 2.4, 5]]) {
      const a = el('i', 'iph-ant', null, frame);
      Object.assign(a.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    }
    el('div', 'iph-bezel', null, dev);
    const scr = el('div', 'iph-scr', null, dev);
    const time = esc(o.time ?? '9:41');
    const bat = Math.max(0.08, Math.min(1, num(o.battery, 0.8)));
    const sb = el('div', 'iph-sb', `<div class="lt"><span class="c">${esc(o.carrier ?? 'Carrier')}</span><span class="h">${time}</span></div>` +
      `<div class="rt"><span class="iph-sig"><i style="height:4.5px"></i><i style="height:6.8px"></i><i style="height:9.1px"></i><i style="height:11.5px"></i></span>${WIFI}` +
      `<span class="iph-bat"><i style="width:${Math.round(bat * 100)}%"></i><b></b></span></div>`, scr);
    const island = el('div', 'iph-island', '<div class="act"><div class="g"></div><span></span></div><div class="cam"></div>', scr);
    const hi = el('div', 'iph-hi', null, scr);
    const banners = el('div', 'iph-ban', null, scr);
    const touches = el('div', null, null, scr);
    Object.assign(touches.style, { position: 'absolute', left: '0px', top: '0px', width: '0px', height: '0px', zIndex: '55' });
    el('div', 'iph-glare', null, scr);

    const views = [];
    const shown = []; // [{t, v}] in time order
    const later = []; // work that needs the final layout (taps, focus), done in commit()
    const viewAt = (t) => { let v = null; for (const s of shown) if (s.t <= t + 1e-6) v = s.v; return v; };
    const viewOf = (node) => views.find((v) => v.el.contains && v.el !== node && v.el.contains(node)) || null;

    // the status bar follows the view: light or dark text, the carrier on the lock screen, the time elsewhere
    const statusFor = (v, t) => {
      const light = v.sb !== 'dark';
      tl.set(sb, { color: light ? '#fff' : '#000' }, t);
      tl.set(hi, { backgroundColor: light ? '#fff' : '#000' }, t);
      tl.set(sb.querySelector('.c'), { autoAlpha: v.kind === 'lock' ? 1 : 0 }, t);
      tl.set(sb.querySelector('.h'), { autoAlpha: v.kind === 'lock' ? 0 : 1 }, t);
    };
    const addView = (kind, cls, sbTone) => {
      const v = { kind, el: el('div', `iph-view ${cls}`, null, scr), sb: sbTone };
      scr.insertBefore(v.el, sb);
      tl.set(v.el, { autoAlpha: views.length ? 0 : 1 }, 0);
      if (!views.length) { shown.push({ t: 0, v }); statusFor(v, 0); }
      views.push(v);
      return v;
    };

    // ---------- touches ----------
    const touch = () => {
      const d = el('div', 'iph-touch', null, touches), r = el('div', 'iph-ring', null, touches);
      tl.set([d, r], { autoAlpha: 0 }, 0);
      return [d, r];
    };
    const point = (target, t) => {
      if (!target) return { x: SW / 2, y: SH / 2 };
      if (typeof target.x === 'number' && typeof target.y === 'number' && !target.nodeType) return { x: target.x, y: target.y };
      const v = viewOf(target);
      if (v && v.point) return v.point(target, t);
      const p = centreIn(target, scr);
      const d = v && v.adjust ? v.adjust(target, t) : null;
      return d ? { x: p.x + d.x, y: p.y + d.y } : p;
    };
    const press = (target, t, hold) => {
      tl.fromTo(target, { scale: 1 }, { scale: 0.955, duration: 0.08, ease: 'power2.out', immediateRender: false }, t);
      tl.fromTo(target, { scale: 0.955 }, { scale: 1, duration: 0.22, ease: 'back.out(2)', immediateRender: false }, t + hold + 0.08);
    };
    // tap: the touch comes down 0.16 s before t, presses at t, lifts after hold; the ring ripples on the lift
    function tap(target, t, opt = {}) {
      const hold = num(opt.hold, 0);
      if (opt.sound !== false) S(opt.sound || 'tap', t, opt.gain !== undefined ? { gain_db: opt.gain } : undefined);
      later.push(() => {
        const p = point(target, t);
        const [d, r] = touch();
        tl.set([d, r], { x: p.x, y: p.y }, Math.max(0, t - 0.2));
        tl.fromTo(d, { autoAlpha: 0, scale: 1.35 }, { autoAlpha: 1, scale: 0.86, duration: 0.16, ease: 'power2.out', immediateRender: false }, Math.max(0, t - 0.16));
        tl.fromTo(d, { autoAlpha: 1, scale: 0.86 }, { autoAlpha: 0, scale: 1.05, duration: 0.3, ease: 'power2.out', immediateRender: false }, t + hold + 0.06);
        tl.fromTo(r, { autoAlpha: 0.85, scale: 0.9 }, { autoAlpha: 0, scale: 2.2, duration: 0.5, ease: 'power2.out', immediateRender: false }, t + hold + 0.02);
        if (opt.press !== false && target && target.nodeType) press(target, t, hold);
      });
      return t + hold + 0.3;
    }
    // swipe: a touch that slides (scrolls, unlock)
    function swipe(x0, y0, x1, y1, t, d = 0.35) {
      const [dd] = touch();
      tl.set(dd, { x: x0, y: y0, scale: 0.9 }, Math.max(0, t - 0.12));
      tl.fromTo(dd, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.1, immediateRender: false }, Math.max(0, t - 0.1));
      tl.fromTo(dd, { x: x0, y: y0 }, { x: x1, y: y1, duration: d, ease: 'power2.in', immediateRender: false }, t);
      tl.fromTo(dd, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.14, immediateRender: false }, t + d - 0.04);
    }

    // ---------- notifications ----------
    const nHTML = (n) => `${appIcon(n.icon || 'bell', 38, n.colors)}<div class="tx"><div class="hd"><b>${esc(n.title)}</b><small>${esc(n.time ?? 'now')}</small></div>` +
      `${n.subtitle ? `<div class="st">${esc(n.subtitle)}</div>` : ''}<div class="bd">${esc(n.body)}</div><div class="ok" style="color:${OK_INK}">${glyph('checkc', OK_INK, 2.2)}<span></span></div></div>`;
    // a notification's title and subtitle shrink a little before iOS's ellipsis; its text before the line limit
    const fitN = (c) => { fit(c.querySelector('.hd b'), 0.82); fit(c.querySelector('.st'), 0.82); fit(c.querySelector('.bd'), 0.85); };
    function banner(n, t, opt = {}) {
      const b = el('div', 'iph-n ban', nHTML(n), banners);
      fitN(b);
      b.style.top = '52px';
      const hold = num(opt.hold, 2.2);
      tl.set(b, { autoAlpha: 0 }, 0);
      tl.fromTo(b, { autoAlpha: 1, y: -170 }, { y: 0, duration: 0.6, ease: 'expo.out', immediateRender: false }, t);
      tl.fromTo(b, { y: 0 }, { y: -170, duration: 0.36, ease: 'power2.in', immediateRender: false }, t + hold);
      tl.set(b, { autoAlpha: 0 }, t + hold + 0.37);
      if (opt.sound !== false) S('notify', t);
      return b;
    }
    function notify(n, t, opt = {}) {
      const v = viewAt(t);
      if (v && v.kind === 'lock' && v.push) return v.push(n, t, opt);
      return banner(n, t, opt);
    }

    // ---------- views ----------
    function lock(o2 = {}) {
      const v = addView('lock', 'iph-lock', 'light');
      el('div', 'iph-wall', null, v.el).style.background = wallpaper(o2.wallpaper || o.wallpaper);
      const lk = el('div', 'lk', '<svg viewBox="0 0 22 26"><g class="sh"><path d="M6 12.5V8.2a5 5 0 0 1 10 0v4.3" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></g><rect x="2.5" y="11.5" width="17" height="13" rx="3.4" fill="#fff"/></svg>', v.el);
      el('div', 'dt', esc(o2.date ?? 'Thursday, November 14'), v.el);
      el('div', 'tm', esc(o2.time ?? o.time ?? '9:41'), v.el);
      let wg = null, wv = null;
      if (o2.widget) {
        wg = el('div', 'wg', `<div class="gi">${glyph(o2.widget.icon || 'bell', '#fff', 2)}</div><div><div class="gv">${esc(o2.widget.value ?? '0')}</div><div class="gl">${esc(o2.widget.label ?? '')}</div></div>`, v.el);
        wv = wg.querySelector('.gv');
      }
      const listTop = num(o2.listTop, wg ? 322 : 252), listMax = SH - 132 - listTop, GAP = 8;
      const nl = el('div', 'nl', null, v.el);
      const tb = el('div', 'qb', glyph('torch', '#fff', 1.8), v.el); tb.style.left = '46px';
      const cb = el('div', 'qb', glyph('camera', '#fff', 1.8), v.el); cb.style.right = '46px';
      const dim = el('div', 'dim', null, v.el);
      const cards = []; // {el, h, t, ys: [{t, y, s, a}]}
      v.listTop = listTop;
      v.shackle = lk.querySelector('.sh');
      v.push = (n, t, opt = {}) => {
        const c = el('div', 'iph-n', nHTML(n), nl);
        c.style.top = `${listTop}px`;
        fitN(c);
        c.style.zIndex = String(10 + cards.length);
        const card = { el: c, t, n, ys: [] };
        cards.push(card);
        tl.set(c, { autoAlpha: 0 }, 0);
        if (opt.sound !== false) S('notify', t, opt.gain !== undefined ? { gain_db: opt.gain } : undefined);
        return c;
      };
      // where each card sits after each arrival: newest on top, older ones pushed down, the overflow folded into a stack
      v.measure = () => {
        cards.forEach((c) => { c.h = num(c.el.offsetHeight, 80); });
        cards.forEach((c, j) => {
          let y = 0, last = 0, depth = 0;
          for (let i = j; i >= 0; i--) {
            const ci = cards[i];
            let st;
            if (depth === 0 && y + ci.h <= listMax) { st = { y, s: 1, a: 1 }; last = y + ci.h; y += ci.h + GAP; }
            else { depth += 1; st = { y: last - ci.h + 9 * depth, s: 1 - 0.05 * depth, a: depth <= 2 ? 1 - 0.18 * depth : 0 }; }
            ci.ys.push({ t: c.t, ...st });
          }
        });
      };
      v.schedule = () => {
        cards.forEach((c) => {
          c.ys.forEach((st, m) => {
            if (m === 0 && st.t <= 0.01) tl.set(c.el, { y: st.y, scale: st.s, autoAlpha: st.a }, 0);
            else if (m === 0) {
              tl.set(c.el, { y: st.y, scale: st.s }, 0);
              tl.fromTo(c.el, { autoAlpha: 0, y: st.y - 24, scale: 0.92 }, { autoAlpha: st.a, y: st.y, scale: st.s, duration: 0.5, ease: 'back.out(1.5)', immediateRender: false }, st.t);
            } else {
              const p = c.ys[m - 1];
              tl.fromTo(c.el, { y: p.y, scale: p.s, autoAlpha: p.a }, { y: st.y, scale: st.s, autoAlpha: st.a, duration: 0.45, ease: 'power3.out', immediateRender: false }, st.t);
            }
          });
        });
      };
      v.adjust = (node, t) => {
        const c = cards.find((x) => x.el === node || x.el.contains(node));
        if (!c) return null;
        let y = 0;
        for (const st of c.ys) if (st.t <= t + 1e-6) y = st.y;
        return { x: 0, y };
      };
      v.yAt = (card, t) => (v.adjust(card, t) || { y: 0 }).y;
      v.count = (values, times, opt = {}) => {
        if (!wv) return;
        values.forEach((val, i) => {
          const t = times[i];
          if (t === undefined) return;
          tl.set(wv, { innerHTML: esc(val) }, t);
          tl.fromTo(wv, { scale: 1.18 }, { scale: 1, duration: 0.3, ease: 'back.out(2)', immediateRender: false }, t);
          if (opt.sound) S(opt.sound, t, { gain_db: -6, serie: true });
        });
      };
      v.widget = wg;
      // long press: the card grows into the expanded view, the actions list under it, the rest dims
      v.expand = (card, t, actions, opt = {}) => {
        const c = cards.find((x) => x.el === card);
        const xp = el('div', 'xp', `<div class="iph-n big">${nHTML(c ? c.n : {})}</div><div class="iph-acts">${actions.map((a) => {
          const [txt, g, red] = Array.isArray(a) ? a : [a];
          return `<div class="${red ? 'red' : ''}">${esc(txt)}${g ? glyph(g, red ? '#e5372c' : '#111', 1.9) : ''}</div>`;
        }).join('')}</div>`, v.el);
        const top = num(opt.top, 250);
        xp.style.top = `${top}px`;
        fitN(xp.querySelector('.iph-n'));
        const rows = [...xp.querySelectorAll('.iph-acts div')];
        tl.set(xp, { autoAlpha: 0 }, 0);
        tl.fromTo(dim, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, immediateRender: false }, t);
        tl.set(card, { autoAlpha: 0 }, t + 0.02);
        const from = () => listTop + (c ? v.yAt(card, t) : 0) - top;
        later.push(() => tl.fromTo(xp, { autoAlpha: 1, y: from(), scale: 0.97 }, { y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.2)', immediateRender: false }, t));
        tl.fromTo(xp.querySelector('.iph-acts'), { autoAlpha: 0, y: -14, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.36, ease: 'back.out(1.6)', immediateRender: false }, t + 0.16);
        if (opt.sound !== false) S('pop', t, { gain_db: -5 });
        const close = (t2) => {
          later.push(() => tl.fromTo(xp, { autoAlpha: 1, y: 0, scale: 1 }, { autoAlpha: 0, y: from(), scale: 0.97, duration: 0.32, ease: 'power2.inOut', immediateRender: false }, t2));
          tl.fromTo(dim, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.3, immediateRender: false }, t2);
          tl.set(card, { autoAlpha: 1 }, t2 + 0.22);
        };
        return { el: xp, rows, close, big: xp.querySelector('.iph-n') };
      };
      v.confirm = (card, text, t, opt = {}) => {
        const ok = card.querySelector('.ok');
        // the card gets shorter: the older cards under it move up by the difference (measured with the new content)
        later.push(() => {
          const ci = cards.findIndex((x) => x.el === card);
          if (ci < 0) return;
          const hide = [card.querySelector('.bd'), card.querySelector('.st')].filter(Boolean);
          const h0 = num(card.offsetHeight, 0);
          hide.forEach((e) => { e.style.display = 'none'; });
          ok.style.display = 'flex';
          ok.querySelector('span').textContent = text;
          const dh = h0 - num(card.offsetHeight, h0);
          hide.forEach((e) => { e.style.display = ''; });
          ok.style.display = '';
          ok.querySelector('span').textContent = '';
          if (dh <= 0.5) return;
          cards.slice(0, ci).forEach((c) => {
            const last = c.ys.filter((st) => st.t <= t + 1e-6).pop();
            if (last) c.ys.push({ ...last, t, y: last.y - dh });
          });
        });
        tl.set(ok.querySelector('span'), { innerHTML: esc(text) }, t);
        tl.set(card.querySelector('.bd'), { display: 'none' }, t);
        if (card.querySelector('.st')) tl.set(card.querySelector('.st'), { display: 'none' }, t);
        tl.set(ok, { display: 'flex' }, t);
        tl.fromTo(ok, { autoAlpha: 0, x: -8 }, { autoAlpha: 1, x: 0, duration: 0.3, ease: 'power2.out', immediateRender: false }, t);
        tl.fromTo(ok.querySelector('svg'), { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: 0.45, ease: 'back.out(2.2)', immediateRender: false }, t);
        if (opt.sound) S(opt.sound, t);
      };
      return v;
    }

    function home(o2 = {}) {
      const v = addView('home', 'iph-home', 'light');
      const w = el('div', 'iph-wall', null, v.el);
      w.style.background = wallpaper(o2.wallpaper || o.wallpaper);
      w.style.filter = 'saturate(1.05) brightness(0.9)';
      const apps = o2.apps || [];
      const grid = el('div', 'grid', apps.map((a) => `<div class="app"><div class="iw">${appIcon(a.g, 62, a.colors)}</div><span>${esc(a.name)}</span></div>`).join(''), v.el);
      el('div', 'srch', `${glyph('search', '#fff', 2.4)}${esc(o2.search ?? 'Search')}`, v.el);
      const dock = el('div', 'dock', (o2.dock || []).map((a) => `<div class="iw">${appIcon(a.g, 62, a.colors)}</div>`).join(''), v.el);
      const all = [...apps, ...(o2.dock || [])];
      const icons = [...grid.querySelectorAll('.iph-ai'), ...dock.querySelectorAll('.iph-ai')];
      // a label that does not fit shrinks a little, then shows its first word (an app's short display name)
      grid.querySelectorAll('.app span').forEach((sp) => {
        if (fit(sp, 0.85) < 0.86 && sp.scrollWidth > sp.clientWidth + 1) {
          const w = String(sp.textContent || '').trim().split(/\s+/)[0];
          if (w && w !== sp.textContent) { sp.style.fontSize = ''; sp.textContent = w; fit(sp, 0.85); }
        }
      });
      all.forEach((a, i) => { if (a.badge && icons[i]) el('div', 'iph-badge', esc(a.badge), icons[i].parentNode); });
      v.icon = (name) => icons[Math.max(0, all.findIndex((a) => a.name === name))];
      v.icons = icons;
      return v;
    }

    function cardHTML(c, dark) {
      if (!c) return '';
      const sub = dark ? 'rgba(255,255,255,.12)' : 'rgba(120,120,128,.12)';
      if (c.type === 'confirm') {
        return `<div class="iph-card"><div class="ch"><span class="ck">${glyph('check', '#fff', 3)}</span>${esc(c.title)}</div>${c.detail ? `<div class="cd">${esc(c.detail)}</div>` : ''}</div>`;
      }
      if (c.type === 'list') {
        return `<div class="iph-card">${c.title ? `<div class="cl">${esc(c.title)}</div>` : ''}${(c.rows || []).map((r) => {
          const [a] = r.colors || ICON_BG[r.icon] || [C.accent];
          return `<div class="rw">${r.icon ? `<span class="ri" style="background:${rgba(a, 0.16)}">${glyph(r.icon, a, 2.1)}</span>` : ''}<div class="rt">${esc(r.title)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</div>${r.value ? `<div class="rv">${esc(r.value)}</div>` : ''}</div>`;
        }).join('')}</div>`;
      }
      if (c.type === 'progress') {
        const cols = [C.accent, '#f59e0b', '#ec4899', '#34c759'];
        return `<div class="iph-card">${c.title ? `<div class="cl">${esc(c.title)}</div>` : ''}${(c.rows || []).map((r, i) => `<div class="pg"><div class="pt"><span>${esc(r.label)}</span>${r.note ? `<small>${esc(r.note)}</small>` : ''}</div><div class="pb" style="background:${sub}"><i style="background:${r.color || cols[i % cols.length]}"></i></div></div>`).join('')}</div>`;
      }
      if (c.type === 'buttons') {
        return `<div class="iph-card" style="padding:2px 0 0;background:transparent;box-shadow:none"><div class="bt" style="margin-top:0">${(c.items || []).map((b, i) => `<div class="${i === num(c.primary, 0) ? 'pri' : ''}">${esc(b)}</div>`).join('')}</div></div>`;
      }
      return '';
    }

    function chat(o2 = {}) {
      const dark = !!o2.dark;
      const v = addView('chat', `iph-app${dark ? ' iph-dark' : ''}`, dark ? 'light' : 'dark');
      const av = o2.avatar || 'spark';
      const [a0, a1] = o2.avatarColors || [C.accent, C.accentDeep];
      const avInk = on([a0, a1], 3);
      const avHTML = G[av] || av.length > 3 ? glyph(av, avInk, 2) : esc(av);
      el('div', 'iph-hdr', `<span class="bk">${glyph('chevL', 'currentColor', 2.6)}</span><span class="av" style="background:linear-gradient(150deg,${a0},${a1});color:${avInk}">${avHTML}</span>` +
        `<div class="who"><b>${esc(o2.name ?? 'Assistant')}</b><small>${o2.online !== false ? '<i></i>' : ''}${esc(o2.status ?? 'Online')}</small></div>` +
        `${o2.right === null ? '' : `<span class="ri">${glyph(o2.right || 'video', 'currentColor', 1.9)}</span>`}`, v.el);
      const msgs = el('div', 'iph-msgs', null, v.el);
      const stack = el('div', 'iph-stack', null, msgs);
      const comp = el('div', 'iph-comp', `<span class="pl">${glyph('plus', 'currentColor', 2.2)}</span><div class="fd"><div class="ph">${esc(o2.placeholder ?? 'Message')}</div>` +
        `<div class="in"><div class="ln"><span class="tx"></span><i class="cr"></i></div></div><span class="mc">${glyph('mic', 'currentColor', 1.9)}</span><span class="sd">${glyph('up', 'currentColor', 2.6)}</span></div>`, v.el);
      const field = comp.querySelector('.fd'), ph = comp.querySelector('.ph'), ln = comp.querySelector('.ln'), lnTx = comp.querySelector('.tx'), caret = comp.querySelector('.cr');
      const mic = comp.querySelector('.mc'), sendB = comp.querySelector('.sd'), inBox = comp.querySelector('.in');
      tl.set([sendB, caret], { autoAlpha: 0 }, 0);
      // keyboard: the iOS layout, our drawing; space and return labels in the video's language
      const [kSpace, kReturn] = o2.keys || ['space', 'return'];
      const rowsK = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
      const kb = el('div', 'iph-kb', `<div class="qt"><div></div><div></div><div></div></div><div class="rws">` +
        `<div class="rw">${[...rowsK[0]].map((c) => `<div class="k" data-k="${c}">${c}</div>`).join('')}</div>` +
        `<div class="rw">${[...rowsK[1]].map((c) => `<div class="k" data-k="${c}">${c}</div>`).join('')}</div>` +
        `<div class="rw"><div class="k fn gap">${glyph('shift', 'currentColor', 1.6)}</div>${[...rowsK[2]].map((c) => `<div class="k" data-k="${c}">${c}</div>`).join('')}<div class="k fn gap2">${glyph('del', 'currentColor', 1.6)}</div></div>` +
        `<div class="rw"><div class="k fn w2">123</div><div class="k sp" data-k=" ">${esc(kSpace)}</div><div class="k fn w2">${esc(kReturn)}</div></div>` +
        `</div><div class="bot"><span style="left:24px">${glyph('smile', 'currentColor', 1.7)}</span><span style="right:24px">${glyph('mic', 'currentColor', 1.7)}</span></div><div class="pop"><div></div></div>`, v.el);
      const qt = [...kb.querySelectorAll('.qt div')];
      const pop = kb.querySelector('.pop');
      const keyEl = {};
      kb.querySelectorAll('.k[data-k]').forEach((kk) => { keyEl[kk.getAttribute('data-k')] = kk; });
      const KBH = 336, LIFT = KBH - 32;
      tl.set(kb, { y: KBH + 10 }, 0);

      const items = []; // {el, on, off, kind}
      const kbs = []; // [t0, t1]
      // the composer grows a line at a time as the text wraps (up to 5 lines, then its text scrolls), like iOS; the
      // chat above it scrolls by as much: [t, extra height]
      const grows = [[0, 0]];
      const LH = 22, MAXL = 5;
      const growAt = (t) => { let g = 0; for (const [a, h] of grows) if (a <= t + 1e-6) g = h; return g; };
      const anims = []; // (after the layout) appearance tweens per item
      let typed = '';
      const add = (node, kind, on, off = Infinity) => { const it = { el: node, kind, on, off }; items.push(it); return it; };
      const api = { view: v, el: v.el, stack, composer: comp, field, sendButton: sendB, keyboardEl: kb };
      api.sep = (text, t = 0) => { const s = el('div', 'iph-sep', esc(text), stack); add(s, 'sep', t); return s; };
      const bubble = (role, text, t, opt = {}) => {
        const wide = (opt.cards || []).some((c) => c && c.type !== 'buttons');
        const b = el('div', `iph-b ${role}${wide ? ' wide' : ''}`, `<span class="t">${esc(text)}</span>${(opt.cards || []).map((c) => cardHTML(c, dark)).join('')}`, stack);
        add(b, 'msg', t);
        return b;
      };
      api.user = (text, t, opt = {}) => {
        const b = bubble('u', text, t, opt);
        anims.push(() => {
          tl.fromTo(b, { autoAlpha: 0, y: 18, scale: 0.9, transformOrigin: '100% 100%' }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.42, ease: 'back.out(1.5)', immediateRender: false }, t);
        });
        if (opt.sound !== false) S('message_out', t);
        return b;
      };
      api.reply = (text, t, opt = {}) => {
        const b = bubble('a', text, t, opt);
        const cs = [...b.querySelectorAll('.iph-card')];
        anims.push(() => {
          tl.fromTo(b, { autoAlpha: 0, y: 18, scale: 0.9, transformOrigin: '0% 100%' }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.45, ease: 'back.out(1.5)', immediateRender: false }, t);
          cs.forEach((c, i) => {
            const tc = t + 0.32 + i * 0.2;
            tl.fromTo(c, { autoAlpha: 0, y: 10, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.42, ease: 'back.out(1.8)', immediateRender: false }, tc);
            const ck = c.querySelector('.ck');
            if (ck) tl.fromTo(ck, { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: 0.45, ease: 'back.out(2.4)', immediateRender: false }, tc + 0.12);
            c.querySelectorAll('.rw').forEach((r, j) => tl.fromTo(r, { autoAlpha: 0, x: -10 }, { autoAlpha: 1, x: 0, duration: 0.3, ease: 'power2.out', immediateRender: false }, tc + 0.1 + j * 0.12));
            c.querySelectorAll('.pb i').forEach((bar, j) => {
              const val = Math.max(0.02, Math.min(1, num((((opt.cards || [])[i] || {}).rows || [])[j]?.value, 0.5)));
              tl.fromTo(bar, { scaleX: 0 }, { scaleX: val, duration: 0.9, ease: 'power2.out', immediateRender: false }, tc + 0.2 + j * 0.22);
            });
          });
        });
        if (opt.sound !== false) S('message_in', t);
        if ((opt.cards || []).some((c) => c && c.type !== 'buttons') && opt.cardSound !== false) S(opt.cardSound || 'card_land', t + 0.36, { gain_db: -3 });
        return { el: b, cards: cs, buttons: [...b.querySelectorAll('.bt div')] };
      };
      api.message = (role, text, t, opt) => (role === 'user' ? api.user(text, t, opt) : api.reply(text, t, opt));
      api.typing = (t0, t1) => {
        const d = el('div', 'iph-typ', '<i></i><i></i><i></i>', stack);
        add(d, 'typing', t0, t1);
        anims.push(() => {
          tl.fromTo(d, { autoAlpha: 0, scale: 0.7, transformOrigin: '0% 100%' }, { autoAlpha: 1, scale: 1, duration: 0.3, ease: 'back.out(2)', immediateRender: false }, t0);
          const n = Math.max(1, Math.floor((t1 - t0 - 0.1) / 0.5));
          d.querySelectorAll('i').forEach((dot, i) => {
            tl.fromTo(dot, { y: 0, opacity: 0.45 }, { y: -4, opacity: 1, duration: 0.25, ease: 'sine.inOut', yoyo: true, repeat: n * 2 - 1, immediateRender: false }, t0 + 0.1 + i * 0.13);
          });
        });
        return d;
      };
      api.chips = (list, t, tOff = Infinity) => {
        const c = el('div', 'iph-chips', list.map((s) => `<div>${esc(s)}</div>`).join(''), stack);
        add(c, 'chips', t, tOff);
        const els = [...c.querySelectorAll('div')];
        anims.push(() => els.forEach((e, i) => tl.fromTo(e, { autoAlpha: 0, y: 8, scale: 0.9 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.34, ease: 'back.out(1.8)', immediateRender: false }, t + i * 0.1)));
        return els;
      };
      api.receipt = (text, t, tOff = Infinity) => {
        const r = el('div', 'iph-rcpt', esc(text), stack);
        add(r, 'receipt', t, tOff);
        anims.push(() => tl.fromTo(r, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25, immediateRender: false }, t));
        return r;
      };
      api.keyboard = (t0, t1 = Infinity) => { kbs.push([t0, t1]); };
      const kbAt = (t) => kbs.some(([a, b]) => a <= t + 1e-6 && t < b - 1e-6);
      api.type = (text, t, opt = {}) => {
        const chars = [...String(text)];
        const n = Math.max(1, chars.length);
        // a human rhythm (seeded jitter, longer after spaces and punctuation), scaled to the duration asked for
        const gaps = chars.map((ch, i) => (0.62 + 0.76 * rnd(i * 3.1 + n)) * (ch === ' ' ? 1.25 : 1) * (chars[i - 1] === ',' || chars[i - 1] === '.' ? 1.6 : 1));
        const sum = gaps.reduce((a, b) => a + b, 0) || 1;
        const total = opt.speed ? num(opt.speed, 0.06) * sum : Math.max(0.025 * n, Math.min(0.11 * n, num(opt.dur, n * 0.06)));
        const times = [];
        let tc = t;
        gaps.forEach((g) => { times.push(tc); tc += (g / sum) * total; });
        const end = tc;
        const prev = typed;
        typed = prev + text;
        if (opt.sound !== false) S('typing', t, { dur: Math.max(0.1, end - t) });
        tl.set(ph, { autoAlpha: 0 }, t);
        tl.set(mic, { autoAlpha: 0 }, t);
        tl.fromTo(sendB, { autoAlpha: 0, scale: 0.4 }, { autoAlpha: 1, scale: 1, duration: 0.25, ease: 'back.out(2.4)', immediateRender: false }, t);
        // the text wraps in the field and the field grows by whole lines: measure every prefix once (layout only)
        const all = [...prev, ...chars];
        let lastG = growAt(t), lastY = 0;
        const words = String(typed).split(/\s+/);
        chars.forEach((ch, i) => {
          const ti = times[i];
          const s = all.slice(0, prev.length + i + 1).join('');
          lnTx.textContent = s;
          const lines = Math.max(1, Math.round((num(ln.offsetHeight, LH + 12) - 12) / LH));
          const g = (Math.min(lines, MAXL) - 1) * LH;
          const y = -Math.max(0, lines - MAXL) * LH;
          tl.set(lnTx, { innerHTML: esc(s) }, ti);
          if (g !== lastG) {
            tl.set(field, { height: 36 + g }, ti).set(comp, { height: 84 + g }, ti);
            grows.push([ti, g]);
            lastG = g;
          }
          if (y !== lastY) { tl.set(ln, { y }, ti); lastY = y; }
          const key = keyEl[ch.toLowerCase()];
          if (key) {
            const isSpace = ch === ' ';
            const on = isSpace ? (dark ? '#2f2f31' : '#abb0bc') : (dark ? '#8e8e93' : '#e2e3e7');
            const off = dark ? '#6b6b6e' : '#fff';
            const up = Math.min(0.11, Math.max(0.05, (times[i + 1] ?? ti + 0.1) - ti - 0.01));
            tl.set(key, { backgroundColor: on }, ti).set(key, { backgroundColor: off }, ti + up);
            if (!isSpace) {
              later.push(() => {
                const kp = centreIn(key, kb);
                tl.set(pop, { x: kp.x, y: kp.y - 76, autoAlpha: 1 }, ti);
              });
              tl.set(pop.firstChild, { innerHTML: esc(ch) }, ti);
              tl.set(pop, { autoAlpha: 0 }, ti + up);
            }
          }
          // suggestions: the word being typed in quotes, its completion, the next word
          if (ch === ' ' || i === chars.length - 1 || i % 2 === 0) {
            const doneWords = s.split(/\s+/);
            const cur = ch === ' ' ? '' : doneWords[doneWords.length - 1];
            const wi = doneWords.length - 1;
            const full = ch === ' ' ? (words[wi + 1] || '') : (words[wi] || cur);
            const nextW = ch === ' ' ? (words[wi + 2] || '') : (words[wi + 1] || '');
            tl.set(qt[0], { innerHTML: cur ? `&ldquo;${esc(cur)}&rdquo;` : '' }, ti);
            tl.set(qt[1], { innerHTML: esc(full.replace(/[.,!?;:]+$/, '')) }, ti);
            tl.set(qt[2], { innerHTML: esc(nextW.replace(/[.,!?;:]+$/, '')) }, ti);
          }
        });
        lnTx.textContent = '';
        api.lastTypeEnd = end;
        return end;
      };
      api.send = (t, text, opt = {}) => {
        const msg = text ?? typed;
        tap(sendB, t, { sound: false });
        const tm = t + 0.08;
        tl.set(lnTx, { innerHTML: '' }, tm).set(ln, { y: 0 }, tm).set(ph, { autoAlpha: 1 }, tm).set(sendB, { autoAlpha: 0 }, tm).set(mic, { autoAlpha: 1 }, tm);
        if (growAt(tm) !== 0) { tl.set(field, { height: 36 }, tm).set(comp, { height: 84 }, tm); grows.push([tm, 0]); }
        qt.forEach((q) => tl.set(q, { innerHTML: '' }, tm));
        typed = '';
        return api.user(msg, tm, opt);
      };
      api.ask = (text, t, opt = {}) => {
        tap(field, t, { gain: -6, press: false });
        const k0 = t + 0.06;
        const dur = num(opt.dur, Math.min(2.6, Math.max(0.9, [...text].length * 0.05)));
        const end = api.type(text, t + 0.5, { dur });
        tl.set(caret, { autoAlpha: 1 }, k0);
        const ts = end + 0.22;
        const b = api.send(ts);
        tl.set(caret, { autoAlpha: 0 }, ts + 0.08);
        api.keyboard(k0, opt.keep ? Infinity : ts + 0.4);
        return { el: b, end, sent: ts + 0.08 };
      };
      const stateAt = (t) => items.forEach((it) => { it.el.style.display = it.on <= t + 1e-6 && t < it.off - 1e-6 ? '' : 'none'; });
      let scrollPlan = [{ t: 0, y: 0 }];
      const scrollAt = (t) => { let y = 0; for (const s of scrollPlan) if (s.t <= t + 1e-6) y = s.y; return y; };
      v.point = (node, t) => {
        if (stack.contains(node)) {
          stateAt(t);
          const p = centreIn(node, scr);
          items.forEach((it) => { it.el.style.display = ''; });
          return { x: p.x, y: p.y + scrollAt(t) };
        }
        const p = centreIn(node, scr);
        return comp.contains(node) && kbAt(t) ? { x: p.x, y: p.y - LIFT } : p;
      };
      v.measure = () => {
        // the scroll after every change (a message, typing on / off, the keyboard): the newest line sits above the composer
        const viewH = num(msgs.clientHeight, SH - 196);
        const ev = [0];
        items.forEach((it) => { ev.push(it.on); if (Number.isFinite(it.off)) ev.push(it.off); });
        kbs.forEach(([a, b]) => { ev.push(a); if (Number.isFinite(b)) ev.push(b); });
        grows.forEach(([a]) => ev.push(a));
        const ts = [...new Set(ev.map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
        scrollPlan = ts.map((t) => {
          stateAt(t);
          const h = num(stack.offsetHeight, 0);
          const room = viewH - (kbAt(t) ? LIFT : 0) - growAt(t);
          let off = Math.max(0, h + 6 - room);
          // a piece the top edge would cut through scrolls fully out, as long as the newest one stays whole
          if (off > 0) {
            const shownNow = items.filter((it) => it.el.style.display !== 'none');
            const last = shownNow[shownNow.length - 1];
            const maxOff = last ? num(last.el.offsetTop, 0) : off;
            for (const it of shownNow) {
              const a = num(it.el.offsetTop, 0), b = a + num(it.el.offsetHeight, 0);
              if (it !== last && a < off && b > off && b + 2 <= maxOff) off = Math.min(b + 6, maxOff);
            }
          }
          return { t, y: -off };
        });
        items.forEach((it) => { it.el.style.display = ''; });
      };
      v.schedule = () => {
        // display: an item takes room only while it is on screen (the layout and the scroll stay right)
        items.forEach((it) => {
          if (it.on > 1e-6) tl.set(it.el, { display: 'none' }, 0).set(it.el, { display: '' }, it.on);
          if (Number.isFinite(it.off)) tl.set(it.el, { display: 'none' }, it.off);
        });
        anims.forEach((f) => f());
        tl.set(stack, { y: scrollPlan[0].y }, 0);
        scrollPlan.forEach((s, i) => {
          if (i === 0) return;
          const p = scrollPlan[i - 1];
          if (Math.abs(s.y - p.y) < 0.5) { s.y = p.y; return; }
          const next = scrollPlan.slice(i + 1).find((x) => Math.abs(x.y - s.y) >= 0.5);
          const d = Math.max(0.12, Math.min(0.45, (next ? next.t : s.t + 1) - s.t - 0.02));
          tl.fromTo(stack, { y: p.y }, { y: s.y, duration: d, ease: 'power3.out', immediateRender: false }, Math.max(0, s.t - 0.02));
        });
        // the keyboard slides up and down, the composer rides on it
        kbs.forEach(([a, b]) => {
          tl.fromTo(kb, { y: KBH + 10 }, { y: 0, duration: 0.42, ease: 'power3.out', immediateRender: false }, a);
          tl.fromTo(comp, { y: 0 }, { y: -LIFT, duration: 0.42, ease: 'power3.out', immediateRender: false }, a);
          if (Number.isFinite(b)) {
            tl.fromTo(kb, { y: 0 }, { y: KBH + 10, duration: 0.36, ease: 'power2.inOut', immediateRender: false }, b);
            tl.fromTo(comp, { y: -LIFT }, { y: 0, duration: 0.36, ease: 'power2.inOut', immediateRender: false }, b);
          }
        });
      };
      api.scrollAt = scrollAt;
      return Object.assign(v, api);
    }

    function screen(o2 = {}) {
      const dark = !!o2.dark;
      const v = addView('screen', `iph-app${dark ? ' iph-dark' : ''}${o2.plain ? ' plain' : ''}`, dark ? 'light' : 'dark');
      const content = el('div', 'iph-scroll', `${o2.title ? `<div class="iph-lt">${esc(o2.title)}</div>` : ''}${o2.subtitle ? `<div class="iph-sub">${esc(o2.subtitle)}</div>` : ''}` +
        (o2.groups || []).map((g) => `<div class="iph-grp">${(g.rows || []).map((r) => `<div class="iph-row">${r.icon ? appIcon(r.icon, 32, r.colors) : ''}<div class="rt"><b>${esc(r.title)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</div>` +
          `${r.value ? `<div class="rv${r.on ? ' on' : ''}">${esc(r.value)}</div>` : ''}<span class="cv">${glyph('chevR', 'currentColor', 2.6)}</span></div>`).join('')}</div>`).join(''), v.el);
      el('div', 'iph-hdr', `<span class="bk">${glyph('chevL', 'currentColor', 2.6)}</span><div class="who" style="color:var(--iph-ti);font-size:17px">${esc(o2.back ?? '')}</div>${o2.right ? `<span class="ri">${glyph(o2.right, 'currentColor', 1.9)}</span>` : ''}`, v.el);
      const button = o2.button ? el('div', 'iph-pbtn', `${o2.button.icon ? glyph(o2.button.icon, 'currentColor', 2.2) : ''}${esc(o2.button.text)}`, v.el) : null;
      const plan = [{ t: 0, y: 0 }];
      v.content = content;
      v.rows = [...content.querySelectorAll('.iph-row')];
      v.button = button;
      v.scrollTo = (dy, t, opt = {}) => {
        const p = plan[plan.length - 1].y;
        const y = -Math.max(0, dy);
        const d = num(opt.dur, 0.75);
        plan.push({ t, y });
        tl.fromTo(content, { y: p }, { y, duration: d, ease: 'power3.out', immediateRender: false }, t);
        if (opt.swipe !== false) swipe(SW * 0.62, 640, SW * 0.6, 640 - Math.min(320, Math.abs(y - p) * 0.8), t - 0.05, 0.22);
        if (opt.sound) S(opt.sound, t, { gain_db: -8 });
      };
      v.adjust = (node, t) => {
        if (!content.contains(node)) return null;
        let y = 0;
        for (const s of plan) if (s.t <= t + 1e-6) y = s.y;
        return { x: 0, y };
      };
      return v;
    }

    // ---------- moving between views ----------
    function show(v, t, how = 'cut') {
      const prev = viewAt(t);
      shown.push({ t, v });
      shown.sort((a, b) => a.t - b.t);
      if (how === 'fade') tl.fromTo(v.el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, immediateRender: false }, t);
      else tl.set(v.el, { autoAlpha: 1 }, t);
      if (prev && prev !== v) tl.set(prev.el, { autoAlpha: 0 }, t + (how === 'fade' ? 0.3 : 0));
      statusFor(v, t);
    }
    // unlock: Face ID opens the lock, a swipe up, the lock screen slides away and the next view settles in
    function unlock(t, to, opt = {}) {
      const lv = viewAt(t);
      if (lv && lv.shackle) tl.fromTo(lv.shackle, { y: 0 }, { y: -4.2, duration: 0.24, ease: 'back.out(2)', immediateRender: false }, t);
      swipe(SW / 2, SH - 14, SW / 2, SH * 0.52, t + 0.3, 0.3);
      if (lv) {
        tl.fromTo(lv.el, { y: 0 }, { y: -SH, duration: 0.5, ease: 'power3.in', immediateRender: false }, t + 0.38);
        tl.set(lv.el, { autoAlpha: 0 }, t + 0.9);
      }
      if (to) {
        tl.fromTo(to.el, { autoAlpha: 0, scale: 1.12 }, { autoAlpha: 1, scale: 1, duration: 0.6, ease: 'power3.out', immediateRender: false }, t + 0.55);
        shown.push({ t: t + 0.55, v: to });
        shown.sort((a, b) => a.t - b.t);
        statusFor(to, t + 0.55);
      }
      if (opt.sound !== false) S('swish', t + 0.4, { gain_db: -6 });
      return t + 1.1;
    }
    // open an app from an icon: it grows from the icon to the full screen, the home screen recedes
    function open(v, t, from, opt = {}) {
      const prev = viewAt(t);
      later.push(() => {
        const p = from ? point(from, t) : { x: SW / 2, y: SH / 2 };
        const s = 62 / SW;
        tl.fromTo(v.el, { scale: s, x: p.x - SW / 2, y: p.y - SH / 2, borderRadius: 120 }, { scale: 1, x: 0, y: 0, borderRadius: 55, duration: 0.55, ease: 'expo.out', immediateRender: false }, t);
        tl.fromTo(v.el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.14, ease: 'none', immediateRender: false }, t);
        if (prev) {
          tl.fromTo(prev.el, { scale: 1, autoAlpha: 1, transformOrigin: `${p.x}px ${p.y}px` }, { scale: 1.12, autoAlpha: 0.0, duration: 0.5, ease: 'power3.out', immediateRender: false }, t);
        }
      });
      shown.push({ t, v });
      shown.sort((a, b) => a.t - b.t);
      statusFor(v, t + 0.12);
      if (opt.sound) S(opt.sound, t, { gain_db: -8 });
      return t + 0.6;
    }
    // plain typing into any element (no keyboard): a caret that follows, one typing sound
    function type(node, text, t, speed = 0.05, opt = {}) {
      const chars = [...String(text)];
      let tc = t;
      chars.forEach((ch, i) => {
        tl.set(node, { innerHTML: `${esc(chars.slice(0, i + 1).join(''))}<i style="display:inline-block;width:2px;height:1em;vertical-align:-0.12em;margin-left:1px;background:var(--iph-tint,#0a84ff)"></i>` }, tc);
        tc += speed * (0.62 + 0.76 * rnd(i * 2.3 + chars.length));
      });
      tl.set(node, { innerHTML: esc(text) }, tc + 0.5);
      if (opt.sound !== false) S('typing', t, { dur: Math.max(0.1, tc - t) });
      return tc;
    }
    function scrollTo(v, dy, t, opt) { return v.scrollTo(dy, t, opt); }
    // Dynamic Island live activity: the pill widens with a glyph and a short text, then closes
    function islandAct(t, opt = {}) {
      const act = island.querySelector('.act');
      const g = act.querySelector('.g'), sp = act.querySelector('span');
      const color = opt.color || '#34c759';
      g.style.background = color;
      g.innerHTML = glyph(opt.glyph || 'check', on(color, 3), 3);
      sp.textContent = opt.text || '';
      // measured with the pill at its widest
      sp.style.maxWidth = '186px';
      const w0 = island.style.width, m0 = island.style.marginLeft;
      Object.assign(island.style, { width: '262px', marginLeft: '-131px' });
      act.style.opacity = '1';
      fit(sp, 0.82);
      act.style.opacity = '';
      Object.assign(island.style, { width: w0, marginLeft: m0 });
      const w = Math.min(262, Math.max(170, 64 + Math.min(186, num(sp.scrollWidth, 80)) + 12));
      const hold = opt.hold === Infinity ? Infinity : num(opt.hold, 1.6);
      tl.fromTo(island, { width: 125, marginLeft: -62.5, height: 37 }, { width: w, marginLeft: -w / 2, height: 40, duration: 0.5, ease: 'back.out(1.4)', immediateRender: false }, t);
      tl.fromTo(act, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, immediateRender: false }, t + 0.18);
      // a wide activity takes the status bar's place, as the system does
      const sbi = [sb.querySelector('.lt'), sb.querySelector('.rt')];
      tl.fromTo(sbi, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.15, immediateRender: false }, t);
      tl.fromTo(g, { scale: 0, rotation: -60 }, { scale: 1, rotation: 0, duration: 0.42, ease: 'back.out(2.2)', immediateRender: false }, t + 0.2);
      if (Number.isFinite(hold)) {
        tl.fromTo(act, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.15, immediateRender: false }, t + hold);
        tl.fromTo(island, { width: w, marginLeft: -w / 2, height: 40 }, { width: 125, marginLeft: -62.5, height: 37, duration: 0.4, ease: 'power3.inOut', immediateRender: false }, t + hold + 0.05);
        tl.fromTo(sbi, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, immediateRender: false }, t + hold + 0.35);
      }
      if (opt.sound) S(opt.sound, t + 0.2);
    }
    function sheen(t, d = 1.4) {
      tl.fromTo(sheenEl, { left: '-40%' }, { left: '125%', duration: d, ease: 'power2.inOut', immediateRender: false }, t);
    }
    // camera focus: zoom the phone toward a target (it moves partly to the stage centre); null goes back to 1
    let camState = { x: 0, y: 0, s: 1 };
    function focus(target, t, opt = {}) {
      later.push(() => {
        const prev = { ...camState };
        if (!target) camState = { x: 0, y: 0, s: 1 };
        else {
          const z = num(opt.zoom, 1.18);
          const p = point(target, t + num(opt.dur, 0.7));
          const lx = (F + p.x) * k, ly = (F + p.y) * k;
          const left = num(parseFloat(wrap.style.left), 0), top = num(parseFloat(wrap.style.top), 0);
          const X = left + lx, Y = top + ly;
          const Xt = X + (ctx.W / 2 - X) * 0.5, Yt = num(opt.y, Y + (ctx.H * 0.42 - Y) * 0.5);
          camState = { x: Xt - left - z * lx, y: Yt - top - z * ly, s: z };
        }
        tl.fromTo(cam, { x: prev.x, y: prev.y, scale: prev.s }, { x: camState.x, y: camState.y, scale: camState.s, duration: num(opt.dur, 0.7), ease: 'power2.inOut', immediateRender: false }, t);
      });
    }
    function commit() {
      views.forEach((v) => v.measure && v.measure());
      later.forEach((f) => f());
      later.length = 0;
      views.forEach((v) => v.schedule && v.schedule());
    }

    return {
      wrap, cam, screenEl: scr, islandEl: island, statusBar: sb, scale: k, width, height: DH * k,
      lock, home, chat, screen, show, unlock, open, notify, banner, tap, swipe, type, scrollTo, island: islandAct, sheen, focus, commit,
      viewAt, glyph, appIcon,
    };
  }

  return { create, glyph, appIcon, wallpaper, SW, SH };
});
