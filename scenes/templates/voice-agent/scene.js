({ root, tl, el, icon, esc, P, C, A, S, gsap, readable, textOn, mix }) => {
  const NUMS = P.numbers;
  // the accent as text on the dark cards (a dark brand accent is lifted until it reads), and the ringing label on a call
  const accInk = readable(C.accentSoft, [C.bg2, C.bg3]);
  root.style.setProperty('--va-acc-ink', accInk);
  root.style.setProperty('--va-ring-ink', readable(C.accentSoft, [C.bubbleIn, C.bg3]));
  const count = el('div', 'chip count', `<span class="ico" style="width:30px;height:30px">${icon('phone', accInk)}</span>${esc(P.counter)} <b class="cn" style="color:${accInk}">0</b>`, root);
  gsap.set(count, { xPercent: -50, yPercent: -50 });
  const step = Math.min(128, 768 / NUMS.length);
  const calls = NUMS.map((n, i) => {
    const c = el('div', 'call', `<div class="ph"><span class="ico">${icon('phone', '#fff')}</span></div>
      <div><div class="n">${esc(n)}</div><div class="s">${esc(P.incoming)}</div></div><div class="ring">${esc(P.ringing)}</div>`, root);
    c.style.top = (300 + i * step) + 'px'; return c;
  });
  // beat 0: calls come in one after the other, each ringing; the counter climbs (a set per number: no onUpdate)
  tl.fromTo(count, { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.35 }, A(0, 0.0));
  const cn = count.querySelector('.cn');
  const gap = Math.min(0.3, 1.8 / NUMS.length);
  NUMS.forEach((_, i) => {
    tl.set(cn, { innerHTML: String(i + 1) }, A(0, 0.2 + i * gap)); // silent: each call's ring carries the count
  });
  calls.forEach((c, i) => {
    const t = A(0, 0.15 + i * gap);
    tl.set(c, { autoAlpha: 0 }, 0).fromTo(c, { autoAlpha: 0, y: -60, scale: 0.95 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.38, ease: 'back.out(1.5)', immediateRender: false }, t);
    tl.fromTo(c.querySelector('.ph .ico'), { rotation: -14 }, { rotation: 14, duration: 0.08, repeat: 9, yoyo: true, ease: 'none' }, t + 0.2);
    S('call_ring', t + 0.2);
  });
  // beat 1: the calls fold away, the agent appears
  // the mic on the disc: white, or a dark ink on a light accent's disc
  const agent = el('div', 'agent', `<div class="bars"></div><div class="disc"><span class="ico">${icon('mic', textOn(mix(C.accentDeep, C.bg1, 0.3), 3), 1.6)}</span></div>`, root);
  const bars = agent.querySelector('.bars'), NB = 40;
  // each bar hangs on an arm that rotates around the disc centre (rotate the arm, not the bar: the bar's own origin
  // would spin it in place); the bar grows outwards from the disc edge
  for (let i = 0; i < NB; i++) {
    const arm = el('div', 'arm', null, bars); Object.assign(arm.style, { position: 'absolute', left: '50%', top: '50%', width: '0', height: '0' });
    gsap.set(arm, { rotation: (360 / NB) * i });
    const b = el('i', null, null, arm); Object.assign(b.style, { left: '-4px', top: '150px' });
  }
  const lab = el('div', 'alabel', `<div class="t">${esc(P.agent)}</div><div class="s"><span class="dot"></span>${esc(P.status)}</div>`, root);
  gsap.set(lab, { xPercent: -50 });
  const say = el('div', 'say', `<div class="who">${esc(P.say_who)}</div>${esc(P.say)}`, root);
  tl.to(calls, { scale: 0.82, autoAlpha: 0, y: (i) => -40 - i * 10, duration: 0.5, ease: 'power2.in', stagger: 0.04 }, A(1, 2.1));
  tl.to(count, { autoAlpha: 0, duration: 0.3 }, A(1, 2.2));
  // the calls folding away are silent: the agent's disc carries the beat
  tl.set(agent, { autoAlpha: 0 }, 0).fromTo(agent, { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.7, ease: 'back.out(1.6)', immediateRender: false }, A(1, 2.35));
  S('reveal', A(1, 2.35));
  tl.set(lab, { autoAlpha: 0 }, 0).fromTo(lab, { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.4, immediateRender: false }, A(1, 2.7));
  // the voice wave: fixed pseudo-random heights (a formula of the bar and the step: the same in every render)
  const waveEnd = A(2, 5.3);
  [...bars.querySelectorAll('i')].forEach((b, i) => {
    for (let j = 0, t = A(1, 2.5); t < waveEnd; j++, t += 0.2) {
      const h = 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + j * 2.3) * Math.cos(i * 0.6 + j));
      tl.to(b, { scaleY: 0.6 + h * 1.9, duration: 0.2, ease: 'sine.inOut' }, t + (i % 5) * 0.012);
    }
  });
  // beat 2: what the agent says, and the first calls come back answered
  tl.set(say, { autoAlpha: 0 }, 0).fromTo(say, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.4, immediateRender: false }, A(2, 3.75));
  S('message_in', A(2, 3.75));
  NUMS.slice(0, 3).forEach((n, i) => {
    const d = el('div', 'call', `<div class="ph" style="background:var(--ok);width:54px;height:54px"><span class="ico">${icon('check', '#0d3a22', 3)}</span></div>
      <div class="n" style="font-size:26px">${esc(n)}</div><div style="margin-left:auto;color:var(--ok);font-weight:600;font-size:22px;white-space:nowrap">${esc(P.answered)}</div>`, root);
    Object.assign(d.style, { height: '84px', top: (190 + i * 96) + 'px' });
    tl.set(d, { autoAlpha: 0 }, 0).fromTo(d, { autoAlpha: 0, y: -24 }, { autoAlpha: 1, y: 0, duration: 0.3, ease: 'back.out(1.8)', immediateRender: false }, A(2, 4.1 + i * 0.18));
    // the first answered call is the payoff; the next two only tick
    S(i === 0 ? 'call_answer' : 'tick', A(2, 4.1 + i * 0.18), i === 0 ? undefined : { gain_db: -4 });
  });
}
