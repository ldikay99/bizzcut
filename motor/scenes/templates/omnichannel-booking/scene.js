({ root, tl, el, icon, drawLine, esc, P, C, A, S, fit }) => {
  const split = (s, d = ':') => { const i = s.indexOf(d); return i > 0 ? [s.slice(0, i).trim(), s.slice(i + 1).trim()] : ['spark', s.trim()]; };
  const BG = { wa: 'linear-gradient(150deg,#2fe07a,#15a34a)', ig: 'linear-gradient(45deg,#f9a03f,#e1306c 45%,#833ab4)', msg: 'linear-gradient(150deg,#00b2ff,#a334fa)', mail: 'linear-gradient(150deg,#5b8cff,#3a55d8)' };
  const DOT = { wa: '#2fe07a', ig: '#e1306c', msg: '#00b2ff', mail: '#5b8cff' };
  const ROWC = { wa: C.ok, ig: C.accentSoft, msg: '#9fc3ff', mail: '#9fc3ff' };
  const CH = P.channels.map((s) => split(s));
  const n = CH.length, X = CH.map((_, i) => Math.round(540 + (i - (n - 1) / 2) * (n === 4 ? 240 : 280))), Y = 300;
  const chans = CH.map(([ic, l], i) => {
    const c = el('div', 'chan', `<div class="c" style="background:${BG[ic] || `linear-gradient(150deg,${C.accent},${C.accentEdge})`}"><span class="ico">${icon(ic, BG[ic] ? '#fff' : C.onAccent, 1.8)}</span></div><div class="l">${esc(l)}</div>`, root);
    c.style.left = (X[i] - 75) + 'px'; c.style.top = (Y - 66) + 'px';
    // the name: up to two lines in the room between its neighbours, a little smaller when long
    const lw = Math.min(n === 4 ? 226 : 260, 2 * Math.min(X[i] - 24, 1056 - X[i]));
    Object.assign(c.querySelector('.l').style, { width: lw + 'px', marginLeft: (150 - lw) / 2 + 'px' });
    fit(c.querySelector('.l'), 0.8);
    return c;
  });
  const svg = el('div', 'abs', `<svg width="1080" height="1920" style="position:absolute;left:0;top:0">${X.map((x, i) =>
    `<path id="cl${i}" d="M${x} ${Y + 120} C ${x} ${Y + 250}, 540 ${Y + 200}, 540 640" stroke="${C.accentSoft}" stroke-opacity=".55" stroke-width="3" fill="none" stroke-dasharray="2 10" stroke-linecap="round"/>`).join('')}</svg>`, root);
  const rows = P.rows.map((s) => { const [ic, rest] = split(s); const [who, txt] = rest.includes('|') ? [rest.slice(0, rest.indexOf('|')), rest.slice(rest.indexOf('|') + 1)] : ['', rest]; return [ic, who, txt]; });
  const inbox = el('div', 'card inbox abs', `
    <div class="top"><div class="avatar">${esc(P.initials)}</div><div><div class="tt">${esc(P.agent)}</div><div class="st"><span class="dot"></span>${esc(P.status)}</div></div>
      <div class="badge"><svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="66" stroke="rgba(255,255,255,.12)" stroke-width="8" fill="none"/>
        <circle id="sweep" cx="75" cy="75" r="66" stroke="${C.accent}" stroke-width="8" fill="none" stroke-linecap="round" transform="rotate(-90 75 75)"/></svg><div class="n">${esc(P.badge)}</div></div></div>
    <div class="rows">${rows.map(([ic, who, txt]) => `<div class="row"><span class="ico">${icon(ic, ROWC[ic] || C.accentSoft)}</span><div class="tx">${who ? `<b>${esc(who)}</b> - ` : ''}${esc(txt)}</div><div class="ok"><span class="ico">${icon('check', C.ok, 2.6)}</span>${esc(P.answered)}</div></div>`).join('')}</div>`, root);

  // the badge's word fits its ring; a long preview takes two lines and shrinks a little
  fit(inbox.querySelector('.badge .n'), 0.6);
  for (const t of inbox.querySelectorAll('.row .tx')) fit(t, 0.85);

  // beat 0: channels pop in, the inbox rises
  tl.set(inbox, { autoAlpha: 0 }, 0);
  chans.forEach((c, i) => {
    tl.fromTo(c, { autoAlpha: 0, y: 40, scale: 0.8 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.7)' }, A(0, 0.15 + i * 0.12));
    S('pop', A(0, 0.15 + i * 0.12), { gain_db: -3 });
  });
  // the inbox rising and the lines drawing are silent
  tl.fromTo(inbox, { autoAlpha: 0, y: 60 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power3.out', immediateRender: false }, A(0, 1.05));
  X.forEach((_, i) => drawLine(tl, document.getElementById('cl' + i), A(0, 1.45 + i * 0.08), 0.6));
  // beat 1: a message travels down each channel's line into the inbox (keyframes along the path: no onUpdate)
  X.forEach((x, i) => {
    const f = el('div', 'fly', '', root); const colr = DOT[CH[i][0]] || C.accent; f.style.background = colr; f.style.boxShadow = `0 0 24px ${colr}`;
    const path = document.getElementById('cl' + i), L = path.getTotalLength();
    tl.set(f, { autoAlpha: 0 }, 0);
    const kf = Array.from({ length: 16 }, (_, k) => { const pt = path.getPointAtLength((k / 15) ** 1.6 * L); return { left: pt.x, top: pt.y }; });
    for (let r = 0; r < 2; r++) {
      const t0 = A(1, 2.0 + i * 0.22 + r * 1.05);
      tl.set(f, { ...kf[0], autoAlpha: 1 }, t0).to(f, { keyframes: kf.slice(1).map((k) => ({ ...k, duration: 0.75 / 15, ease: 'none' })) }, t0).set(f, { autoAlpha: 0 }, t0 + 0.76);
    }
  });
  // each row arrives as a message; the last answer and the badge pulse close the beat with one check
  rows.forEach((_, i) => S('message_in', A(1, 2.5 + i * 0.35), { gain_db: -2 }));
  S('check', A(1, 3.55));
  inbox.querySelectorAll('.row').forEach((r, i) => {
    tl.set(r, { autoAlpha: 0 }, 0).fromTo(r, { autoAlpha: 0, x: -30 }, { autoAlpha: 1, x: 0, duration: 0.4, ease: 'power2.out', immediateRender: false }, A(1, 2.5 + i * 0.35));
    tl.set(r.querySelector('.ok'), { autoAlpha: 0 }, 0).fromTo(r.querySelector('.ok'), { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.3, ease: 'back.out(2)', immediateRender: false }, A(1, 2.85 + i * 0.35));
  });
  const sw = document.getElementById('sweep'), SL = 2 * Math.PI * 66;
  tl.set(sw, { strokeDasharray: SL, strokeDashoffset: SL }, 0).to(sw, { strokeDashoffset: 0, duration: 1.1, ease: 'power2.inOut' }, A(1, 3.45));
  tl.to(inbox.querySelector('.badge'), { scale: 1.12, duration: 0.25, yoyo: true, repeat: 1 }, A(1, 3.55));
  tl.to([...chans, svg], { autoAlpha: 0, y: -60, duration: 0.45, ease: 'power2.in' }, A(2, 4.45)).to(inbox, { autoAlpha: 0, scale: 0.92, y: -40, duration: 0.45, ease: 'power2.in' }, A(2, 4.45));

  // beat 2: one conversation on a phone, from the question to the booking
  const phone = el('div', 'phone', `<div class="island"></div><div class="scr">
      <div class="sbar"><span>${esc(P.clock)}</span><span style="width:30px;height:18px;border:2px solid #fff;border-radius:5px;display:inline-block;position:relative"><i style="position:absolute;inset:2px;right:10px;background:#fff;border-radius:2px"></i></span></div>
      <div class="chat-h"><div class="avatar">${esc(P.initials)}</div><div><div class="n">${esc(P.contact)}</div><div class="s">${esc(P.contact_status)}</div></div></div>
      <div class="msgs"><div class="stack">
        <div class="sep m"><span class="ico">${icon('moon', C.accentSoft)}</span>${esc(P.separator)}</div>
        <div class="b out m">${esc(P.question)}<span class="tm">${esc(P.stamp)}</span></div>
        <div class="typing m t1"><i></i><i></i><i></i></div>
        <div class="b in m">${esc(P.reply)}<span class="tm">${esc(P.stamp)}</span></div>
        <div class="b in m">${esc(P.offer)}<span class="tm">${esc(P.stamp)}</span></div>
        <div class="slots m">${P.slots.map((s, i) => `<div class="slot s${i}">${esc(s)}</div>`).join('')}</div>
        <div class="b out m">${esc(P.answer)}<span class="tm">${esc(P.stamp)}</span></div>
        <div class="conf m"><div class="h"><span class="ico">${icon('check', '#0d3a22', 3)}</span>${esc(P.confirm_title)}</div><div class="d">${esc(P.confirm_detail)}</div><div class="r">${esc(P.confirm_note)}</div></div>
      </div></div><div class="compose"></div></div>`, root);
  const stack = phone.querySelector('.stack'), msgs = phone.querySelector('.msgs');
  const M = [...stack.querySelectorAll('.m')];
  const TIMES = [A(2, 5.0), A(2, 5.1), A(2, 5.9), A(3, 7.2), A(3, 8.05), A(3, 8.55), A(4, 9.4), A(4, 9.95)];
  tl.set(phone, { autoAlpha: 0 }, 0).fromTo(phone, { autoAlpha: 0, y: 220, rotation: -2 }, { autoAlpha: 1, y: 0, rotation: 0, duration: 0.75, ease: 'power3.out', immediateRender: false }, A(2, 4.65));
  // the inbox folding away is silent; the phone coming up is the one big move
  S('swish', A(2, 4.65), { gain_db: -4 });
  // the conversation: the question goes out, the agent types, its answers come in, the client picks and answers
  S('message_out', TIMES[1]);
  S('typing', TIMES[2], { dur: A(3, 7.15) - TIMES[2] });
  S('message_in', TIMES[3]);
  S('message_in', TIMES[4]);
  S('pop', TIMES[5], { gain_db: -3 });
  // the conversation scrolls so the newest piece stays in view (laid out once: offsets measured before any tween)
  const viewH = msgs.clientHeight - 30;
  const typing = stack.querySelector('.t1');
  const typH = typing.offsetHeight + 16;
  // where each piece sits once the typing dots are gone (they leave before the answers come in)
  const span = M.map((m, i) => [m.offsetTop - (i > 2 ? typH : 0), m.offsetTop + m.offsetHeight - (i > 2 ? typH : 0)]);
  let scrolled = 0;
  M.forEach((m, i) => {
    tl.set(m, { autoAlpha: 0 }, 0).fromTo(m, { autoAlpha: 0, y: 24, scale: 0.97 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.32, ease: 'power2.out', immediateRender: false }, TIMES[i]);
    let off = span[i][1] + 26 - viewH;
    if (off <= scrolled) return;
    // a piece the top edge would cut through scrolls fully out (the newest one stays whole at the bottom)
    for (let k = 0; k < i; k++) if (k !== 2 && span[k][0] < off && span[k][1] > off) off = Math.min(span[k][1] + 8, span[i][0]);
    scrolled = off;
    tl.to(stack, { y: -off, duration: 0.4, ease: 'power2.out' }, TIMES[i] - 0.05);
  });
  typing.querySelectorAll('i').forEach((d, i) => tl.fromTo(d, { y: 0 }, { y: -9, duration: 0.28, repeat: 3, yoyo: true, ease: 'sine.inOut' }, A(2, 5.95 + i * 0.1)));
  tl.to(typing, { autoAlpha: 0, height: 0, paddingTop: 0, paddingBottom: 0, marginTop: -16, duration: 0.2 }, A(3, 7.15));
  // beat 3: the hour pulses
  tl.to(phone.querySelector('.sep'), { scale: 1.12, backgroundColor: C.accent + '59', duration: 0.25, yoyo: true, repeat: 1 }, A(3, 6.45));
  S('highlight', A(3, 6.45), { gain_db: -6 });
  // beat 4: the slot is picked (GSAP 3 has no className tweens: set the colours), the confirmation ticks
  const pick = phone.querySelector('.s' + (P.pick ? 1 : 0));
  tl.set(pick, { backgroundColor: C.accent, color: C.onAccent, borderColor: C.accent }, A(4, 9.2)).to(pick, { scale: 0.94, duration: 0.1, yoyo: true, repeat: 1 }, A(4, 9.2));
  S('tap', A(4, 9.2));
  S('message_out', TIMES[6]);
  tl.fromTo(phone.querySelector('.conf .h .ico'), { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: 0.45, ease: 'back.out(2.2)', immediateRender: false }, A(4, 10.05));
  // the booking is confirmed: the payoff
  S('success', A(4, 10.05));
}
