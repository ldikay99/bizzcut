// macOS part: a desktop someone is really using - menu bar, windows (Safari, a native app with a sidebar, Finder,
// a code editor, Terminal), dialogs, menus, notification banners, a dock, and the motion of real use (a cursor that
// travels and clicks, typing with a caret, scrolling, windows opening and closing, button presses), each action with
// its sound event. Our own drawings: no Apple logo, wallpapers, app icons or brand artwork; names come from params.
//
// A template that lists "parts": ["mac"] in template.json gets it as ctx.parts.mac. Everything is built on the scene's
// own timeline and sound list (tl, S), so the renderer rules hold: only tweens and sets, no callbacks, no randomness.
//
// Units. A desktop is a box in design px (x, y, w, h) holding a macOS screen drawn in points and scaled by `scale`
// (px per point; 1.5-1.7 for 9:16 reels, 1.25-1.5 for 16:9). Every position given to or returned by the API below
// (windows, cursor, menus, d.pt) is in the screen's points, origin at the top left of the screen.
//
//   const mac = ctx.parts.mac;
//   const d = mac.desktop({ x, y, w, h, scale, dark, wallpaper: 'dawn'|'dusk'|'ocean'|'graphite', frame: 'card'|'bare',
//                           app, menus: [..], clock, glyph: true, menubar: true });
//     -> { el, screen, cam, W, H, u, dark, menubar, pt(node, ax, ay), zoom(t, s, x, y, d), unzoom(t, d) }
//     d.setApp(t, name, menus): the menu bar switches to another app at t
//   mac.window(d, { x, y, w, h, title, dark })                      -> { el, bar, body }          plain titled window
//   mac.safari(d, { x, y, w, h, domain, dark, start: [{label, color}] | null, startTitle })
//     -> { el, addr, page, scroll, start, go(t, text, o) }       go: the address field is clicked at t, `text` typed,
//        Enter, the load bar runs; returns { enter, loaded }. o: { domain, speed, load }
//   mac.appWindow(d, { x, y, w, h, title, side: [{label, icon, color, badge} | {header}], selected, sideW, dark, tools })
//     -> { el, side, rows, main, body, titleEl, select(i, t) }
//   mac.finder(d, { x, y, w, h, title, side, selected, items: [{name, kind: 'folder'|'doc'|'app', color, date, size}],
//                   view: 'icons'|'list' }) -> { ...appWindow, items }
//   mac.vscode(d, { x, y, w, h, folder, files, open, code: [lines], lang, panelH, side: true, light, term })
//     -> { el, files, lines, term, highlightLine(i, t) }         term: the integrated terminal (below)
//   mac.terminal(d, { x, y, w, h, title, user, host, dir, light, fontSize, lastLogin })
//     -> term: { el, body, prompt(t), run(cmd, t, o) -> t of Enter, print(lines, t, o) -> { end, rows },
//               highlight(row, t), line(text, t) }        rows scroll like a real terminal when they pass the bottom;
//        print lines are strings (coloured by their start: a check mark / "ok" green, "warn" yellow, "error" red,
//        "$" / "#" grey) or { text, cls: 'ok'|'warn'|'err'|'dim'|'acc'|'b' }
//   mac.dialog(d, { title, text, icon, color, buttons: ['Cancel', 'Allow'], primary, sheet: win, dark, w, cls })
//     -> { el, buttons, show(t), hide(t) }                      alert centred on the screen, or a sheet under a window title
//   mac.menu(d, { x, y, items: ['Open', 'Copy|cmd C', '-', ...], dark }) -> { el, items, open(t), hover(i, t), pick(i, t) }
//   mac.notify(d, { app, title, text, icon, color, time, dark })  -> { el, show(t, hold) }    banner from the top right
//   mac.dock(d, { apps: [{ icon, color, label }], active, size }) -> { el, icons, bounce(i, t) }
//   mac.icon(glyph, color, size)                                  -> html of an app icon (rounded square + glyph)
//   mac.paint(node, color)                                        a button filled with a colour (an accent): its gradient
//                                                                 and a text colour that reads on it (runtime textOn)
//
// Motion:
//   const cur = mac.cursor(d, { x, y, name, color, size, visible, from })
//     cur.moveTo(x, y, t, dur?)                  starts at t; natural ease, a slight arc; returns the arrival time
//     cur.clickAt(node | {x, y}, t, o)           arrives ~0.15 s before t and clicks AT t (sound 'click');
//                                                o: { ax, ay, dur, shape: 'arrow'|'hand'|'ibeam', sound, double, right }
//     cur.click(t, o), cur.shape(name, t), cur.show(t), cur.hide(t)
//   mac.type(node, text, t, o)  -> end time      caret, human rhythm, one 'typing' event; the pointer hides while typing
//                                                (macOS does): o { speed, focus, until, cursor, sound, paste, replace }
//   mac.scroll(node, dy, t, dur)                 smooth scroll of a content layer (silent)
//   mac.open(win, t, o) / mac.close(win, t)      window zooms in / out like macOS ('reveal' soft) / (silent)
//   mac.press(node, t)                           button press (darkens and squeezes 0.15 s; the click carries the sound)
//   mac.select(node, t, cls)                     adds a selection class at t (silent)
//   mac.fit(node, minScale)                      shrinks a text box's font until its text fits (build time)
//
// Sounds (studio/sound/events.json): click / double_click / right_click on clicks, typing (with dur) per typed run,
// enter on Enter, shortcut on a paste, reveal (soft) when a window opens, pop when a dialog or menu appears, notify on
// a banner, success is left to the template (the payoff). Moves, hovers, scrolls and closes are silent.
SceneKit.part('mac', (ctx) => {
  const { tl, el, icon, esc, S, gsap } = ctx;
  // the text / glyph colour on a coloured surface (the runtime's WCAG pick: white or a dark ink)
  const on = (surface, need) => (ctx.textOn ? ctx.textOn(surface, need) : '#fff');
  const SVG = (w, h, vb, body, extra = '') => `<svg width="${w}" height="${h}" viewBox="${vb}" fill="none" ${extra}>${body}</svg>`;
  const ink = (dk) => (dk ? '#e9e9ec' : '#5f5f62');
  const G = {
    wifi: (c) => SVG(16, 12, '0 0 16 12', `<path d="M8 11.4l2.1-2.5a3.3 3.3 0 0 0-4.2 0zM3.5 6.5l1.2 1.4a5.2 5.2 0 0 1 6.6 0l1.2-1.4a7.1 7.1 0 0 0-9 0zM1.1 3.7l1.2 1.4a8.9 8.9 0 0 1 11.4 0l1.2-1.4a10.8 10.8 0 0 0-13.8 0z" fill="${c}"/>`),
    batt: (c) => SVG(25, 12, '0 0 25 12', `<rect x=".6" y=".6" width="21" height="10.8" rx="3" stroke="${c}" stroke-opacity=".45"/><rect x="2.2" y="2.2" width="15" height="7.6" rx="1.6" fill="${c}"/><path d="M23 4.2v3.6a1.9 1.9 0 0 0 0-3.6z" fill="${c}" fill-opacity=".45"/>`),
    search: (c, s = 14) => SVG(s, s, '0 0 16 16', `<circle cx="6.6" cy="6.6" r="5" stroke="${c}" stroke-width="1.6"/><path d="M10.4 10.4L14.6 14.6" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>`),
    cc: (c) => SVG(15, 13, '0 0 15 13', `<rect x=".7" y=".7" width="13.6" height="4.6" rx="2.3" stroke="${c}" stroke-width="1.2"/><circle cx="11.9" cy="3" r="1.5" fill="${c}"/><rect x=".7" y="7.7" width="13.6" height="4.6" rx="2.3" stroke="${c}" stroke-width="1.2"/><circle cx="3.1" cy="10" r="1.5" fill="${c}"/>`),
    sidebar: (c) => SVG(19, 15, '0 0 20 15', `<rect x=".7" y=".7" width="18.6" height="13.6" rx="3" stroke="${c}" stroke-width="1.4"/><path d="M7 1v13" stroke="${c}" stroke-width="1.4"/>`),
    chevL: (c) => SVG(9, 15, '0 0 10 16', `<path d="M8 2L2 8l6 6" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`),
    chevR: (c) => SVG(9, 15, '0 0 10 16', `<path d="M2 2l6 6-6 6" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`),
    share: (c) => SVG(14, 17, '0 0 15 18', `<path d="M7.5 1v11M4 4.5L7.5 1 11 4.5M5 7H2v10h11V7h-3" stroke="${c}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`),
    plus: (c) => SVG(13, 13, '0 0 14 14', `<path d="M7 1v12M1 7h12" stroke="${c}" stroke-width="1.5" stroke-linecap="round"/>`),
    tabs: (c) => SVG(17, 15, '0 0 18 16', `<rect x="1" y="4" width="12" height="11" rx="2" stroke="${c}" stroke-width="1.4"/><path d="M5 1h10a2 2 0 0 1 2 2v9" stroke="${c}" stroke-width="1.4"/>`),
    reload: (c) => SVG(12, 12, '0 0 14 14', `<path d="M12 7a5 5 0 1 1-1.5-3.6M12 1.5V4H9.5" stroke="${c}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`),
    page: (c) => SVG(15, 12, '0 0 16 13', `<rect x=".7" y=".7" width="14.6" height="11.6" rx="2" stroke="${c}" stroke-width="1.3"/><path d="M4 4.5h8M4 6.5h8M4 8.5h5" stroke="${c}" stroke-width="1.3"/>`),
    lock: (c) => SVG(9, 11, '0 0 9 11', `<rect x=".5" y="4.6" width="8" height="6" rx="1.4" fill="${c}"/><path d="M2.3 4.8V3.3a2.2 2.2 0 0 1 4.4 0v1.5" stroke="${c}" stroke-width="1.2"/>`),
    grid: (c) => SVG(16, 16, '0 0 16 16', `<rect x="1" y="1" width="5.5" height="5.5" rx="1.4" stroke="${c}" stroke-width="1.3"/><rect x="9.5" y="1" width="5.5" height="5.5" rx="1.4" stroke="${c}" stroke-width="1.3"/><rect x="1" y="9.5" width="5.5" height="5.5" rx="1.4" stroke="${c}" stroke-width="1.3"/><rect x="9.5" y="9.5" width="5.5" height="5.5" rx="1.4" stroke="${c}" stroke-width="1.3"/>`),
    list: (c) => SVG(16, 16, '0 0 16 16', `<path d="M5 3.5h10M5 8h10M5 12.5h10" stroke="${c}" stroke-width="1.4" stroke-linecap="round"/><circle cx="1.8" cy="3.5" r="1" fill="${c}"/><circle cx="1.8" cy="8" r="1" fill="${c}"/><circle cx="1.8" cy="12.5" r="1" fill="${c}"/>`),
    more: (c) => SVG(16, 16, '0 0 16 16', `<circle cx="3" cy="8" r="1.4" fill="${c}"/><circle cx="8" cy="8" r="1.4" fill="${c}"/><circle cx="13" cy="8" r="1.4" fill="${c}"/>`),
    folder: (w = 60) => SVG(w, Math.round(w * 0.8), '0 0 20 16', '<path d="M1 3a2 2 0 0 1 2-2h4.6l1.8 2H17a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z" fill="#4c9df0"/><path d="M1 5.6h18V14a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z" fill="#79b8f6"/><path d="M1 5.6h18" stroke="#a8d1fa" stroke-width=".4"/>'),
    doc: (w = 44, c = '#8a8a8e', label = '') => SVG(w, Math.round(w * 1.22), '0 0 36 44', `<path d="M3 1h21l11 11v29a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z" fill="#fff" stroke="#cfcfd3"/><path d="M24 1v9a2 2 0 0 0 2 2h9" fill="#f0f0f2" stroke="#cfcfd3"/>${label ? `<rect x="5" y="27" width="${Math.min(26, 6 + label.length * 4.6)}" height="9" rx="2" fill="${c}"/><text x="7" y="34" font-family="sans-serif" font-weight="700" font-size="6.6" fill="#fff">${esc(label)}</text>` : `<path d="M8 20h18M8 25h18M8 30h12" stroke="#d6d6da" stroke-width="2" stroke-linecap="round"/>`}`),
  };
  // the cursor shapes (our drawings); each svg is placed so its hot spot sits on the cursor's origin
  const CUR = {
    arrow: { w: 17, h: 25, x: 1.5, y: 1.5, body: '<path d="M1.5 1.5v19.2l4.6-4.4 3 6.8 3.1-1.3-3-6.7h6.3z" fill="#000" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/>' },
    hand: { w: 22, h: 23, x: 8.6, y: 1.4, body: '<path d="M8.6 1.2c-1 0-1.8.8-1.8 1.8v8.3l-1.3-1.4c-.7-.8-1.9-.8-2.6-.1-.7.7-.7 1.8-.1 2.5l4.4 5.6c1 1.3 2.6 2.1 4.3 2.1h2.3c3 0 5.4-2.4 5.4-5.4v-4.7c0-1-.8-1.7-1.7-1.7-.4 0-.8.1-1.1.4-.2-.8-.9-1.4-1.7-1.4-.5 0-.9.2-1.2.5-.3-.7-.9-1.1-1.7-1.1-.4 0-.7.1-1 .3V3c0-1-.8-1.8-1.8-1.8z" fill="#fff" stroke="#000" stroke-width="1.1" stroke-linejoin="round"/><path d="M10.4 12.6v3.6M13.2 12.6v3.6M16 12.6v3.6" stroke="#000" stroke-width=".9" stroke-linecap="round"/>' },
    ibeam: { w: 10, h: 20, x: 5, y: 10, body: '<path d="M2 1.6h1.9c.6 0 1.1.4 1.1 1 0-.6.5-1 1.1-1H8M5 2.6v14.8M2 18.4h1.9c.6 0 1.1-.4 1.1-1 0 .6.5 1 1.1 1H8" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M2 1.6h1.9c.6 0 1.1.4 1.1 1 0-.6.5-1 1.1-1H8M5 2.6v14.8M2 18.4h1.9c.6 0 1.1-.4 1.1-1 0 .6.5 1 1.1 1H8" stroke="#000" stroke-width="1.15" stroke-linecap="round"/>' },
  };
  // work left for the end of the build (a caret still blinking on the last prompt)
  const finishers = [];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const box = (node, o) => Object.assign(node.style, { left: `${o.x}px`, top: `${o.y}px`, width: `${o.w}px`, height: `${o.h}px` });

  // ---------------------------------------------------------------- app icons
  // glyph: a runtime icon name (chat, mail, cal, crm, doc, chart, gear, user, team, bolt, spark...), 'term' (a prompt),
  // or 1-2 letters
  function appIcon(glyph, color = '#4f7cff', size = 38) {
    const c2 = color;
    const g = String(glyph || 'spark');
    // the glyph or the letters in white, or in a dark ink on a light colour (a yellow accent)
    const fg = on([c2, shade(c2, -0.28)], 3);
    const inner = g === 'term'
      ? `<b class="mk-mono" style="font-size:${Math.round(size * 0.34)}px;color:#e9e9e9">&gt;_</b>`
      : g.length <= 2 ? `<b style="font-size:${Math.round(size * 0.46)}px;color:${fg}">${esc(g)}</b>` : icon(g, fg, 2);
    const bg = g === 'term' ? 'linear-gradient(#3a3a3e,#1b1b1e)' : `linear-gradient(160deg, ${c2}, ${ctx.rgba(c2, 1)} 40%, ${shade(c2, -0.28)})`;
    return `<span class="mk-ico" style="width:${size}px;height:${size}px;background:${bg}">${inner}</span>`;
  }
  function shade(hex, k) {
    const m = /^#?([0-9a-f]{6})/i.exec(String(hex || ''));
    const n = m ? parseInt(m[1], 16) : 0x4f7cff;
    const f = (v) => clamp(Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k), 0, 255);
    return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }

  // a button filled with a colour: the macOS top-lit gradient and the text colour that reads on all of it (under
  // white text the gradient runs from the colour down to a deeper shade, under dark text from a lighter one down to it)
  function paint(node, color) {
    if (!node || !node.style) return node;
    const fg = on(color);
    const [top, bottom] = fg === '#ffffff' ? [color, shade(color, -0.12)] : [shade(color, 0.12), color];
    node.style.background = `linear-gradient(${top}, ${bottom})`;
    node.style.color = fg;
    return node;
  }

  // ---------------------------------------------------------------- geometry
  // a node's point in the screen's points: offsets up to the camera layer (layout only, transforms ignored, so a
  // window still zooming in or a camera move does not change it)
  function ptIn(cam, node, ax = 0.5, ay = 0.5) {
    if (node && typeof node.x === 'number' && typeof node.y === 'number' && !node.nodeType) return { x: node.x, y: node.y };
    let x = 0, y = 0, n = node;
    for (let k = 0; n && n !== cam && k < 40; k++) {
      x += num(n.offsetLeft, 0);
      y += num(n.offsetTop, 0);
      const p = n.offsetParent;
      if (p && p !== cam) { x += num(p.clientLeft, 0); y += num(p.clientTop, 0); }
      n = p;
    }
    return { x: x + num(node && node.offsetWidth, 0) * ax, y: y + num(node && node.offsetHeight, 0) * ay };
  }

  // ---------------------------------------------------------------- desktop
  function desktop(o = {}) {
    const u = num(o.scale, 1.6);
    const dk = !!o.dark;
    const desk = el('div', `mk-desk${o.frame === 'bare' ? ' mk-bare' : ''}`, null, ctx.root);
    box(desk, { x: num(o.x, 0), y: num(o.y, 0), w: num(o.w, ctx.W), h: num(o.h, ctx.H) });
    if (o.radius != null) desk.style.borderRadius = `${o.radius}px`;
    const W = num(o.w, ctx.W) / u, H = num(o.h, ctx.H) / u;
    const screen = el('div', 'mk-screen', null, desk);
    Object.assign(screen.style, { width: `${W}px`, height: `${H}px`, transform: `scale(${u})` });
    if (dk) screen.style.color = '#f2f2f4';
    const cam = el('div', 'mk-cam', null, screen);
    el('div', `mk-wall w-${['dawn', 'dusk', 'ocean', 'graphite'].includes(o.wallpaper) ? o.wallpaper : dk ? 'dusk' : 'dawn'}`, null, cam);
    const d = { el: desk, screen, cam, W, H, u, dark: dk, cursorObj: null, zoomS: 1 };
    if (o.menubar !== false) {
      const c = dk ? '#f4f4f6' : '#1d1d1f';
      const mb = el('div', `mk-menubar${dk ? ' dk' : ''}`, `${o.glyph === false ? '' : '<span class="mk-mi mk-glyph"><i></i></span>'}<span class="mk-mi mk-b">${esc(o.app || 'Finder')}</span><span class="mk-menus"></span>
        <span class="mk-mb-r">${G.batt(c)}${G.wifi(c)}${G.search(c, 13)}${G.cc(c)}<span class="mk-clock">${esc(o.clock || 'Tue Oct 29  9:41')}</span></span>`, cam);
      const ms = mb.querySelector('.mk-menus');
      d.menubar = mb;
      d.appName = mb.querySelector('.mk-b');
      mb.querySelector('.mk-clock').style.whiteSpace = 'pre';
      // the app name never takes the whole bar
      Object.assign(d.appName.style, { maxWidth: `${Math.round(W * 0.34)}px`, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
      d.menus = fitMenus(ms, o.menus || ['File', 'Edit', 'View', 'Window', 'Help']).map((m) => el('span', 'mk-mi', esc(m), ms));
    }
    // the active app changes (a window opened or clicked): the menu bar's app name and menus switch at t (the menus
    // that fit next to the new name, measured now)
    d.setApp = (t, name, menus) => {
      if (!d.menubar) return;
      const ms = d.menubar.querySelector('.mk-menus');
      const keep = d.appName.innerHTML;
      d.appName.innerHTML = esc(name);
      const fits = fitMenus(ms, menus || []);
      d.appName.innerHTML = keep;
      tl.set(d.appName, { innerHTML: esc(name) }, t);
      tl.set(ms, { innerHTML: fits.map((m) => `<span class="mk-mi">${esc(m)}</span>`).join('') }, t);
    };
    d.pt = (node, ax, ay) => ptIn(cam, node, ax, ay);
    // camera: zoom on a point of the screen (points), clamped to the screen's edges
    d.zoom = (t, s, x, y, dur = 0.8) => {
      const X = clamp(W / 2 - x * s, W - W * s, 0), Y = clamp(H / 2 - y * s, H - H * s, 0);
      tl.to(cam, { scale: s, x: X, y: Y, duration: dur, ease: 'power2.inOut' }, t);
      d.zoomS = s;
      return t + dur;
    };
    d.unzoom = (t, dur = 0.7) => d.zoom(t, 1, W / 2, H / 2, dur);
    return d;
  }

  // the menu titles that fit the room the menu bar leaves for them, in order (macOS drops the ones that do not fit
  // rather than cutting a title in half); measured with the bar's own font
  function fitMenus(ms, names) {
    const list = (names || []).map(String);
    if (!ms || !ms.getBoundingClientRect || typeof ms.offsetWidth !== 'number') return list;
    const saved = ms.innerHTML;
    ms.innerHTML = '';
    // the room: what the bar keeps between the app name and the status items
    ms.style.flex = '1 1 auto';
    const room = ms.offsetWidth;
    ms.style.flex = '';
    const out = [];
    let used = 0;
    for (const n of list) {
      const sp = el('span', 'mk-mi', esc(n), ms);
      const w = sp.offsetWidth;
      ms.removeChild(sp);
      if (used + w > room) break;
      used += w;
      out.push(n);
    }
    ms.innerHTML = saved;
    return out;
  }

  // ---------------------------------------------------------------- windows
  function frame(d, o, cls = '') {
    const dk = o.dark ?? d.dark;
    const w = el('div', `mk-win${dk ? ' dk' : ''} ${cls}`, null, d.cam);
    box(w, { x: num(o.x, 40), y: num(o.y, 40), w: num(o.w, 480), h: num(o.h, 320) });
    if (o.z) w.style.zIndex = String(o.z);
    return { win: w, dk };
  }
  function plainWindow(d, o = {}) {
    const { win, dk } = frame(d, o);
    const bar = el('div', 'mk-tbar', `<div class="mk-tl"><i></i><i></i><i></i></div><div class="mk-tt">${esc(o.title || '')}</div>`, win);
    const body = el('div', 'mk-wbody', null, win);
    body.style.top = '28px';
    return { el: win, bar, body, dark: dk };
  }

  function safari(d, o = {}) {
    const { win, dk } = frame(d, o, 'mk-safari');
    const c = ink(dk), w = num(o.w, 480);
    const bar = el('div', 'mk-sf-bar', `<div class="mk-tl"><i></i><i></i><i></i></div>${w > 420 ? G.sidebar(c) : ''}<span class="mk-sf-nav">${G.chevL(c)}${G.chevR(dk ? '#6a6a6e' : '#c4c4c6')}</span>
      <span class="mk-sf-r">${w > 380 ? G.share(c) : ''}${G.plus(c)}${w > 380 ? G.tabs(c) : ''}</span>`, win);
    // the address field sits in the middle of the room left by the buttons
    const L = w > 420 ? 178 : 150, R = w > 380 ? 104 : 44;
    const aw = clamp(w - L - R - 16, 120, 520);
    const addr = el('div', 'mk-sf-addr', `<span class="mk-sf-pm">${G.page(dk ? '#a9a9ad' : '#6f6f72')}</span><span class="mk-sf-dom">${o.domain ? G.lock(dk ? '#a9a9ad' : '#7a7a7e') : ''}<span class="mk-sf-dt">${o.domain ? esc(o.domain) : `<span class="mk-sf-ph">${esc(o.placeholder || 'Search or enter website name')}</span>`}</span></span>
      <span class="mk-sf-rl">${G.reload(dk ? '#a9a9ad' : '#6f6f72')}</span><span class="mk-sf-in mk-field"><span class="mk-fi"><span class="mk-tx"></span><i class="mk-caret"></i></span></span><i class="mk-sf-load"></i>`, bar);
    Object.assign(addr.style, { left: `${Math.max(L, (w - aw) / 2)}px`, width: `${aw}px` });
    const page = el('div', 'mk-sf-page', null, win);
    const scroll = el('div', 'mk-sf-scroll', null, page);
    let start = null;
    if (o.start) {
      start = el('div', 'mk-sf-start', `<h4>${esc(o.startTitle || 'Favourites')}</h4><div class="mk-sf-tiles">${o.start.map((f) => `<div class="mk-sf-tile"><b style="background:${f.color || '#8a8a8e'}">${esc(String(f.label || '?').trim().slice(0, 1).toUpperCase())}</b><span>${esc(f.label || '')}</span></div>`).join('')}</div>`, page);
    }
    const dom = addr.querySelector('.mk-sf-dt'), inp = addr.querySelector('.mk-sf-in'), load = addr.querySelector('.mk-sf-load');
    // a long placeholder shrinks a little, then ends with an ellipsis like Safari's; the favourites' labels too
    fit(addr.querySelector('.mk-sf-ph'), 0.8);
    if (start) for (const sp of start.querySelectorAll('.mk-sf-tile span')) fit(sp, 0.8);
    const sf = { el: win, bar, addr, page, scroll, start, dark: dk, domainEl: dom };
    // the address field is clicked at t, the text typed, Enter, the page loads
    sf.go = (t, text, g = {}) => {
      const domTo = g.domain || String(text).replace(/^https?:\/\//, '').split('/')[0];
      // the loaded domain shrinks a little to show whole, measured now with the text it will show
      if (dom.innerHTML !== undefined && typeof dom.offsetWidth === 'number') {
        const keep = dom.innerHTML;
        dom.innerHTML = `${G.lock('#000')} ${esc(domTo)}`;
        fit(dom, 0.72);
        dom.innerHTML = keep;
      }
      tl.set(inp, { autoAlpha: 1 }, t);
      tl.set(addr.querySelector('.mk-sf-dom'), { autoAlpha: 0 }, t);
      const end = type(inp, text, t + num(g.delay, 0.3), { speed: g.speed, focus: t, until: null, replace: o.domain || '' });
      const enter = end + 0.22;
      S('enter', enter);
      tl.set(inp, { autoAlpha: 0 }, enter + 0.04);
      tl.set(dom, { innerHTML: `${G.lock(dk ? '#a9a9ad' : '#7a7a7e')} ${esc(domTo)}` }, enter + 0.04);
      tl.set(addr.querySelector('.mk-sf-dom'), { autoAlpha: 1 }, enter + 0.04);
      const ld = num(g.load, 0.9);
      tl.set(load, { opacity: 0, scaleX: 0 }, 0);
      tl.set(load, { opacity: 1 }, enter + 0.06);
      tl.fromTo(load, { scaleX: 0.04 }, { scaleX: 1, duration: ld, ease: 'power1.inOut', immediateRender: false }, enter + 0.06);
      tl.to(load, { opacity: 0, duration: 0.18 }, enter + 0.06 + ld);
      return { enter, loaded: enter + 0.06 + ld };
    };
    // the load bar alone (a click on a link)
    sf.load = (t, ld = 0.8) => {
      tl.set(load, { opacity: 0, scaleX: 0 }, 0);
      tl.set(load, { opacity: 1 }, t);
      tl.fromTo(load, { scaleX: 0.04 }, { scaleX: 1, duration: ld, ease: 'power1.inOut', immediateRender: false }, t);
      tl.to(load, { opacity: 0, duration: 0.18 }, t + ld);
      return t + ld;
    };
    return sf;
  }

  function appWindow(d, o = {}) {
    const { win, dk } = frame(d, o, 'mk-app');
    const sw = num(o.sideW, 180);
    const side = el('div', 'mk-side', '<div class="mk-tl"><i></i><i></i><i></i></div>', win);
    side.style.width = `${sw}px`;
    const hl = el('div', 'mk-shl', null, side);
    const rows = [];
    for (const it of o.side || []) {
      if (it.header) { el('div', 'mk-sh', esc(it.header), side); continue; }
      const r = el('div', 'mk-sr', `<span class="mk-si">${icon(it.icon || 'doc', it.color || '#0a7aff', 1.9)}</span><span class="mk-sl">${esc(it.label || '')}</span>${it.badge != null ? `<em>${esc(it.badge)}</em>` : ''}`, side);
      rows.push(r);
      // a long label shrinks a little before macOS's ellipsis
      fit(r.querySelector('.mk-sl'), 0.8);
    }
    const main = el('div', 'mk-main', null, win);
    const c = dk ? '#a9a9ad' : '#6e6d72';
    const tb = el('div', 'mk-mtb', `<b>${esc(o.title || '')}</b><span class="mk-tools">${(o.tools || ['search', 'more']).map((k) => (G[k] ? G[k](c) : '')).join('')}</span>`, main);
    const body = el('div', 'mk-mbody', null, main);
    const aw = { el: win, side, rows, main, body, toolbar: tb, titleEl: tb.querySelector('b'), dark: dk, hl };
    // the selection highlight jumps to row i at t (instant, like macOS); its own position is measured once
    const rowY = (i) => (rows[i] ? num(rows[i].offsetTop, 0) : 0);
    const sel0 = clamp(num(o.selected, 0), 0, Math.max(0, rows.length - 1));
    gsap.set(hl, { y: rowY(sel0) });
    if (!rows.length) hl.style.display = 'none';
    aw.select = (i, t) => {
      tl.set(hl, { y: rowY(i) }, t);
      S('select', t);
    };
    return aw;
  }

  function finder(d, o = {}) {
    const aw = appWindow(d, { tools: ['grid', 'list', 'search'], ...o, side: o.side || [{ header: 'Favourites' }, { label: 'Recents', icon: 'clock' }, { label: 'Applications', icon: 'spark' }, { label: 'Desktop', icon: 'web' }, { label: 'Documents', icon: 'doc' }, { label: 'Downloads', icon: 'loop' }] });
    const items = [];
    if (o.view === 'list') {
      const lv = el('div', null, `<div class="mk-ls-hd"><span>${esc(o.nameLabel || 'Name')}</span><span>${esc(o.dateLabel || 'Date Modified')}</span><span>${esc(o.sizeLabel || 'Size')}</span></div>`, aw.body);
      for (const it of o.items || []) {
        const ic = it.kind === 'folder' ? G.folder(16) : it.kind === 'app' ? appIcon(it.icon || 'spark', it.color, 15) : G.doc(13);
        items.push(el('div', 'mk-ls-r', `<span class="mk-ln">${ic}<span>${esc(it.name || '')}</span></span><span>${esc(it.date || '')}</span><span>${esc(it.size || '--')}</span>`, lv));
      }
    } else {
      const grid = el('div', 'mk-fd-grid', null, aw.body);
      for (const it of o.items || []) {
        const ic = it.kind === 'folder' ? G.folder(58) : it.kind === 'app' ? appIcon(it.icon || 'spark', it.color, 50) : G.doc(40, it.color || '#8a8a8e', it.label || '');
        items.push(el('div', 'mk-fd-it', `<div class="mk-fd-ic">${ic}</div><span>${esc(it.name || '')}</span>`, grid));
      }
    }
    aw.items = items;
    return aw;
  }

  // ---------------------------------------------------------------- syntax colours (a light tokenizer: keywords,
  // strings, numbers, comments, calls, types) for JS / TS / Python / shell-like code
  const KW = new Set('const let var function return if else for while do switch case break continue new class extends import from export default async await try catch finally throw typeof instanceof in of def elif lambda pass with as yield None True False null undefined true false this self print echo fn pub struct impl use mod match'.split(' '));
  const CTRL = new Set('return if else for while do switch case break continue import from export default await try catch finally throw yield with as elif pass'.split(' '));
  function highlight(line) {
    const out = [];
    const re = /(\/\/.*$|#.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|(\s+)|(.)/g;
    let m;
    const src = String(line);
    while ((m = re.exec(src))) {
      const [all, cm, str, n, id] = m;
      if (cm && !(cm.startsWith('#') && /\w/.test(src[m.index - 1] || ''))) out.push(`<span class="mk-cm">${esc(all)}</span>`);
      else if (str) out.push(`<span class="mk-s">${esc(all)}</span>`);
      else if (n) out.push(`<span class="mk-n">${esc(all)}</span>`);
      else if (id) {
        const next = src.slice(m.index + all.length).match(/^\s*(.)/);
        const cls = CTRL.has(id) ? 'mk-c' : KW.has(id) ? 'mk-k' : next && next[1] === '(' ? 'mk-f' : /^[A-Z]/.test(id) ? 'mk-ty' : 'mk-v';
        out.push(`<span class="${cls}">${esc(all)}</span>`);
      } else out.push(esc(all));
    }
    return out.join('');
  }

  // ---------------------------------------------------------------- terminal (Terminal app and the editor's panel)
  const SOFT = (s) => String(s ?? '');
  function lineClass(s) {
    const t = SOFT(s).trim();
    if (/^(✓|✔|√|ok\b|OK\b|PASS|Success|Done|added|\+)/.test(t)) return 'ok';
    if (/^(⚠|warn|WARN|!)/.test(t)) return 'warn';
    if (/^(✗|✘|x |error|Error|ERR|FAIL)/.test(t)) return 'err';
    if (/^(\$|#|>|\.\.\.)/.test(t)) return 'dim';
    return '';
  }
  function makeTerm(host, o) {
    const fs = num(o.fontSize, 12), lh = Math.round(fs * 1.32 * 10) / 10;
    const padX = num(o.padX, 8), padY = num(o.padY, 6);
    const bw = num(o.w, 400), bh = num(o.h, 240);
    const term = el('div', `mk-term mk-mono ${o.theme || 'dk'}`, null, host);
    box(term, { x: num(o.x, 0), y: num(o.y, 0), w: bw, h: bh });
    Object.assign(term.style, { fontSize: `${fs}px`, lineHeight: `${lh}px` });
    const sc = el('div', 'mk-term-sc', null, term);
    Object.assign(sc.style, { padding: `${padY}px ${padX}px` });
    // columns and rows from the box (the monospace advance is 0.6 em): long lines wrap at the column like a terminal
    const cols = Math.max(12, Math.floor((bw - padX * 2) / (fs * 0.602)));
    const cap = Math.max(2, Math.floor((bh - padY * 2) / lh));
    let rows = 0, scrolled = 0;
    // zsh's prompt; when it would leave less than a third of the row for the command, it shortens like a themed
    // prompt does: the folder only (%1~), then without the host, then the user name cut
    let prompt = o.prompt != null ? String(o.prompt) : `${o.user || 'alex'}@${o.host || 'MacBook-Pro'} ${o.dir || '~'} % `;
    if (o.prompt == null && prompt.length > cols * 0.66) {
      const dir = String(o.dir || '~').replace(/\/+$/, '').split('/').pop() || '~';
      const u = String(o.user || 'alex');
      const tries = [`${u}@${o.host || 'MacBook-Pro'} ${dir} % `, `${u} ${dir} % `, `${dir} % `, '% '];
      prompt = tries.find((p) => p.length <= cols * 0.66) || tries[tries.length - 1];
      if (prompt.length > cols * 0.66) prompt = `${prompt.slice(0, Math.max(2, Math.floor(cols * 0.66) - 3))}% `;
    }
    const T = { el: term, body: sc, cols, cap, lh, fs, caret: null, promptText: prompt };
    const capAfter = Math.max(2, Math.floor((bh - padY) / lh));
    const addRow = (html, t, cls = '') => {
      const r = el('div', `mk-tr ${cls}`, html || '&nbsp;', sc);
      r.style.height = `${lh}px`;
      rows++;
      if (t > 0) tl.set(r, { autoAlpha: 0 }, 0).set(r, { autoAlpha: 1 }, t);
      if (rows - scrolled > (scrolled ? capAfter : cap)) {
        scrolled = rows - capAfter;
        // whole lines, the top padding scrolled away too: no sliver of a row under the window's edge
        tl.set(sc, { y: -scrolled * lh - padY }, Math.max(0, t));
      }
      return r;
    };
    const wrap = (s) => {
      const out = [];
      const str = SOFT(s);
      if (!str.length) return [''];
      for (let i = 0; i < str.length; i += cols) out.push(str.slice(i, i + cols));
      return out;
    };
    // a fresh prompt line at t, with the block caret blinking on it (the previous caret goes away)
    let pending = null;
    const settle = (t) => {
      if (pending) blink(pending.caret, pending.from, t);
      pending = null;
    };
    T.prompt = (t) => {
      settle(t);
      const r = addRow(`<span class="t-acc">${esc(prompt)}</span><span class="mk-tx"></span><i class="mk-caret mk-block"></i>`, t);
      T.row = r;
      T.caret = r.querySelector('.mk-caret');
      pending = { caret: T.caret, from: t };
      return r;
    };
    finishers.push(() => settle(null));
    // the command typed on the current prompt line (pasted when long), Enter; returns the time of Enter
    T.run = (cmd, t, g = {}) => {
      if (!T.row) T.prompt(0);
      settle(t);
      const tx = T.row.querySelector('.mk-tx');
      const c = SOFT(cmd);
      // long commands wrap: the first row holds what fits after the prompt, the rest go on rows below
      const first = Math.max(4, cols - prompt.length);
      const head = c.slice(0, first);
      const paste = g.paste ?? c.length > 46;
      let end;
      if (paste) {
        tl.set(tx, { innerHTML: esc(head) }, t);
        S('shortcut', t);
        end = t + 0.05;
      } else end = typeRun(tx, head, t, { speed: g.speed ?? 0.075, caret: T.caret });
      const rest = c.slice(first);
      for (let i = 0; i < rest.length; i += cols) addRow(esc(rest.slice(i, i + cols)), end);
      const enter = end + num(g.pause, 0.28);
      S('enter', enter);
      tl.set(T.caret, { opacity: 0 }, enter);
      T.caret = null;
      return enter;
    };
    // output lines from t, `gap` apart (bursts: a line {pause: s} waits); returns { end, rows }
    T.print = (lines, t, g = {}) => {
      const gap = num(g.gap, 0.06);
      let tt = t;
      const made = [];
      (lines || []).forEach((ln, i) => {
        const o2 = typeof ln === 'object' && ln ? ln : { text: ln };
        if (o2.pause) tt += o2.pause;
        const cls = o2.cls ?? lineClass(o2.text);
        for (const part of wrap(o2.text)) made.push(addRow(esc(part), tt, cls ? `t-${cls}` : ''));
        if (i < lines.length - 1) tt += gap;
      });
      if (made.length && g.sound !== false) S('tick', t, { gain_db: -8 });
      return { end: tt, rows: made };
    };
    // how far the rows have scrolled up at the end of what is built so far (points), for aiming a camera at a row
    T.scrolled = () => (scrolled ? scrolled * lh + padY : 0);
    T.line = (text, t, cls) => T.print([{ text, cls }], t, { sound: false }).rows;
    // a result row lights up: a bar grows behind it from the left
    T.highlight = (row, t, col = '#3fc56b') => {
      if (!row) return;
      const b = el('i', 'mk-hlb', null, sc);
      Object.assign(b.style, { top: `${num(row.offsetTop, 0)}px`, height: `${lh}px`, background: ctx.rgba(col, 0.16), boxShadow: `inset 3px 0 0 ${col}` });
      sc.insertBefore(b, sc.firstChild);
      tl.set(b, { scaleX: 0, autoAlpha: 0 }, 0).to(b, { scaleX: 1, autoAlpha: 1, duration: 0.35, ease: 'power3.out' }, t);
      tl.set(row, { fontWeight: 700 }, t);
    };
    return T;
  }

  function terminal(d, o = {}) {
    const dk = !o.light;
    const pw = plainWindow(d, { ...o, dark: dk, title: o.title || `${o.user || 'alex'} — -zsh — 80×24` });
    pw.el.style.background = dk ? '#1c1c1e' : '#fff';
    const T = makeTerm(pw.body, { ...o, x: 0, y: 0, w: num(o.w, 480), h: num(o.h, 300) - 28, theme: dk ? 'dk' : 'lt', fontSize: o.fontSize });
    T.win = pw;
    T.el = pw.el;
    if (o.lastLogin !== false) T.line(o.lastLogin || 'Last login: Tue Oct 29 09:41:07 on ttys000', 0);
    T.prompt(0);
    return T;
  }

  // ---------------------------------------------------------------- code editor (our drawing of a common layout)
  const ACT = [
    '<path d="M4 3h7l4 4v11H4z" stroke="currentColor" stroke-width="1.5"/><path d="M8 7h8l4 4v10H8" stroke="currentColor" stroke-width="1.5"/>',
    '<circle cx="10" cy="10" r="6" stroke="currentColor" stroke-width="1.6"/><path d="M14.5 14.5L20 20" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    '<circle cx="6" cy="5" r="2.2" stroke="currentColor" stroke-width="1.5"/><circle cx="6" cy="19" r="2.2" stroke="currentColor" stroke-width="1.5"/><circle cx="18" cy="8" r="2.2" stroke="currentColor" stroke-width="1.5"/><path d="M6 7.2v9.6M18 10.2c0 4-6 3-11 6.6" stroke="currentColor" stroke-width="1.5"/>',
    '<path d="M7 4.5l12 7.5-12 7.5z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
    '<rect x="3" y="3" width="7.5" height="7.5" rx="1" stroke="currentColor" stroke-width="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1" stroke="currentColor" stroke-width="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1" stroke="currentColor" stroke-width="1.5"/><path d="M17.2 3v7.5M13.5 6.7H21" stroke="currentColor" stroke-width="1.5"/>',
  ];
  const fileBadge = (name) => {
    const ext = (String(name).split('.').pop() || '').toLowerCase();
    const map = { js: ['JS', '#e8c547'], ts: ['TS', '#3d8fd6'], tsx: ['TS', '#3d8fd6'], jsx: ['JS', '#e8c547'], py: ['PY', '#5b9bd5'], json: ['{}', '#d6b74a'], md: ['M', '#6bb5ff'], html: ['<>', '#e37933'], css: ['#', '#5aa0e6'], sh: ['$', '#8bc34a'], yml: ['Y', '#c58af9'], env: ['E', '#bbbb55'] };
    const [t, c] = map[ext] || ['•', '#9d9d9d'];
    return `<i style="color:${c}">${esc(t)}</i>`;
  };
  function vscode(d, o = {}) {
    const lt = !!o.light;
    const w = num(o.w, 600), h = num(o.h, 400);
    const pw = frame(d, { ...o, dark: !lt });
    const vs = el('div', `mk-vs${lt ? ' lt' : ''}`, null, pw.win);
    el('div', 'mk-vs-tb', `<div class="mk-tl"><i></i><i></i><i></i></div><div class="mk-vs-cc">${G.search(lt ? '#616161' : '#9d9d9d', 12)}<span>${esc(o.folder || 'project')}</span></div>`, vs);
    const body = el('div', 'mk-vs-body', null, vs);
    const act = el('div', 'mk-vs-act', ACT.map((p, i) => `<span class="${i === 0 ? 'on' : ''}">${SVG(22, 22, '0 0 24 24', p)}</span>`).join(''), body);
    const fs = num(o.fontSize, 12.5), lh = Math.round(fs * 1.5);
    const files = [];
    const showSide = o.side !== false && w >= 420;
    if (!showSide) act.style.display = w >= 360 ? '' : 'none';
    let sideW = 0;
    if (showSide) {
      sideW = clamp(Math.round(w * 0.26), 130, 230);
      const sd = el('div', 'mk-vs-side', `<div class="mk-vs-sh">EXPLORER</div><div class="mk-vs-sec">${SVG(10, 10, '0 0 10 10', '<path d="M2 3.5l3 3 3-3" stroke="currentColor" stroke-width="1.3"/>')}<span>${esc(String(o.folder || 'project').toUpperCase())}</span></div>`, body);
      sd.style.width = `${sideW}px`;
      for (const f of o.files || []) files.push(el('div', `mk-vs-f${f === o.open ? ' on' : ''}`, `${fileBadge(f)}<span>${esc(f)}</span>`, sd));
    }
    const main = el('div', 'mk-vs-main', null, body);
    const tabs = el('div', 'mk-vs-tabs', null, main);
    const open = o.open || (o.files || [])[0] || 'index.js';
    el('div', 'mk-vs-tab on', `${fileBadge(open)}<span>${esc(open)}</span>`, tabs);
    const ed = el('div', 'mk-vs-ed', null, main);
    const code = el('div', 'mk-vs-code mk-mono', null, ed);
    Object.assign(code.style, { fontSize: `${fs}px`, lineHeight: `${lh}px` });
    const lines = (o.code || []).map((ln, i) => {
      const r = el('div', 'mk-vs-l', `<span class="mk-ln" style="width:${Math.round(fs * 3.4)}px;padding-right:${Math.round(fs * 1.6)}px">${i + 1}</span><span>${highlight(ln)}</span>`, code);
      r.style.height = `${lh}px`;
      return r;
    });
    const ph = num(o.panelH, Math.round(h * 0.42));
    let term = null;
    if (o.term !== false) {
      const panel = el('div', 'mk-vs-panel', `<div class="mk-vs-ph"><span>PROBLEMS</span><span>OUTPUT</span><span class="on">TERMINAL</span>${w > 520 ? '<span>PORTS</span>' : ''}</div>`, main);
      panel.style.height = `${ph}px`;
      const mainW = w - (showSide ? sideW : 0) - (w >= 360 ? 44 : 0);
      term = makeTerm(panel, { ...o, x: 0, y: 30, w: mainW, h: ph - 30, theme: lt ? 'vs lt2' : 'vs', padX: 14, padY: 4, fontSize: num(o.termFontSize, fs) });
      term.el.style.position = 'relative';
      term.el.style.top = '0';
      term.el.style.height = `${ph - 30}px`;
      if (o.lastLogin) term.line(o.lastLogin, 0, 'dim');
      term.prompt(0);
    }
    el('div', 'mk-vs-st', `<b>${SVG(12, 12, '0 0 12 12', '<path d="M2 4l3-2.5M2 4l3 2.5M10 8L7 5.5M10 8l-3 2.5" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>')}</b><span>main</span><span style="margin-left:auto">${esc(o.status || 'Ln 1, Col 1')}</span>`, vs);
    const V = { el: pw.win, files, lines, term, code, editor: ed };
    V.highlightLine = (i, t) => {
      if (lines[i]) tl.set(lines[i], { attr: { class: 'mk-vs-l on' } }, t);
    };
    return V;
  }

  // ---------------------------------------------------------------- dialogs, menus, banners, dock
  function dialog(d, o = {}) {
    const dk = o.dark ?? d.dark;
    const sheet = o.sheet && o.sheet.el ? o.sheet.el : o.sheet || null;
    const wrap = sheet ? el('div', 'mk-sheetwrap', null, d.cam) : null;
    const g = el('div', `mk-dlg${dk ? ' dk' : ''}${sheet ? ' mk-sheet' : ''}${o.cls ? ` ${o.cls}` : ''}`, null, wrap || d.cam);
    const bt = o.buttons || ['Cancel', 'OK'];
    const pri = num(o.primary, bt.length - 1);
    const twoShort = !sheet && bt.length === 2 && bt.every((b) => String(b).length <= 12);
    g.innerHTML = `${o.icon !== false ? appIcon(o.icon || 'spark', o.color || '#0a7aff', sheet ? 40 : 56) : ''}<b>${esc(o.title || '')}</b>${o.text ? `<p>${esc(o.text)}</p>` : ''}`;
    // buttons made one by one (not looked up): the template gets real nodes even in the server's run without a browser
    const dbs = el('div', `mk-dbs${twoShort ? ' mk-row' : ''}`, null, g);
    const buttons = bt.map((b, i) => el('span', `mk-btn${i === pri ? ' mk-pri' : ''}`, esc(b), dbs));
    if (o.w) g.style.width = `${o.w}px`;
    let x, y;
    if (sheet) {
      const sw = num(o.w, 320);
      const cl = String(sheet.className || '');
      x = num(sheet.offsetLeft, 0) + (num(sheet.offsetWidth, 0) - sw) / 2;
      y = num(sheet.offsetTop, 0) + num(o.sheetTop, /mk-app|mk-safari/.test(cl) ? 52 : 28);
      Object.assign(wrap.style, { left: `${x - 40}px`, top: `${y}px`, width: `${sw + 80}px`, height: `${Math.max(120, d.H - y)}px` });
      g.style.width = `${sw}px`;
      Object.assign(g.style, { left: '40px', top: '0px' });
    } else {
      const ww = num(o.w, 260);
      x = num(o.x, (d.W - ww) / 2);
      y = num(o.y, d.H * 0.22);
      Object.assign(g.style, { left: `${x}px`, top: `${y}px` });
    }
    const D = { el: g, buttons };
    tl.set(g, { autoAlpha: 0 }, 0);
    D.show = (t) => {
      if (sheet) tl.fromTo(g, { autoAlpha: 1, yPercent: -100 }, { autoAlpha: 1, yPercent: 0, duration: 0.32, ease: 'power3.out', immediateRender: false }, t);
      else tl.fromTo(g, { autoAlpha: 0, scale: 1.08 }, { autoAlpha: 1, scale: 1, duration: 0.24, ease: 'power2.out', immediateRender: false }, t);
      S('pop', t, { gain_db: -3 });
      return t;
    };
    D.hide = (t) => {
      if (sheet) tl.to(g, { yPercent: -100, duration: 0.22, ease: 'power2.in' }, t).set(g, { autoAlpha: 0 }, t + 0.22);
      else tl.to(g, { autoAlpha: 0, scale: 0.96, duration: 0.18, ease: 'power2.in' }, t);
      S('close', t);
    };
    return D;
  }

  function menu(d, o = {}) {
    const dk = o.dark ?? d.dark;
    const m = el('div', `mk-menu${dk ? ' dk' : ''}`, null, d.cam);
    const items = [];
    for (const it of o.items || []) {
      if (it === '-') { el('hr', null, null, m); continue; }
      const [label, key] = String(it).split('|');
      items.push(el('div', 'mk-mr', `<span>${esc(label)}</span><span class="mk-k">${esc(key || '')}</span>`, m));
    }
    Object.assign(m.style, { left: `${num(o.x, 0)}px`, top: `${num(o.y, 0)}px` });
    tl.set(m, { autoAlpha: 0 }, 0);
    const M = { el: m, items };
    M.open = (t) => { tl.set(m, { autoAlpha: 1 }, t); S('menu', t); };
    M.hover = (i, t, until) => {
      if (!items[i]) return;
      tl.set(items[i], { backgroundColor: '#0a7aff', color: '#ffffff' }, t);
      if (until != null) tl.set(items[i], { backgroundColor: 'rgba(0,0,0,0)', color: 'inherit' }, until);
    };
    // the picked item blinks once (macOS does) and the menu fades
    M.pick = (i, t) => {
      if (items[i]) tl.set(items[i], { backgroundColor: 'rgba(0,0,0,0)' }, t).set(items[i], { backgroundColor: '#0a7aff' }, t + 0.07);
      tl.to(m, { autoAlpha: 0, duration: 0.16 }, t + 0.14);
      S('select', t);
      return t + 0.3;
    };
    return M;
  }

  function notify(d, o = {}) {
    const dk = o.dark ?? d.dark;
    const n = el('div', `mk-ntf${dk ? ' dk' : ''}`, `${appIcon(o.icon || 'spark', o.color || '#0a7aff', 38)}<div class="mk-nt"><div class="mk-nh"><b>${esc(o.title || o.app || '')}</b><em>${esc(o.time || 'now')}</em></div><p>${esc(o.text || '')}</p></div>`, d.cam);
    const nw = Math.min(344, d.W - 24);
    Object.assign(n.style, { width: `${nw}px`, left: `${d.W - nw - 10}px`, top: `${num(o.y, 34)}px` });
    // long titles and texts shrink a little to stay whole (two lines of text, like the banner)
    fit(n.querySelector('.mk-nh b'), 0.8);
    fit(n.querySelector('p'), 0.8);
    tl.set(n, { autoAlpha: 0 }, 0);
    const N = { el: n };
    N.show = (t, hold) => {
      tl.fromTo(n, { autoAlpha: 1, x: nw + 30 }, { x: 0, duration: 0.5, ease: 'power3.out', immediateRender: false }, t);
      S('notify', t + 0.05);
      if (hold != null) tl.to(n, { x: nw + 30, duration: 0.4, ease: 'power2.in' }, t + 0.5 + hold).set(n, { autoAlpha: 0 }, t + 0.9 + hold);
      return t + 0.5;
    };
    return N;
  }

  function dock(d, o = {}) {
    const size = num(o.size, 46);
    const k = el('div', `mk-dock${(o.dark ?? d.dark) ? ' dk' : ''}`, null, d.cam);
    const icons = (o.apps || []).map((a, i) => el('span', 'mk-dk', `${appIcon(a.icon, a.color, size)}<u style="opacity:${i === o.active || a.running ? 1 : 0}"></u>`, k));
    const dw = (o.apps || []).length * (size + 6) + 6;
    Object.assign(k.style, { left: `${(d.W - dw) / 2}px`, top: `${d.H - size - 17}px` });
    return {
      el: k, icons,
      // a launch: the icon bounces and its running dot comes on
      bounce: (i, t) => {
        if (!icons[i]) return;
        tl.to(icons[i], { y: -size * 0.45, duration: 0.22, ease: 'power2.out', yoyo: true, repeat: 3 }, t);
        tl.set(icons[i].querySelector('u'), { opacity: 1 }, t + 0.2);
      },
    };
  }

  // ---------------------------------------------------------------- motion
  // a caret that blinks (0.53 s) from t0 to t1 (null: to the end), solid while typing
  function blink(caret, t0, t1) {
    if (!caret) return;
    const end = t1 == null ? ctx.dur : t1;
    tl.set(caret, { opacity: 0 }, 0);
    let on = true;
    for (let t = t0; t < end - 0.01; t += 0.53, on = !on) tl.set(caret, { opacity: on ? 1 : 0 }, t);
    if (t1 != null) tl.set(caret, { opacity: 0 }, t1);
  }
  // per-character sets with a human rhythm; returns the time the last character lands
  function typeRun(tx, text, t, g = {}) {
    const chars = [...SOFT(text)];
    const n = chars.length;
    const speed = num(g.speed, n > 28 ? 0.034 : n > 12 ? 0.05 : 0.075);
    let tt = t;
    const pre = SOFT(g.prefix);
    chars.forEach((c, i) => {
      if (i) tt += speed * (0.72 + 0.56 * Math.abs(Math.sin(i * 2.17 + n * 0.7))) + (chars[i - 1] === ' ' ? speed * 0.5 : 0);
      tl.set(tx, { innerHTML: esc(pre + chars.slice(0, i + 1).join('')) }, tt);
    });
    if (g.caret) {
      tl.set(g.caret, { opacity: 1 }, t - 0.01);
    }
    if (n && g.sound !== false) S('typing', t, { dur: Math.max(0.12, tt - t + 0.06) });
    return tt;
  }
  // type into a node: builds the text + caret inside it (a .mk-field keeps the end in view as text grows)
  function type(node, text, t, g = {}) {
    let tx = node.querySelector && node.querySelector('.mk-tx');
    let caret = node.querySelector && node.querySelector('.mk-caret');
    if (!tx || !tx.nodeType) {
      node.innerHTML = '';
      const fi = node.classList && node.classList.contains('mk-field') ? el('span', 'mk-fi', null, node) : node;
      tx = el('span', 'mk-tx', null, fi);
      caret = el('i', 'mk-caret', null, fi);
    }
    const focus = num(g.focus, t - 0.25);
    if (g.replace) {
      // the old text shows selected from the focus click, the first key replaces it
      tl.set(tx, { innerHTML: esc(g.replace) }, 0).set(tx, { backgroundColor: '#b3d7ff' }, focus).set(tx, { backgroundColor: 'rgba(0,0,0,0)' }, t - 0.005);
    } else tl.set(tx, { innerHTML: '' }, 0);
    // caret: blinking from the focus to the first key, solid while typing, blinking after until `until`
    blink(caret, focus, t);
    let end;
    if (g.paste) {
      tl.set(tx, { innerHTML: esc(text) }, t);
      S('shortcut', t);
      end = t + 0.04;
    } else end = typeRun(tx, text, t, { speed: g.speed, sound: g.sound });
    tl.set(caret, { opacity: 1 }, t);
    if (g.until !== null) blink(caret, end + 0.3, g.until);
    // macOS hides the pointer while you type; the next move shows it again
    const cur = g.cursor === false ? null : g.cursor || (ctx.__macCursor || null);
    if (cur && cur.el && g.hideCursor !== false) cur.hide(t, 0.12);
    return end;
  }

  function cursor(d, o = {}) {
    const size = num(o.size, 1.15);
    const c = el('div', 'mk-cur', null, d.cam);
    const cs = el('div', 'mk-cs', null, c);
    const rip = el('i', 'mk-rip', null, cs);
    const shapes = {};
    for (const [k, s] of Object.entries(CUR)) {
      const n = el('span', null, SVG(s.w * size, s.h * size, `0 0 ${s.w} ${s.h}`, s.body), cs);
      const svg = n.firstChild || n;
      Object.assign(n.style, { position: 'absolute', left: `${-s.x * size}px`, top: `${-s.y * size}px`, display: k === 'arrow' ? 'block' : 'none' });
      if (svg && svg.style) svg.style.position = 'static';
      shapes[k] = n;
    }
    let tag = null, tagW = 0, tagH = 0;
    if (o.name) {
      tag = el('span', 'mk-tag', esc(o.name), cs);
      tag.style.background = o.color || '#0a7aff';
      tag.style.color = on(o.color || '#0a7aff');
      tagW = num(tag.offsetWidth, 0);
      tagH = num(tag.offsetHeight, 0);
    }
    // the name tag sits below right of the pointer, and flips to the left / above near the screen's edges so it
    // never leaves the screen (set at the start of each move, for where the pointer is going)
    let side = '';
    const tagAt = (px, py, t) => {
      if (!tag) return;
      const left = px + 15 * size + tagW > d.W - 6, up = py + 20 * size + tagH > d.H - 6;
      const k = `${left}${up}`;
      if (k === side) return;
      side = k;
      tl.set(tag, { left: left ? -(tagW + 6 * size) : 15 * size, top: up ? -(tagH + 4 * size) : 20 * size }, t);
    };
    let x = num(o.x, d.W * 0.6), y = num(o.y, d.H * 0.6), cur = 'arrow', hidden = false;
    gsap.set(c, { x, y });
    tl.set(c, { x, y, autoAlpha: o.visible === false ? 0 : 1 }, 0);
    tagAt(x, y, 0);
    if (o.visible === false && o.from != null) tl.to(c, { autoAlpha: 1, duration: 0.2 }, o.from);
    const C = { el: c, d };
    C.pos = () => ({ x, y });
    C.shape = (name, t) => {
      if (name === cur || !shapes[name]) return;
      tl.set(shapes[cur], { display: 'none' }, t).set(shapes[name], { display: 'block' }, t);
      cur = name;
    };
    C.hide = (t, dur = 0.15) => { if (!hidden) { tl.to(c, { autoAlpha: 0, duration: dur }, t); hidden = true; } };
    C.show = (t, dur = 0.12) => { if (hidden) { tl.to(c, { autoAlpha: 1, duration: dur }, t); hidden = false; } };
    // a natural move: x and y on slightly different eases make a soft arc; returns the arrival time
    C.moveTo = (tx, ty, t, dur) => {
      const dist = Math.hypot(tx - x, ty - y);
      const D = num(dur, clamp(0.38 + dist / 900, 0.38, 0.95));
      C.show(t);
      if (dist < 0.5) return t;
      tagAt(tx, ty, t + D * 0.5);
      const bow = (tx - x) * (ty - y) >= 0 ? 'power2.inOut' : 'power3.inOut';
      tl.to(c, { x: tx, duration: D, ease: 'power3.inOut' }, t);
      tl.to(c, { y: ty, duration: D, ease: bow === 'power2.inOut' ? 'sine.inOut' : 'power2.inOut' }, t);
      x = tx; y = ty;
      return t + D;
    };
    C.click = (t, g = {}) => {
      const sq = 0.82;
      tl.to(cs, { scale: sq, duration: 0.06, ease: 'power2.out' }, t).to(cs, { scale: 1, duration: 0.14, ease: 'power2.out' }, t + 0.06);
      if (g.ripple !== false) tl.fromTo(rip, { scale: 0.3, opacity: 0.9 }, { scale: 1.25, opacity: 0, duration: 0.42, ease: 'power2.out', immediateRender: false }, t);
      if (g.double) {
        tl.to(cs, { scale: sq, duration: 0.05 }, t + 0.16).to(cs, { scale: 1, duration: 0.12 }, t + 0.21);
      }
      if (g.sound !== false) S(g.double ? 'double_click' : g.right ? 'right_click' : 'click', t);
      return t;
    };
    // move to a node (or {x, y}) and click it AT time t; the move starts so it lands ~0.15 s before
    C.clickAt = (target, t, g = {}) => {
      const p = d.pt(target, num(g.ax, 0.5), num(g.ay, 0.5));
      const px = p.x + num(g.dx, 0), py = p.y + num(g.dy, 0);
      const dist = Math.hypot(px - x, py - y);
      const D = num(g.dur, clamp(0.38 + dist / 900, 0.38, 0.95));
      const settle = num(g.settle, 0.15);
      const t0 = Math.max(0, t - settle - D);
      C.moveTo(px, py, t0, Math.min(D, Math.max(0.2, t - settle - t0)));
      if (g.shape) C.shape(g.shape, t0 + D * 0.7);
      else if (cur !== 'arrow') C.shape('arrow', t0);
      if (g.click !== false) C.click(t, g);
      return t;
    };
    C.hoverTo = (target, t, g = {}) => {
      const p = d.pt(target, num(g.ax, 0.5), num(g.ay, 0.5));
      const end = C.moveTo(p.x + num(g.dx, 0), p.y + num(g.dy, 0), t, g.dur);
      if (g.shape) C.shape(g.shape, end - 0.1);
      return end;
    };
    ctx.__macCursor = C;
    d.cursorObj = C;
    return C;
  }

  function scroll(node, dy, t, dur = 0.7) {
    const y0 = num(node.__mkY, 0), y1 = y0 - dy;
    node.__mkY = y1;
    tl.to(node, { y: y1, duration: dur, ease: 'power2.inOut' }, t);
    S('scroll', t);
    return t + dur;
  }
  function open(win, t, g = {}) {
    const w = win && win.el ? win.el : win;
    tl.set(w, { autoAlpha: 0 }, 0);
    tl.fromTo(w, { autoAlpha: 0, scale: num(g.from, 0.9), y: 10 }, { autoAlpha: 1, scale: 1, y: 0, duration: num(g.dur, 0.34), ease: 'power3.out', immediateRender: false }, t);
    if (g.sound !== false) S('reveal', t, { gain_db: -4 });
    return t + num(g.dur, 0.34);
  }
  function close(win, t, g = {}) {
    const w = win && win.el ? win.el : win;
    tl.to(w, { autoAlpha: 0, scale: 0.92, duration: num(g.dur, 0.2), ease: 'power2.in' }, t);
    S('close', t);
    return t + num(g.dur, 0.2);
  }
  function press(node, t) {
    tl.to(node, { scale: 0.96, filter: 'brightness(0.86)', duration: 0.06, ease: 'power2.out' }, t).to(node, { scale: 1, filter: 'brightness(1)', duration: 0.16, ease: 'power2.out' }, t + 0.07);
    return t + 0.23;
  }
  function select(node, t, cls = 'mk-sel') {
    tl.set(node, { attr: { class: `${node.className || ''} ${cls}`.trim() } }, t);
    S('select', t);
  }
  // shrink a text box's font size until its text fits its box (build time; widths and heights are measured); the
  // runtime's fit when there is one (it ends with an ellipsis when the smallest size still does not fit)
  function fit(node, minScale = 0.6) {
    if (ctx.fit) return ctx.fit(node, minScale);
    if (!node || !node.style) return 1;
    const base = parseFloat(getComputedStyle(node).fontSize) || 0;
    if (!base) return 1;
    let k = 1;
    for (let i = 0; i < 24 && k > minScale && (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1); i++) {
      k *= 0.94;
      node.style.fontSize = `${base * k}px`;
    }
    return k;
  }

  return {
    finish: () => finishers.splice(0).forEach((f) => f()),
    desktop, window: plainWindow, safari, appWindow, finder, vscode, terminal, dialog, menu, notify, dock,
    cursor, type, scroll, open, close, press, select, fit, blink, icon: appIcon, paint, glyph: G, highlight, shade,
  };
});
