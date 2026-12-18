({ tl, P, A, T, S, W, H, dur, parts }) => {
  // the app opens from the dock, a command is typed and run, the output streams, the success line lights up
  const mac = parts.mac;
  const wide = W > H;
  const B = [0.0, 1.05, 2.8, 5.0];
  const K = Math.min(1, T(1));
  const at = (i, off) => A(i, B[i] + off * K);
  const code = P.app === 'code';
  const light = P.theme === 'light';
  const name = String(P.app_name || '').trim() || (code ? 'Code' : 'Terminal');
  const menus = P.menus.length ? P.menus : code ? ['File', 'Edit', 'Selection', 'View', 'Go', 'Run', 'Terminal'] : ['Shell', 'Edit', 'View', 'Window', 'Help'];
  const d = mac.desktop({
    // 9:16: the desktop ends at y 1230 so the dock (the first click) stays clear of the Reels / Shorts bottom bars
    // (y 1248+) and of the caption band
    ...(wide ? { x: 150, y: 50, w: 1620, h: 810, scale: 1.25 } : { x: 40, y: 150, w: 1000, h: 1080, scale: 1.6 }),
    dark: !light, wallpaper: P.wallpaper, app: 'Finder', clock: P.clock, menus: ['File', 'Edit', 'View', 'Go', 'Window', 'Help'].slice(0, wide ? 6 : 4),
  });
  const appIdx = 4;
  const dk = mac.dock(d, {
    apps: [{ icon: 'web', color: '#2d8cff' }, { icon: 'mail', color: '#3d8bfd' }, { icon: 'cal', color: '#ef5350' }, { icon: 'doc', color: '#f4a62a' },
      code ? { icon: '{}', color: '#2f6fd6' } : { icon: 'term' }, { icon: 'gear', color: '#8e8e93' }],
    size: wide ? 42 : 40,
  });
  const dockTop = d.H - (wide ? 42 : 40) - 17;
  const user = { user: P.user, host: P.host, dir: P.dir };
  let term, win;
  if (code) {
    const box = wide ? { x: 150, y: 34, w: 860, h: dockTop - 44 } : { x: 10, y: 32, w: d.W - 20, h: dockTop - 40 };
    const v = mac.vscode(d, { ...box, ...user, light, folder: P.folder, files: P.files, open: P.file, code: P.code, fontSize: wide ? 12.5 : 14, termFontSize: wide ? 12.5 : 14, panelH: Math.round(box.h * (wide ? 0.42 : 0.44)), z: 30 });
    term = v.term;
    win = v.el;
  } else {
    const box = wide ? { x: 230, y: 40, w: 720, h: dockTop - 60 } : { x: 14, y: 40, w: d.W - 28, h: Math.min(dockTop - 52, 470) };
    term = mac.terminal(d, { ...box, ...user, light, fontSize: wide ? 13 : 15.5, lastLogin: String(P.last_login).trim() ? P.last_login : false, z: 30 });
    win = term.el;
  }
  const cur = mac.cursor(d, { x: d.W * 0.72, y: d.H * 0.42, name: P.cursor_name || null, color: '#0a7aff' });

  // beat 0: the dock icon is clicked, it bounces, the window zooms open and the menu bar switches to the app
  const tDock = at(0, 0.45);
  cur.clickAt(dk.icons[appIdx], tDock, { ay: 0.45 });
  dk.bounce(appIdx, tDock + 0.05);
  const tOpen = tDock + 0.3 * K + 0.12;
  mac.open(win, tOpen, { from: 0.86 });
  d.setApp(tOpen, name, wide ? menus : menus.slice(0, 4));

  // beat 1: (the editor: a click into its terminal first) the command is typed at the prompt
  const cmd = String(P.command);
  // short commands start later so that Enter lands on beat 2; long ones use the whole beat (or are pasted)
  const t1 = at(1, code ? 0.45 : 0.05);
  const tType = Math.max(t1, at(2, 0) - 0.3 - Math.min(0.075, Math.max(0.03, (at(2, 0) - 0.3 - t1) / Math.max(1, cmd.length))) * cmd.length * 1.05);
  if (code) cur.clickAt(term.el, Math.max(tOpen + 0.45, at(1, 0.15)), { ax: 0.55, ay: 0.4, shape: 'ibeam' });
  else cur.moveTo(d.W * 0.86, d.H * 0.78, at(0, 1.0) > tOpen + 0.3 ? at(0, 1.0) : tOpen + 0.3, 0.6);
  cur.hide(tType, 0.12);
  const room = Math.max(0.3, at(2, 0) - 0.3 - tType);
  const speed = room / Math.max(1, cmd.length);
  const enter = term.run(cmd, tType, { speed: Math.min(0.075, speed), paste: cmd.length > 46 || speed < 0.022, pause: Math.max(0.12, Math.min(0.28, at(2, 0) - tType - Math.min(0.075, speed) * cmd.length)) });

  // beat 2: the output streams by lines, a short wait where real work happens
  const out = P.output;
  const span = Math.max(0.4, at(3, 0) - 0.2 - (enter + 0.25));
  // the lines keep coming through the wait (a long take does not print everything and then hold still)
  const gap = Math.min(0.45, span / Math.max(1, out.length));
  term.print(out, enter + 0.25, { gap });

  // beat 3: the success line lights up, the camera leans in on it, a new prompt blinks
  const tOk = at(3, 0);
  const row = term.print([{ text: P.success, cls: 'ok' }], tOk, { sound: false }).rows[0];
  term.highlight(row, tOk + 0.05);
  S('success', tOk + 0.05);
  term.prompt(tOk + 0.45);
  const p = d.pt(row, 0.3, 0.5);
  d.zoom(Math.max(enter + 0.3, tOk - 0.25), wide ? 1.3 : 1.28, p.x, p.y - term.scrolled() + 30, 0.8);
  if (String(P.notify_title).trim()) {
    const n = mac.notify(d, { title: P.notify_title, text: P.notify_text, icon: code ? '{}' : 'term', color: '#2f6fd6' });
    d.unzoom(Math.min(at(3, 0.9), dur - 1.9), 0.6);
    n.show(Math.min(at(3, 1.3), dur - 1.3));
  }
}
