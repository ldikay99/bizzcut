// phone-approval: the lock screen asks for approval - the notification arrives, a long press opens its actions,
// approve is tapped, the notification confirms in green and the Dynamic Island shows the action running.
({ root, tl, el, P, C, A, S, parts }) => {
  const kit = parts.phone;
  const bar = (s) => String(s).split('|').map((x) => x.trim());
  const lead = (s) => { const m = /^([a-z][a-z0-9]{1,7}):\s*(.*)$/.exec(String(s)); return m ? [m[1], m[2]] : [null, String(s)]; };
  el('div', 'pap-glow', null, root);
  const phone = kit.create({ x: 250, y: 104, width: 580, finish: P.finish, time: P.clock, carrier: P.carrier, wallpaper: P.wallpaper, tint: C.accent });
  const lock = phone.lock({ date: P.date, time: P.clock });

  // beat 0: the lock screen, visible from the first frame, with what was already there
  tl.fromTo(phone.wrap, { y: 46, rotation: -1.2 }, { y: 0, rotation: 0, duration: 1.1, ease: 'power3.out' }, 0);
  phone.sheen(A(0, 0.1), 1.5);
  P.earlier.forEach((s) => {
    const [g, rest] = lead(s);
    const [title, body, time] = bar(rest);
    lock.push({ icon: g || 'bell', title, body, time: time || '' }, 0, { sound: false });
  });

  // beat 1: the approval notification arrives on top
  const card = lock.push({ icon: 'spark', colors: [C.accent, C.accentDeep], title: P.app_name, subtitle: P.title, body: P.body, time: P.now }, A(1, 0.8));

  // beat 2: a long press (the touch holds), the notification opens with its actions
  const tp = A(2, 2.0);
  phone.tap(card, tp, { hold: 0.42, gain: -6, press: false });
  tl.fromTo(card, { scale: 1 }, { scale: 0.97, duration: 0.4, ease: 'power1.out', immediateRender: false }, tp);
  const x = lock.expand(card, tp + 0.4, [[P.approve, 'checkc'], [P.decline, 'x', true]]);

  // beat 3: approve is tapped, the row lights, the expanded view closes
  const ta = A(3, 3.6);
  phone.tap(x.rows[0], ta, { press: false });
  if (x.rows[0]) tl.set(x.rows[0], { backgroundColor: 'rgba(60,60,67,.14)' }, ta).set(x.rows[0], { backgroundColor: 'rgba(0,0,0,0)' }, ta + 0.2);
  x.close(ta + 0.22);
  tl.fromTo(card, { scale: 0.97 }, { scale: 1, duration: 0.3, ease: 'back.out(2)', immediateRender: false }, ta + 0.3);

  // beat 4: the notification confirms (the payoff), the island shows the action running
  lock.confirm(card, P.approved, A(4, 4.3), { sound: 'success' });
  if (P.done) phone.island(A(4, 4.6), { glyph: 'up', color: C.accent, text: P.done, hold: Infinity });
  phone.commit();
}
