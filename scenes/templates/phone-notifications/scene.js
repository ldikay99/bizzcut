// phone-notifications: orders, leads and payments arrive on the lock screen one after another, the newest on top,
// the older ones folding into a stack, a counter widget under the time climbing with each one.
({ root, tl, el, P, C, A, S, parts }) => {
  const kit = parts.phone;
  const bar = (s) => String(s).split('|').map((x) => x.trim());
  const lead = (s) => { const m = /^([a-z][a-z0-9]{1,7}):\s*(.*)$/.exec(String(s)); return m ? [m[1], m[2]] : [null, String(s)]; };
  el('div', 'pnt-glow', null, root);
  const phone = kit.create({ x: 250, y: 104, width: 580, finish: P.finish, time: P.clock, carrier: P.carrier, wallpaper: P.wallpaper, tint: C.accent });
  const from = Math.round(P.counter_from);
  const lock = phone.lock({ date: P.date, time: P.clock, widget: { icon: P.counter_icon || 'bell', value: String(from), label: P.counter_label } });

  // beat 0: the lock screen and its counter, visible from the first frame
  tl.fromTo(phone.wrap, { y: 46, rotation: -1.2 }, { y: 0, rotation: 0, duration: 1.1, ease: 'power3.out' }, 0);
  phone.sheen(A(0, 0.1), 1.5);

  // beats 1-2: the arrivals speed up a little (the gaps shrink), each one a notification sound and a counter step
  const n = P.items.length, t0 = A(1, 0.7), t1 = A(2, 5.6);
  const times = P.items.map((_, i) => t0 + (t1 - t0) * Math.pow(n > 1 ? i / (n - 1) : 0, 0.85));
  P.items.forEach((s, i) => {
    const [g, rest] = lead(s);
    const [app, title, body] = bar(rest);
    // after the third, the sounds get quieter: the eye follows the counter
    lock.push({ icon: g || 'bell', title: app, subtitle: body !== undefined ? title : '', body: body !== undefined ? body : title, time: P.now }, times[i], { gain: i < 3 ? 0 : -4 - Math.min(6, i) });
  });
  lock.count(P.items.map((_, i) => String(from + i + 1)), times.map((t) => t + 0.12));

  // beat 3: the counter pulses (the payoff)
  if (lock.widget) {
    const tp = A(3, 6.5);
    tl.fromTo(lock.widget, { scale: 1 }, { scale: 1.1, duration: 0.22, ease: 'power2.out', yoyo: true, repeat: 1, immediateRender: false }, tp);
    tl.fromTo(lock.widget, { backgroundColor: 'rgba(255,255,255,0.16)' }, { backgroundColor: 'rgba(255,255,255,0.32)', duration: 0.22, yoyo: true, repeat: 1, immediateRender: false }, tp);
  }
  S('success', A(3, 6.5));
  phone.commit();
}
