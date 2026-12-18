// phone-chat-assistant: real use of an assistant on a phone - the app opens, the question is typed and sent, the
// answer arrives with a card, a suggestion is tapped and a second card answers it, a check lands in the island.
({ root, tl, el, P, C, A, S, parts }) => {
  const kit = parts.phone;
  const bar = (s) => String(s).split('|').map((x) => x.trim());
  const lead = (s) => { const m = /^([a-z][a-z0-9]{1,7}):\s*(.*)$/.exec(String(s)); return m ? [m[1], m[2]] : [null, String(s)]; };
  const pct = (s) => { const t = String(s || '').trim(); const n = parseFloat(t); return !Number.isFinite(n) ? 0.5 : t.endsWith('%') || n > 1 ? n / 100 : n; };
  const dark = P.theme === 'dark';
  el('div', 'pca-glow', null, root);
  const phone = kit.create({ x: 250, y: 104, width: 580, finish: P.finish, time: P.clock, wallpaper: P.wallpaper, tint: P.tint === 'blue' ? '#0a84ff' : C.accent });

  // the home screen: our icons, the labels from the params, the assistant in the second row
  const GL = ['mail', 'cal', 'photo', 'camera', 'sun', 'clock', 'note', 'card', 'music', 'heart', 'bag', 'book', 'trend', 'doc', 'gear'];
  const DEF = ['Mail', 'Calendar', 'Photos', 'Camera', 'Weather', 'Clock', 'Notes', 'Wallet', 'Music', 'Health', 'Store', 'Books', 'Stocks', 'Files', 'Settings'];
  const apps = GL.map((g, i) => ({ g, name: P.home_apps[i] ?? DEF[i] }));
  // the avatar: a glyph name, or the brand's initials (letters show in the chat header; the home icon keeps a glyph)
  const avatar = P.avatar || 'spark';
  apps.splice(6, 0, { g: avatar.length > 3 ? avatar : 'spark', name: P.app_name, colors: [C.accent, C.accentDeep] });
  const home = P.start === 'chat' ? null : phone.home({ apps, search: P.search, dock: [{ g: 'phone' }, { g: 'chat' }, { g: 'web' }, { g: 'music', colors: ['#ff9f6b', '#f0533a'] }] });
  const chat = phone.chat({ name: P.app_name, status: P.app_status, avatar, dark, placeholder: P.placeholder, keys: bar(P.keys), right: 'dots' });
  if (P.separator) chat.sep(P.separator, 0);

  // beat 0: the phone settles (visible from the first frame), the light runs along the band, the app opens
  tl.fromTo(phone.wrap, { y: 46, rotation: -1.2 }, { y: 0, rotation: 0, duration: 1.1, ease: 'power3.out' }, 0);
  phone.sheen(A(0, 0.15), 1.5);
  if (home) {
    const icon = home.icon(P.app_name);
    phone.tap(icon, A(0, 1.0));
    phone.open(chat, A(0, 1.08), icon);
  }

  // beat 1: tap the field, the keyboard comes up, the question is typed and sent, the keyboard goes down
  const tq = A(1, 1.55);
  const room = Math.max(0.8, A(1, 4.25) - (tq + 0.5));
  const q = chat.ask(P.question, tq, { dur: Math.min(room, Math.max(0.8, [...P.question].length * 0.055)) });

  // beat 2: the assistant types, answers with the confirmation card; suggestions appear under it
  const r1t = A(2, 6.05);
  chat.typing(Math.min(q.sent + 0.4, r1t - 0.6), r1t);
  const r1 = chat.reply(P.reply, r1t, { cards: [{ type: 'confirm', title: P.card_title, detail: P.card_detail }] });
  phone.focus(r1.el, A(2, 6.2), { zoom: 1.1, dur: 0.9 });

  // beat 3: a suggestion is tapped, it goes out as the user's message, the second card answers it
  const chipsAt = r1t + 0.85;
  const tc = Math.max(A(3, 7.55), chipsAt + 0.8);
  const chips = chat.chips(P.chips, chipsAt, tc + 0.08);
  const pick = Math.min(P.chips.length - 1, Math.max(0, Math.round(P.pick)));
  phone.focus(null, tc - 0.45, { dur: 0.5 });
  phone.tap(chips[pick], tc, { gain: -3 });
  chat.user(P.chips[pick] ?? '', tc + 0.08);
  const r2t = A(3, 9.0);
  chat.typing(tc + 0.4, r2t);
  const rows = P.items.map((s, i) => {
    const [g, rest] = lead(s);
    const [a, b, c] = bar(rest);
    return P.card2 === 'progress' ? { label: a, note: b, value: pct(c) } : { icon: g || ['cal', 'user', 'pin', 'star'][i % 4], title: a, sub: b, value: c };
  });
  const r2 = chat.reply(P.reply2, r2t, { cards: [{ type: P.card2 === 'progress' ? 'progress' : 'list', title: P.card2_title, rows }] });
  phone.focus(r2.el, A(3, 9.15), { zoom: 1.1, dur: 0.9 });

  // beat 4: back to the whole phone, the island confirms (the payoff)
  phone.focus(null, A(4, 10.2), { dur: 0.7 });
  if (P.done) phone.island(A(4, 10.6), { glyph: 'check', text: P.done, hold: 1.5, sound: 'success' });
  else S('success', A(4, 10.6));
  phone.commit();
}
