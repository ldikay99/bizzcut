({ root, tl, el, icon, esc, P, C, A, S, gsap, readable, mix, fit, scaleText }) => {
  // text colours on the accent: the hot column's title reads on its tinted ground (and under the lead's glow), the
  // marker on the accent bubbles leans away from the bubble's text colour
  root.style.setProperty('--lp-hot-ink', readable(C.accentSoft, [mix(C.bg2, C.accent, 0.22), mix(C.bg2, C.accent, 0.4)]));
  root.style.setProperty('--lp-mark', C.onAccent === '#ffffff' ? 'rgba(0,0,0,.26)' : 'rgba(255,255,255,.45)');
  // [[phrase]] -> a highlight span (numbered in reading order)
  let hn = 0;
  const marks = (s) => esc(s).replace(/\[\[(.+?)\]\]/g, (_, x) => `<span class="hl h${++hn}">${x}</span>`);
  const sides = ['out', 'in', 'out'];
  const conv = el('div', 'card conv abs', `<div class="hd"><span class="ico">${icon(P.channel, C.ok)}</span>${esc(P.chat_header)}</div>
    <div class="list">${P.messages.map((m, i) => `<div class="b ${sides[i]}">${marks(m)}</div>`).join('')}</div><div class="beam"></div>`, root);
  const scan = el('div', 'chip accent scan', `<span class="ico" style="width:30px;height:30px">${icon('spark', '#fff', 2)}</span>${esc(P.scan)}`, root);
  gsap.set(scan, { xPercent: -50, yPercent: -50 });
  const prof = el('div', 'card prof abs', `<div class="top"><div class="avatar">${esc(P.initial)}</div><div><div class="nm">${esc(P.lead_name)}</div><div class="mt">${esc(P.meta)}</div></div></div>
    <div class="tags"><span class="chip t1"><span class="ico" style="width:26px;height:26px">${icon('target', C.accentSoft)}</span>${esc(P.tags[0])}</span>
      <span class="chip t2">${esc(P.tags[1])}</span><span class="chip accent t3">${esc(P.tags[2])}</span></div>
    <div class="prio"><div class="lb">${esc(P.priority_label)}</div><div class="bar"><div class="fill"></div></div><div class="vl">${esc(P.priority_value)}</div></div>`, root);
  const board = el('div', 'board abs', `<div class="col"><div class="h">${esc(P.columns[0])}</div><div class="mini"></div><div class="mini"></div></div>
    <div class="col hot"><div class="h">${esc(P.columns[1])}</div><div class="slotLead" style="height:86px;margin-bottom:10px"></div><div class="mini"></div></div>
    <div class="col"><div class="h">${esc(P.columns[2])}</div><div class="mini"></div><div class="mini"></div></div>`, root);
  const lead = el('div', 'lead', `<div class="a">${esc(P.lead_name)}</div><div class="b2"><span class="ico">${icon('team', 'currentColor', 2)}</span><span>${esc(P.team)}</span></div>`, root);

  // the three cards flow down the frame (conversation, profile, board) and keep above the caption band (y 1300): long
  // messages or tags push the next card down, and when the stack is still too tall every text in it shrinks a little
  const stackUp = (k) => {
    for (const c of [conv, prof, board]) scaleText(c, k);
    prof.style.top = `${Math.max(690, conv.offsetTop + conv.offsetHeight + 28)}px`;
    board.style.top = `${Math.max(1040, prof.offsetTop + prof.offsetHeight + 28)}px`;
    return board.offsetTop + board.offsetHeight;
  };
  for (let k = 1, i = 0; stackUp(k) > 1300 && i < 8; i++) k *= 0.95;
  fit(prof.querySelector('.prio .lb'), 0.7);
  fit(prof.querySelector('.prio .vl'), 0.7);

  // beat 0: the conversation and the scan; the marked phrases light up one after the other
  tl.fromTo(conv, { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out' }, A(0, 0.0));
  conv.querySelectorAll('.list > .b').forEach((b, i) => tl.fromTo(b, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.3 }, A(0, 0.1 + i * 0.16)));
  // one sound for the conversation (its three bubbles arrive as one idea)
  S('message_in', A(0, 0.1), { gain_db: -4 });
  tl.fromTo(scan, { autoAlpha: 0, scale: 0.85 }, { autoAlpha: 1, scale: 1, duration: 0.35, ease: 'back.out(2)' }, A(0, 0.35));
  const beam = conv.querySelector('.beam');
  tl.fromTo(beam, { top: -150, autoAlpha: 1 }, { top: conv.offsetHeight, duration: 1.4, ease: 'power1.inOut' }, A(0, 0.55)).set(beam, { autoAlpha: 0 }, A(0, 1.95));
  // the scan carries the highlights it passes over (they stay silent)
  S('scan', A(0, 0.55));
  conv.querySelectorAll('.hl').forEach((h, i) => tl.to(h, { backgroundSize: '100% 100%', duration: 0.35, ease: 'power2.out' }, A(0, 1.0 + i * 0.4)));
  tl.to(scan, { autoAlpha: 0, duration: 0.3 }, A(1, 2.5));

  // beat 1: the phrases become tags of the profile
  tl.fromTo(prof, { autoAlpha: 0, y: 50 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out' }, A(1, 2.45));
  // the conversation has been read: it steps back so the profile is the one thing to read
  tl.to(conv, { opacity: 0.4, duration: 0.45, ease: 'power2.out' }, A(1, 2.45));
  ['.t1', '.t2', '.t3'].forEach((s, i) => {
    tl.fromTo(prof.querySelector(s), { autoAlpha: 0, y: -90, scale: 0.8 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.45, ease: 'back.out(1.6)' }, A(1, 2.7 + i * 0.22));
    S('pop', A(1, 2.7 + i * 0.22));
  });

  // beat 2: the priority fills
  tl.to(prof.querySelector('.fill'), { width: `${Math.round(P.priority * 100)}%`, duration: 0.7, ease: 'power2.out' }, A(2, 3.9));
  // the fill climbs in three ticks (a designed series)
  [0.05, 0.25, 0.45].forEach((d) => S('tick', A(2, 3.9 + d), { serie: true, gain_db: -3 }));
  tl.fromTo(prof.querySelector('.vl'), { autoAlpha: 0, x: 20 }, { autoAlpha: 1, x: 0, duration: 0.3 }, A(2, 4.3));
  tl.to(prof, { boxShadow: `0 30px 80px rgba(0,0,0,.45), 0 0 0 3px ${C.accentSoft}99, 0 0 70px ${C.accent}73`, duration: 0.3 }, A(2, 4.3));

  // beat 3: the board appears, the lead lands in the middle column under its title
  tl.fromTo(board, { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out' }, A(3, 4.35));
  const target = board.querySelector('.slotLead');
  const hot = board.querySelector('.hot');
  const tx = board.offsetLeft + hot.offsetLeft + target.offsetLeft, ty = board.offsetTop + hot.offsetTop + target.offsetTop;
  lead.style.width = target.offsetWidth + 'px';
  // the lead's name and team at their longest still fit the card
  fit(lead.querySelector('.a'), 0.7);
  fit(lead.querySelector('.b2 span:last-child'), 0.75);
  tl.set(lead, { autoAlpha: 0 }, 0).fromTo(lead, { left: 398, top: 760, scale: 0.6, autoAlpha: 0 }, { left: tx, top: ty, scale: 1, autoAlpha: 1, duration: 0.65, ease: 'power3.inOut', immediateRender: false }, A(3, 4.75));
  tl.to(hot, { boxShadow: `0 0 0 3px ${C.accentSoft}b3, 0 0 60px ${C.accent}73`, duration: 0.3, yoyo: true, repeat: 1 }, A(3, 5.35));
  // the flight is silent; the lead lands, then the column glows: the payoff
  S('card_land', A(3, 5.35));
  S('success', A(3, 5.6));
}
