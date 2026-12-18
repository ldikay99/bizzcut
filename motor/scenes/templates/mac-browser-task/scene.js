({ el, esc, rgba, P, C, A, T, S, tl, W, H, dur, parts, textOn }) => {
  // a Mac desktop with the browser: address typed, site loads, a field typed, the button pressed, success, a banner
  const mac = parts.mac;
  const wide = W > H;
  const B = [0.0, 3.3, 5.6, 7.0];
  // on takes shorter than the base the steps inside a beat run a little faster; longer takes keep their pace
  const K = Math.min(1, T(1));
  const at = (i, off) => A(i, B[i] + off * K);
  const dark = P.theme === 'dark';
  const d = mac.desktop({
    ...(wide ? { x: 150, y: 50, w: 1620, h: 810, scale: 1.2 } : { x: 40, y: 150, w: 1000, h: 1130, scale: 1.6 }),
    dark, wallpaper: P.wallpaper, app: P.browser, clock: P.clock, menus: wide ? P.menus : P.menus.slice(0, 4),
  });
  const TILE = ['#e0565b', '#3d8bfd', '#34a853', '#f4a62a', '#8e5cf7', '#1fb5c9', '#ef7d3c', '#5c6ac4'];
  const sf = mac.safari(d, {
    ...(wide ? { x: 200, y: 36, w: 950, h: d.H - 104 } : { x: 16, y: 36, w: d.W - 32, h: d.H - 62 }),
    domain: '', start: P.favorites.map((f, i) => ({ label: f, color: TILE[i % TILE.length] })), startTitle: P.favorites_title, placeholder: P.address_placeholder,
  });
  if (wide) mac.dock(d, { apps: [{ icon: 'web', color: '#2d8cff' }, { icon: 'mail', color: '#3d8bfd' }, { icon: 'cal', color: '#ef5350' }, { icon: 'doc', color: '#f4a62a' }, { icon: 'chat', color: '#34a853' }, { icon: 'term' }, { icon: 'gear', color: '#8e8e93' }], active: 0, size: 40 });

  // the web app (our own page, in the palette's accent)
  const site = el('div', `bt-site${dark ? ' dk' : ''}`, null, sf.scroll);
  site.style.setProperty('--bt-acc', C.accent);
  site.style.setProperty("--bt-acc-a", rgba(C.accent, 0.22));
  // the text on the accent (button, avatar) and the check on the green: white or a dark ink, whichever reads
  site.style.setProperty('--bt-on-acc', textOn(C.accent));
  site.innerHTML = `<div class="bt-nav"><span class="bt-logo">${mac.icon(P.site_icon, C.accent, 28)}<b>${esc(P.site)}</b></span>
    <span class="bt-links">${P.nav.map((n) => `<span>${esc(n)}</span>`).join('')}</span><span class="bt-av">${esc(P.initials)}</span></div>
    <div class="bt-card"><div class="bt-form"><h2>${esc(P.heading)}</h2><p class="bt-sub">${esc(P.subtitle)}</p>
      <label>${esc(P.field_label)}</label><div class="bt-in mk-field"><span class="mk-fi"><span class="mk-tx"></span><i class="mk-caret"></i></span><span class="bt-ph">${esc(P.placeholder)}</span></div>
      <label>${esc(P.field2_label)}</label><div class="bt-in bt-sel"><span>${esc(P.field2_value)}</span><svg width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></div>
      <div class="bt-btn"><span class="bt-bl">${esc(P.button)}</span><span class="bt-busy"><i class="bt-spin"></i>${esc(P.busy)}</span></div></div>
      <div class="bt-done"><span class="bt-ok"><svg viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        <h2>${esc(P.success_title)}</h2><p>${esc(P.success_text)}</p></div></div>`;
  const $ = (s) => site.querySelector(s);
  const form = $('.bt-form'), input = $('.bt-in'), ph = $('.bt-ph'), btn = $('.bt-btn'), done = $('.bt-done');
  // texts stay inside their boxes at the schema's longest values
  for (const n of [site.querySelector('.bt-logo b'), form.querySelector('h2'), btn.querySelector('.bt-bl'), done.querySelector('h2')]) mac.fit(n, 0.62);
  mac.fit(form.querySelector('.bt-sub'), 0.72);
  mac.fit(done.querySelector('p'), 0.7);
  mac.fit(input.parentNode.querySelector('.bt-sel span'), 0.7);
  // the typed value at its longest fits the field (it is measured with its final text, then emptied for the typing)
  const vtx = input.querySelector('.mk-tx');
  if (vtx && typeof input.offsetWidth === 'number') {
    vtx.textContent = String(P.value);
    mac.fit(input, 0.78);
    vtx.textContent = '';
  }
  // the nav links shrink a little, then the ones that still do not fit are left out (a site's narrow header)
  const links = site.querySelector('.bt-links');
  mac.fit(links, 0.8);
  if (links && typeof links.offsetWidth === 'number') {
    links.style.overflow = 'hidden';
    links.style.textOverflow = '';
    for (const a of [...links.children].reverse()) if (links.scrollWidth > links.clientWidth) a.remove();
  }

  const cur = mac.cursor(d, { x: d.W * 0.66, y: d.H * 0.62, name: P.cursor_name || null, color: C.accent });

  // beat 0: the address bar is clicked, the site typed, Enter, the page loads over the start page
  const tAddr = at(0, 0.55);
  cur.clickAt(sf.addr, tAddr, { shape: 'ibeam', ax: 0.42 });
  const url = String(P.url);
  const go = sf.go(tAddr, url, { speed: Math.min(0.075, (0.8 * K) / Math.max(1, url.length)), load: 0.9 * K });
  // the page paints at once over the start page (a browser swaps them, it does not cross-fade)
  tl.set(site, { autoAlpha: 0 }, 0).set(site, { autoAlpha: 1 }, go.loaded - 0.3);
  if (sf.start) tl.set(sf.start, { autoAlpha: 0 }, go.loaded - 0.3);

  // beat 1: the camera leans in on the form, the field is clicked and the value typed
  const zs = wide ? 1.22 : 1.2;
  const fc = d.pt(form, 0.5, 0.42);
  d.zoom(at(1, -0.15), zs, fc.x, fc.y, 0.75);
  const tField = at(1, 0.25);
  cur.clickAt(input, tField, { shape: 'ibeam', ax: 0.28 });
  tl.set(input, { boxShadow: '0 0 0 3.5px var(--bt-acc-a), inset 0 0 0 1.5px var(--bt-acc)' }, tField + 0.03);
  const val = String(P.value);
  const tType = at(1, 0.5);
  const room = Math.max(0.5, at(2, 0.2) - 0.45 - tType);
  tl.set(ph, { autoAlpha: 1 }, 0).set(ph, { autoAlpha: 0 }, tType);
  mac.type(input, val, tType, { focus: tField + 0.03, until: at(2, 0.2), speed: Math.min(0.065, room / Math.max(1, val.length)) });

  // beat 2: the button is pressed, the field blurs, the page works
  const tBtn = at(2, 0.2);
  cur.clickAt(btn, tBtn, { shape: 'hand', ay: 0.55 });
  mac.press(btn, tBtn);
  tl.set(input, { boxShadow: 'inset 0 0 0 1px var(--bt-line)' }, tBtn);
  const bl = btn.querySelector('.bt-bl'), busy = btn.querySelector('.bt-busy'), spin = btn.querySelector('.bt-spin');
  tl.set(busy, { autoAlpha: 0 }, 0).set(bl, { autoAlpha: 0 }, tBtn + 0.08).set(busy, { autoAlpha: 1 }, tBtn + 0.08);
  tl.to(btn, { opacity: 0.86, duration: 0.15 }, tBtn + 0.08);
  const tOk = at(3, 0);
  tl.fromTo(spin, { rotation: 0 }, { rotation: 360 * Math.max(1, Math.round((tOk - tBtn) / 0.7)), duration: Math.max(0.2, tOk - tBtn), ease: 'none', immediateRender: false }, tBtn + 0.08);

  // beat 3: the camera comes back, success replaces the form, then the banner from the top right
  d.unzoom(tOk - 0.15, 0.65);
  tl.to(form, { autoAlpha: 0, y: -14, duration: 0.25, ease: 'power2.in' }, tOk);
  tl.set(done, { autoAlpha: 0 }, 0).fromTo(done, { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out', immediateRender: false }, tOk + 0.12);
  tl.fromTo(done.querySelector('.bt-ok'), { scale: 0.4 }, { scale: 1, duration: 0.5, ease: 'back.out(2)', immediateRender: false }, tOk + 0.12);
  S('success', tOk + 0.14);
  // the pointer drifts off the button so nothing covers the result
  const rest = d.pt(sf.page, wide ? 0.86 : 0.84, 0.86);
  cur.moveTo(rest.x, rest.y, tOk + 0.25, 0.7);
  if (String(P.notify_title).trim()) {
    const n = mac.notify(d, { title: P.notify_title, text: P.notify_text, icon: P.site_icon, color: C.accent, time: P.notify_time });
    n.show(Math.min(at(3, 0.9), dur - 1.4));
  }
}
