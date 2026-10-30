({ el, esc, P, C, A, T, S, tl, W, H, dur, parts }) => {
  // a native app window: a section picked, the action pressed, a permission sheet allowed, rows done, a banner
  const mac = parts.mac;
  const wide = W > H;
  const B = [0.0, 2.2, 4.0, 6.0];
  const K = Math.min(1, T(1));
  const at = (i, off) => A(i, B[i] + off * K);
  const dark = P.theme === 'dark';
  const acc = C.accent;
  const d = mac.desktop({
    ...(wide ? { x: 150, y: 50, w: 1620, h: 810, scale: 1.25 } : { x: 40, y: 150, w: 1000, h: 1130, scale: 1.7 }),
    dark, wallpaper: P.wallpaper, app: P.app_name, clock: P.clock, menus: wide ? P.menus : P.menus.slice(0, 4),
  });
  if (wide) mac.dock(d, { apps: [{ icon: 'web', color: '#2d8cff' }, { icon: 'mail', color: '#3d8bfd' }, { icon: 'cal', color: '#ef5350' }, { icon: P.app_icon, color: acc, running: true }, { icon: 'doc', color: '#f4a62a' }, { icon: 'gear', color: '#8e8e93' }], size: 42 });
  const secs = P.sections.map((s) => {
    const i = s.indexOf(':');
    return i > 0 && i < 9 ? { icon: s.slice(0, i), label: s.slice(i + 1) } : { icon: 'doc', label: s };
  });
  const pick = Math.max(0, Math.min(secs.length - 1, Math.round(P.pick)));
  const first = pick === 0 ? 1 : 0;
  const box = wide ? { x: 190, y: 40, w: 880, h: d.H - 118 } : { x: 12, y: 34, w: d.W - 24, h: Math.min(d.H - 60, 560) };
  const aw = mac.appWindow(d, {
    ...box, title: secs[first].label, sideW: wide ? 200 : 158, selected: first,
    side: [{ header: P.side_header }, ...secs.map((s) => ({ label: s.label, icon: s.icon, color: acc }))], tools: ['search'],
  });
  const tools = aw.toolbar.querySelector('.mk-tools');
  const act = el('span', 'mk-btn mk-pri aw-act', esc(P.action), tools);
  act.style.background = `linear-gradient(${mac.shade(acc, 0.12)}, ${acc})`;
  mac.fit(aw.titleEl, 0.7);

  // the first section is empty; the picked one has the list
  const empty = el('div', 'aw-empty', `<span>${parts.mac.icon(secs[first].icon, '#a7a7ad', 46)}</span>`, aw.body);
  const list = el('div', 'aw-list', null, aw.body);
  const AV = ['#e0565b', '#3d8bfd', '#34a853', '#f4a62a', '#8e5cf7'];
  const rows = P.rows.map((r, i) => {
    const [name, detail] = String(r).split('|');
    const ini = String(name || '?').trim().split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();
    return el('div', 'aw-row', `<span class="aw-av" style="background:${AV[i % AV.length]}">${esc(ini)}</span><span class="aw-tx"><b>${esc(name || '')}</b><em>${esc(detail || '')}</em></span>
      <span class="aw-pill"><span class="aw-p0">${esc(P.pending)}</span><span class="aw-p1"><svg width="11" height="11" viewBox="0 0 12 12" fill="none"><path d="M2.5 6.3l2.2 2.2L9.6 3.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>${esc(P.done)}</span></span>`, list);
  });
  for (const r of rows) {
    mac.fit(r.querySelector('b'), 0.72);
    mac.fit(r.querySelector('em'), 0.72);
  }
  const cur = mac.cursor(d, { x: d.W * 0.6, y: d.H * 0.8, name: P.cursor_name || null, color: acc });

  // beat 0: the section is picked: the highlight jumps, the title switches, the rows come in
  const tPick = at(0, 0.9);
  cur.clickAt(aw.rows[pick], tPick, { ax: 0.35 });
  aw.select(pick, tPick + 0.02);
  tl.set(aw.titleEl, { innerHTML: esc(secs[pick].label) }, tPick + 0.02);
  tl.set(empty, { autoAlpha: 0 }, tPick + 0.02);
  rows.forEach((r, i) => {
    tl.set(r, { autoAlpha: 0 }, 0).fromTo(r, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.28, ease: 'power2.out', immediateRender: false }, tPick + 0.08 + i * 0.06);
  });

  // beat 1: the action is pressed, the permission sheet slides down from under the toolbar
  const tAct = at(1, 0.3);
  cur.clickAt(act, tAct, { ay: 0.55 });
  mac.press(act, tAct);
  const sw = Math.min(wide ? 360 : 330, box.w - 70);
  const sheet = mac.dialog(d, { sheet: aw, w: sw, title: P.sheet_title, text: P.sheet_text, icon: P.app_icon, color: acc, buttons: [P.deny, P.allow], primary: 1, cls: 'aw-sheet' });
  sheet.buttons[1].style.background = `linear-gradient(${mac.shade(acc, 0.12)}, ${acc})`;
  sheet.show(tAct + 0.12);
  tl.to(list, { opacity: 0.55, duration: 0.25 }, tAct + 0.12);

  // beat 2: Allow; the sheet goes, each row is marked done
  const tAllow = at(2, 0.2);
  cur.clickAt(sheet.buttons[1], tAllow, { ay: 0.55 });
  mac.press(sheet.buttons[1], tAllow);
  sheet.hide(tAllow + 0.12);
  tl.to(list, { opacity: 1, duration: 0.25 }, tAllow + 0.2);
  const rest = d.pt(aw.el, 0.9, 0.93);
  cur.moveTo(rest.x, rest.y, tAllow + 0.35, 0.6);
  const step = Math.min(0.32, Math.max(0.12, (at(3, 0) - 0.15 - (tAllow + 0.45)) / Math.max(1, rows.length)));
  rows.forEach((r, i) => {
    const t = tAllow + 0.45 + i * step;
    const p0 = r.querySelector('.aw-p0'), p1 = r.querySelector('.aw-p1'), pill = r.querySelector('.aw-pill');
    tl.set(p1, { autoAlpha: 0 }, 0).set(p0, { autoAlpha: 0 }, t).set(p1, { autoAlpha: 1 }, t);
    tl.set(pill, { attr: { class: 'aw-pill on' } }, t);
    tl.fromTo(pill, { scale: 0.86 }, { scale: 1, duration: 0.3, ease: 'back.out(2.4)', immediateRender: false }, t);
    S(i ? 'tick' : 'check', t, i ? { gain_db: -4 } : undefined);
  });

  // beat 3: the banner confirms it
  const tOk = at(3, 0);
  S('success', tOk + 0.1);
  if (String(P.notify_text).trim()) {
    const n = mac.notify(d, { title: String(P.notify_title).trim() || P.app_name, text: P.notify_text, icon: P.app_icon, color: acc, time: P.notify_time });
    n.show(Math.min(tOk + 0.35, dur - 1.3));
  }
}
