({ root, tl, el, icon, drawLine, rgba, P, C, A, S, gsap, fit, readable }) => {
  const CX = 540, CY = 670;
  const LEFT = [[175, 400], [120, 655], [175, 910], [340, 1110]];
  const RIGHT = [[905, 400], [960, 655], [905, 910], [740, 1110]];
  const list = P.nodes.map((s) => { const i = s.indexOf(':'); return i > 0 ? [s.slice(0, i).trim(), s.slice(i + 1).trim()] : ['spark', s.trim()]; });
  const nl = Math.ceil(list.length / 2);
  const NODES = list.map(([ic, label], i) => (i < nl ? [ic, label, ...LEFT[i], 'l'] : [ic, label, ...RIGHT[i - nl], 'r']));
  const col = (g) => (g === 'l' ? C.accentSoft : C.accent2Soft);
  const seg = (x, y) => { const dx = x - CX, dy = y - CY, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    return `M${CX + ux * 152} ${CY + uy * 152} L${x - ux * 74} ${y - uy * 74}`; };
  el('div', 'abs', `<svg width="1080" height="1920" style="position:absolute;left:0;top:0">${NODES.map(([, , x, y, g], i) =>
    `<path id="ln${i}" d="${seg(x, y + 64)}" stroke="url(#lg${g})" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/>`).join('')}
    <defs><linearGradient id="lgl" x1="1" x2="0"><stop offset="0" stop-color="${C.accent}"/><stop offset="1" stop-color="${C.accentSoft}" stop-opacity=".35"/></linearGradient>
    <linearGradient id="lgr" x1="0" x2="1"><stop offset="0" stop-color="${C.accent2}"/><stop offset="1" stop-color="${C.accent2}" stop-opacity=".35"/></linearGradient></defs></svg>`, root);
  const nodes = NODES.map(([ic, label, x, y, g]) => {
    const n = el('div', 'node', `<div class="halo"></div><div class="c"><span class="ico">${icon(ic, col(g), 1.7)}</span></div><div class="l"></div>`, root);
    const l = n.querySelector('.l');
    l.textContent = label;
    n.style.left = (x - 95) + 'px'; n.style.top = y + 'px';
    // the label: up to two lines, centred under its module and kept inside the frame (a long name shrinks a little)
    const lw = Math.min(250, 2 * Math.min(x - 30, 1050 - x));
    Object.assign(l.style, { width: lw + 'px', marginLeft: (190 - lw) / 2 + 'px' });
    fit(l, 0.8);
    n.querySelector('.halo').style.background = `radial-gradient(circle, ${rgba(g === 'l' ? C.accent : C.accent2, 0.55)}, transparent 68%)`;
    return n;
  });
  const core = el('div', 'core', '<div class="bloom"></div><div class="ring"></div><div class="disc"><div class="ia"></div><div class="sub"></div></div>', root);
  core.querySelector('.ia').textContent = P.core; core.querySelector('.sub').textContent = P.core_sub;
  // the core's word and its line stay inside the disc
  fit(core.querySelector('.ia'), 0.45);
  fit(core.querySelector('.sub'), 0.7);
  // the line under the core's word reads on the disc (a dark or a light accent alike)
  core.querySelector('.sub').style.color = readable(C.accentSoft, [C.accentDeep, C.bg1]);
  const gl = el('div', 'group', '', root); gl.textContent = P.left_label; gl.style.left = '96px'; gl.style.color = readable(C.accentSoft, [C.bg2, C.bg3]);
  const gr = el('div', 'group', '', root); gr.textContent = P.right_label; gr.style.right = '96px'; gr.style.color = readable(C.accent2Soft, [C.bg2, C.bg3]);
  // the two group names share the width (each its half)
  for (const g of [gl, gr]) fit(g, 0.7);
  const lonely = el('div', 'card lonely', `<div class="hd"><span class="ico" style="width:40px;height:40px">${icon('chat', C.accentSoft)}</span><span class="tt"></span></div>
    <div class="bd"><div class="b in" style="max-width:88%"></div><div class="typing"><i></i><i></i><i></i></div></div>`, root);
  lonely.querySelector('.tt').textContent = P.chat_title; lonely.querySelector('.b').textContent = P.chat_message;
  const tag = el('div', 'chip abs', '', root); tag.textContent = P.tag; tag.style.left = '540px'; tag.style.top = '420px';
  const strike = el('div', 'abs', '', root);
  gsap.set([lonely, tag], { xPercent: -50, yPercent: -50 });

  // beat 0: the lonely chat, its tag crossed out, the card folds into the first module
  tl.fromTo(lonely, { autoAlpha: 0, y: 40, scale: 0.96 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'power3.out' }, A(0, 0.05));
  // the typing dots loop: silent (nobody answers)
  S('message_in', A(0, 0.05));
  lonely.querySelectorAll('.typing i').forEach((d, i) => tl.fromTo(d, { y: 0 }, { y: -9, duration: 0.3, repeat: 5, yoyo: true, ease: 'sine.inOut' }, A(0, 0.4 + i * 0.12)));
  tl.fromTo(tag, { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: 'power2.out' }, A(0, 0.9));
  S('pop', A(0, 0.9), { gain_db: -3 });
  // the strike is measured on the tag once fonts are in: it spans the label
  const tw = Math.max(120, tag.offsetWidth - 20);
  Object.assign(strike.style, { left: (540 - tw / 2) + 'px', top: '418px', width: tw + 'px', height: '4px', background: C.accent, borderRadius: '2px' });
  tl.fromTo(strike, { scaleX: 0, transformOrigin: 'left center', autoAlpha: 1 }, { scaleX: 1, duration: 0.35, ease: 'power2.inOut' }, A(1, 2.15));
  // the card folding away is silent
  S('strike', A(1, 2.15));
  tl.to([tag, strike], { autoAlpha: 0, y: -20, duration: 0.35 }, A(1, 2.6));
  tl.to(lonely, { left: NODES[0][2], top: NODES[0][3] + 64, scale: 0.18, autoAlpha: 0, duration: 0.5, ease: 'power3.in' }, A(1, 2.45));

  // beat 1: the core and the modules connect
  tl.fromTo(core, { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.8, ease: 'back.out(1.6)' }, A(1, 2.85));
  S('swoosh_up', A(1, 2.85), { gain_db: -3 });
  tl.fromTo(core.querySelector('.ring'), { rotation: 0 }, { rotation: 300, duration: 5.3, ease: 'none' }, A(1, 2.7));
  const wave = (i) => (i < nl ? i : i - nl) * 0.12 + (i >= nl ? 0.06 : 0);
  NODES.forEach((_, i) => drawLine(tl, document.getElementById('ln' + i), A(1, 3.1 + wave(i)), 0.55));
  nodes.forEach((n, i) => tl.fromTo(n, { autoAlpha: 0, scale: 0.7 }, { autoAlpha: 1, scale: 1, duration: 0.5, ease: 'back.out(1.8)' }, A(1, 3.3 + wave(i))));
  // one pop per row of modules (the two columns land 0.06 s apart: one sound for both); the lines drawing are silent
  NODES.forEach((_, i) => { if (i < nl) S('pop', A(1, 3.3 + wave(i)), { gain_db: -5 }); });

  // beats 2, 3: each group lights up with its label
  const lit = (set, beat, t, label) => {
    tl.fromTo(label, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.35 }, A(beat, t));
    S('reveal', A(beat, t));
    set.forEach((n, k) => {
      tl.to(n.querySelector('.halo'), { opacity: 1, duration: 0.3 }, A(beat, t + k * 0.06)).to(n.querySelector('.halo'), { opacity: 0.35, duration: 0.8 }, A(beat, t + 0.6 + k * 0.06));
      tl.to(n.querySelector('.c'), { scale: 1.1, duration: 0.25, yoyo: true, repeat: 1, ease: 'power2.out' }, A(beat, t + k * 0.06));
      tl.to(n.querySelector('.l'), { color: '#ffffff', duration: 0.3 }, A(beat, t + k * 0.06));
    });
  };
  lit(nodes.slice(0, nl), 2, 4.6, gl);
  lit(nodes.slice(nl), 3, 5.45, gr);

  // beat 4: everything flows into the core
  NODES.forEach(([, , x, y, g], i) => {
    const p = el('div', 'abs', '', root);
    Object.assign(p.style, { width: '18px', height: '18px', marginLeft: '-9px', marginTop: '-9px', borderRadius: '50%', background: col(g), boxShadow: `0 0 20px ${C.accent}` });
    tl.set(p, { autoAlpha: 0 }, 0);
    for (let r = 0; r < 2; r++) {
      const t = A(4, 6.15 + r * 0.55 + (i % 4) * 0.07);
      tl.fromTo(p, { left: x, top: y + 64, autoAlpha: 0 }, { left: CX, top: CY, autoAlpha: 1, duration: 0.6, ease: 'power2.in', immediateRender: false }, t).set(p, { autoAlpha: 0 }, t + 0.6);
    }
  });
  tl.to(core.querySelector('.bloom'), { opacity: 1, duration: 0.5 }, A(4, 6.8)).to(core, { scale: 1.08, duration: 0.6, ease: 'power2.out' }, A(4, 6.85));
  // the particles flowing in are silent; the core blooming is the payoff
  S('success', A(4, 6.85));
  tl.to(core.querySelector('.bloom'), { opacity: 0.6, duration: 0.6 }, A(4, 7.4));
}
