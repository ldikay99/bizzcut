const DUR = 22.1, INI = 11.3;
const PAL = [[0.06, 0.24, "Hoy"], [0.24, 0.48, "te"], [0.48, 1.02, "presento"], [1.02, 1.52, "BizCut,"], [1.86, 1.98, "nuestro"], [1.98, 2.3, "editor"], [2.3, 2.48, "de"], [2.48, 2.74, "video"], [2.74, 3.02, "con"], [3.02, 3.56, "inteligencia"], [3.56, 4.08, "artificial"], [4.08, 4.42, "y"], [4.42, 4.62, "te"], [4.62, 4.96, "muestro"], [4.96, 5.28, "cómo"], [5.28, 5.82, "usarlo"], [5.82, 6.0, "de"], [6.0, 6.38, "principio"], [6.38, 6.6, "a"], [6.6, 6.76, "fin."], [7.14, 7.62, "BizCut"], [7.62, 7.86, "es"], [7.86, 7.96, "un"], [7.96, 8.28, "editor"], [8.28, 8.46, "de"], [8.46, 8.8, "video"], [8.8, 9.58, "distinto."], [9.8, 10.24, "Adentro"], [10.24, 10.6, "tiene"], [10.6, 10.9, "todo"], [10.9, 11.02, "lo"], [11.02, 11.24, "que"], [11.24, 11.56, "necesita"], [11.56, 11.82, "para"], [11.82, 12.18, "editar"], [12.18, 12.42, "como"], [12.42, 12.56, "lo"], [12.56, 12.7, "haría"], [12.7, 12.9, "un"], [12.9, 13.12, "editor"], [13.12, 13.74, "profesional,"], [14.04, 14.26, "las"], [14.26, 14.84, "plantillas,"], [15.08, 15.3, "los"], [15.3, 15.5, "estilos"], [15.5, 15.78, "que"], [15.78, 16.02, "ya"], [16.02, 16.4, "probamos"], [16.4, 16.54, "y"], [16.54, 17.06, "aprobamos"], [17.06, 17.28, "y"], [17.28, 17.58, "las"], [17.58, 18.08, "instrucciones"], [18.08, 18.34, "de"], [18.34, 18.64, "cómo"], [18.64, 19.34, "trabajamos."], [19.52, 19.66, "Tú"], [19.66, 20.1, "pides"], [20.1, 20.38, "y"], [20.38, 20.66, "Cloud"], [20.66, 21.14, "edita"], [21.14, 21.44, "con"], [21.44, 21.84, "BizCut."]];
const _n = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function w(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]).startsWith(qq) && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra ' + q + ' #' + k); }
const wf = (q, k = 1) => w(q, k, true);
function we(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]) === qq && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra exacta ' + q + ' #' + k); }
// Piezas compartidas: onda de audio, logo.
function onda(el, n, color, alto, semilla, cortes) {
  let s = semilla || 7;
  for (let k = 0; k < n; k++) {
    s = (s * 9301 + 49297) % 233280;
    const r = s / 233280;
    const env = .25 + .75 * Math.abs(Math.sin(k / 7.3) * Math.cos(k / 23));
    let h = 4 + alto * r * env;
    const silencio = cortes && cortes.some(([a, b]) => k >= a && k < b);
    if (silencio) h = 3;
    const u = document.createElement('u');
    u.style.height = h + 'px';
    u.style.background = silencio ? 'var(--apagado)' : color;
    el.appendChild(u);
  }
}
function logo(color, fondo) {
  return `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${color}"/><rect x="17" y="8" width="30" height="48" rx="7" fill="${fondo}"/><path d="M27 21v22l17-11z" fill="${color}"/><path d="M12 47L52 17" stroke="${color}" stroke-width="5" stroke-linecap="round"/><path d="M12 47L52 17" stroke="${fondo}" stroke-width="1.6" stroke-linecap="round"/></svg>`;
}
const CHISPA = '<svg viewBox="0 0 24 24"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z" fill="currentColor"/></svg>';
const TIJERA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/></svg>';

// BizzCut como objeto: una consola de edición física, en 3D y en capas (estilo de la promo BizzSound). Sin personas.
// bizzcut(el, T) — T: {cuerpo, canto, pad, acento, acento2, pant, tinta, gris, x, y, rx, rz, escala, lit, perilla}
function h(tag, css, padre, html) { const e = document.createElement(tag); e.style.cssText = 'position:absolute;' + css; if (html != null) e.innerHTML = html; padre.appendChild(e); return e; }
function bizzcut(el, T) {
  const W = 760, H = 1000;
  const esc = h('div', `left:${T.x}px;top:${T.y}px;width:${W}px;height:${H}px;perspective:2600px;transform:scale(${T.escala || 1});transform-origin:0 0`, el);
  const cuerpo = h('div', `inset:0;transform-style:preserve-3d;transform:rotateX(${T.rx}deg) rotateZ(${T.rz}deg)`, esc);
  // sombra en el piso
  h('div', `left:40px;top:60px;width:${W - 40}px;height:${H - 20}px;border-radius:80px;background:rgba(0,0,0,${T.sombra ?? .38});filter:blur(46px);transform:translateZ(-60px) translate(30px,40px)`, cuerpo);
  // canto (grosor) en capas
  for (let k = 0; k < 7; k++) h('div', `inset:0;border-radius:70px;background:${T.canto};transform:translateZ(${k * 5}px)`, cuerpo);
  const tapa = h('div', `inset:0;border-radius:70px;background:${T.cuerpo};transform:translateZ(36px);transform-style:preserve-3d;box-shadow:inset 0 0 0 2px rgba(255,255,255,.55), inset 0 -4px 0 rgba(0,0,0,.05)`, cuerpo);
  // marca en el cuerpo
  h('div', `left:62px;top:40px;display:flex;align-items:center;gap:10px;font:800 30px Jakarta;letter-spacing:-.5px;color:${T.tinta}`, tapa,
    `<span style="width:34px;height:34px;display:inline-block">${logo(T.acento, T.cuerpo)}</span>BizzCut`);
  h('div', `right:64px;top:50px;font:600 16px Mono;letter-spacing:.14em;color:${T.gris}`, tapa, 'REEL 9:16 · 00:27');
  // pantalla con la línea de tiempo
  const P = h('div', `left:56px;top:100px;width:${W - 112}px;height:400px;border-radius:30px;background:${T.pant};box-shadow:inset 0 4px 14px rgba(0,0,0,.16), 0 0 0 3px rgba(0,0,0,.06);overflow:hidden;transform:translateZ(2px)`, tapa);
  linea(P, T);
  // LEDs
  for (let k = 0; k < 14; k++) h('div', `left:${76 + k * 44}px;top:522px;width:12px;height:12px;border-radius:50%;background:${k < (T.leds ?? 9) ? T.acento : 'rgba(0,0,0,.12)'};box-shadow:${k < (T.leds ?? 9) ? '0 0 10px ' + T.acento : 'inset 0 1px 2px rgba(0,0,0,.2)'}`, tapa);
  // perillas
  const NP = ['CORTAR', 'SUBTÍTULOS', 'EFECTOS', 'RITMO'];
  NP.forEach((n, i) => {
    const cx = 130 + i * 166, cy = 620, r = 46;
    h('div', `left:${cx - r - 14}px;top:${cy - r - 14}px;width:${2 * r + 28}px;height:${2 * r + 28}px;border-radius:50%;border:5px solid ${i === T.perilla ? T.acento : 'rgba(0,0,0,.07)'};box-shadow:${i === T.perilla ? '0 0 18px ' + T.acento : 'none'}`, tapa);
    const b = h('div', `left:${cx - r}px;top:${cy - r}px;width:${2 * r}px;height:${2 * r}px;transform-style:preserve-3d`, tapa);
    for (let k = 0; k < 6; k++) h('div', `inset:0;border-radius:50%;background:${T.canto};transform:translateZ(${k * 5}px)`, b);
    const c = h('div', `inset:0;border-radius:50%;background:${T.pad};transform:translateZ(30px);box-shadow:inset 0 0 0 2px rgba(255,255,255,.5)`, b);
    h('div', `left:${r - 3}px;top:8px;width:6px;height:26px;border-radius:3px;background:${T.tinta};transform-origin:3px ${r - 8}px;transform:rotate(${[-50, 30, 110, -10][i]}deg)`, c);
    h('div', `left:${cx - 80}px;top:${cy + r + 16}px;width:160px;text-align:center;font:600 15px Mono;letter-spacing:.12em;color:${T.gris}`, tapa, n);
  });
  // pads
  const PADS = ['CORTE', 'ZOOM', 'SUBS', 'FX', 'B-ROLL', 'SFX', 'MÚSICA', 'EXPORTAR'];
  PADS.forEach((n, i) => {
    const col = i % 4, fil = Math.floor(i / 4), s = 146, g = 20;
    const x = 66 + col * (s + g), y = 766 + fil * 112;
    const lit = (T.lit || []).includes(i);
    h('div', `left:${x - 4}px;top:${y - 4}px;width:${s + 8}px;height:104px;border-radius:26px;background:rgba(0,0,0,.08);box-shadow:inset 0 2px 6px rgba(0,0,0,.14)`, tapa);
    const p = h('div', `left:${x}px;top:${y}px;width:${s}px;height:96px;border-radius:22px;background:${lit ? T.acento : T.pad};transform:translateZ(14px);box-shadow:${lit ? '0 0 34px ' + T.acento + ', inset 0 0 0 2px rgba(255,255,255,.35)' : 'inset 0 0 0 1.5px rgba(255,255,255,.6)'};display:grid;place-items:center;font:600 15px Mono;letter-spacing:.1em;color:${lit ? T.sobreAcento || '#fff' : T.gris}`, tapa, n);
  });
  return tapa;
}
// la pantalla: pistas de video (clips abstractos), subtítulos, audio con silencios recortados y el cabezal
function linea(P, T) {
  h('div', 'left:26px;top:20px;font:600 14px Mono;letter-spacing:.14em;color:' + T.gris, P, 'LÍNEA DE TIEMPO · 4 PISTAS');
  h('div', `right:26px;top:20px;font:600 14px Mono;letter-spacing:.14em;color:${T.acento}`, P, T.estado || '−38 s DE SILENCIOS');
  const etq = ['VIDEO', 'TEXTO', 'FX', 'AUDIO'];
  etq.forEach((n, i) => h('div', `left:26px;top:${70 + i * 78}px;font:600 13px Mono;letter-spacing:.1em;color:${T.gris}`, P, n));
  const X0 = 110, X1 = 620;
  // video: clips con degradados de la paleta
  const clips = T.clips || [[0, 90], [96, 190], [196, 300], [306, 400], [406, 510]];
  const grad = T.grads || ['#FF7A1A,#FF2E88', '#6E3BFF,#2A55FF', '#FFD60A,#FF7A1A', '#00C2A8,#2A55FF', '#FF2E88,#6E3BFF'];
  clips.forEach(([a, b], i) => {
    const c = h('div', `left:${X0 + a}px;top:56px;width:${b - a}px;height:56px;border-radius:10px;background:linear-gradient(135deg,${grad[i % grad.length]});overflow:hidden`, P);
    for (let k = 0; k < 3; k++) h('div', `left:${8 + k * 26}px;top:8px;width:20px;height:40px;border-radius:5px;background:rgba(255,255,255,.22)`, c);
  });
  // texto: palabras
  (T.palabras || ['Tu', 'reel', 'listo', 'en', 'minutos']).forEach((w, i, A) => {
    const on = i === (T.palabraOn ?? 2);
    h('div', `left:${X0 + i * (510 / A.length)}px;top:140px;padding:7px 12px;border-radius:9px;background:${on ? T.acento : 'rgba(0,0,0,.07)'};color:${on ? (T.sobreAcento || '#fff') : T.tinta};font:700 17px Inter`, P, w);
  });
  // fx: bloques
  [[30, 120, 'ZOOM'], [210, 300, 'WHIP'], [380, 500, 'GLOW']].forEach(([a, b, n]) =>
    h('div', `left:${X0 + a}px;top:222px;width:${b - a}px;height:34px;border-radius:9px;border:2px solid ${T.acento};color:${T.acento};font:700 13px Mono;letter-spacing:.08em;display:grid;place-items:center`, P, n));
  // audio: onda con huecos recortados
  const A = h('div', `left:${X0}px;top:290px;width:510px;height:70px;display:flex;align-items:center;gap:2px`, P);
  let s = 11;
  for (let k = 0; k < 120; k++) {
    s = (s * 9301 + 49297) % 233280; const r = s / 233280;
    const hueco = (k > 26 && k < 34) || (k > 70 && k < 79);
    const env = .3 + .7 * Math.abs(Math.sin(k / 6.1) * Math.cos(k / 19));
    h('i', `position:relative;display:block;width:2.3px;height:${hueco ? 3 : 6 + 60 * r * env}px;border-radius:2px;background:${hueco ? '#E5484D' : T.tinta};opacity:${hueco ? .9 : .78}`, A);
  }
  [[26 * 4.25, 8 * 4.25], [70 * 4.25, 9 * 4.25]].forEach(([a, w]) => h('div', `left:${X0 + a}px;top:284px;width:${w}px;height:82px;border-radius:6px;background:repeating-linear-gradient(45deg,rgba(229,72,77,.18) 0 6px,transparent 6px 12px);border:1.5px dashed #E5484D`, P));
  // cabezal
  const x = X0 + (T.cabezal ?? 330);
  h('div', `left:${x}px;top:48px;width:3px;height:330px;background:${T.acento}`, P);
  h('div', `left:${x - 9}px;top:40px;width:21px;height:21px;border-radius:6px;background:${T.acento};transform:rotate(45deg)`, P);
}
// el cursor de Claude (como en BizzSound)
function cursorClaude(el, x, y, color) {
  h('div', `left:${x}px;top:${y}px;width:220px;height:80px`, el, `
   <div style="position:absolute;left:0;top:0;width:60px;height:60px;border-radius:50%;border:5px solid ${color};background:rgba(255,255,255,.5)"></div>
   <div style="position:absolute;left:21px;top:21px;width:18px;height:18px;border-radius:50%;background:${color}"></div>
   <div style="position:absolute;left:72px;top:10px;padding:6px 18px 9px;border-radius:999px;background:${color};color:#fff;font:600 28px Inter;white-space:nowrap;box-shadow:0 10px 24px rgba(0,0,0,.25)">Claude</div>`);
}
// tarjeta de orden: «> CLAUDE · Quita los silencios»
function orden(el, x, y, texto, color, rot) {
  h('div', `left:${x}px;top:${y}px;transform:rotate(${rot || 0}deg);display:flex;align-items:center;gap:18px;padding:20px 30px 20px 20px;border-radius:28px;background:#fff;box-shadow:0 30px 60px -20px rgba(0,0,0,.45),0 0 0 1.5px rgba(0,0,0,.05);white-space:nowrap`, el,
    `<div style="width:52px;height:52px;border-radius:14px;background:${color};color:#fff;display:grid;place-items:center;font:800 30px Inter">›</div>
     <div><div style="font:600 14px Mono;letter-spacing:.16em;color:#8a8c95">TÚ A CLAUDE</div><div style="font:600 32px Inter;color:#15161a;letter-spacing:-.5px;margin-top:2px">${texto}</div></div>`);
}

// consola amarilla aprobada (negra con naranja) dentro de #con; devuelve {esc, cuerpo, tapa, pads:{CORTE:el,…}, perillas}
function consola(sel, extra) {
  const el = document.querySelector(sel);
  const tapa = bizzcut(el, Object.assign({ x: 0, y: 0, escala: 1, rx: 46, rz: -24, cuerpo: '#1b1b20', canto: '#0c0c0f', pad: '#2b2b32', acento: '#FF7A1A',
    pant: '#0f0f13', tinta: '#f2f2f4', gris: '#8a8a94', lit: [], perilla: -1, leds: 10, sombra: .45, estado: '−38 s DE SILENCIOS' }, extra || {}));
  const cuerpo = tapa.parentElement, esc = cuerpo.parentElement;
  const pads = {};
  tapa.querySelectorAll('div').forEach((d) => { if (/^(CORTE|ZOOM|SUBS|FX|B-ROLL|SFX|MÚSICA|EXPORTAR)$/.test(d.textContent) && d.style.height === '96px') pads[d.textContent] = d; });
  Object.entries(pads).forEach(([n, d]) => { d.id = 'pad-' + n.replace(/[^A-Z]/g, ''); });
  cuerpo.id = 'con-cuerpo'; esc.id = 'con-esc';
  return { esc, cuerpo, tapa, pads };
}

const C = consola('#con', { rz: -24 });
C.cuerpo.style.setProperty('--rx', '46deg'); C.cuerpo.style.setProperty('--rz', '-24deg');
C.cuerpo.style.transform = 'rotateX(var(--rx)) rotateZ(var(--rz))';
orden(document.getElementById('ord'), 1010, 96, 'Edita mi clase', '#FF7A1A', -3);
document.getElementById('ord').firstElementChild.id = 'orden';
cursorClaude(document.getElementById('ccur'), 0, 0, '#FF7A1A');
document.getElementById('ccur').firstElementChild.id = 'clcur';

Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const E = "power3.out";
  // la consola entra girando (cámara que orbita y se acerca)
  tl.fromTo("#conw", { x: 260, y: 520, scale: 0.6, rotation: 18, opacity: 0 }, { x: 0, y: 0, scale: 0.92, rotation: 0, opacity: 1, duration: 1.3, ease: E }, 0);
  tl.fromTo("#con-cuerpo", { "--rx": "62deg", "--rz": "-70deg" }, { "--rx": "46deg", "--rz": "-24deg", duration: 1.5, ease: E }, 0);
  M.sonido(0.05, "whoosh");
  // flotación y órbita lentas durante toda la escena
  tl.to("#con-cuerpo", { "--rz": "-16deg", "--rx": "42deg", duration: DUR - 1.5, ease: "sine.inOut" }, 1.5);
  tl.to("#conw", { y: -14, duration: 3, ease: "sine.inOut", yoyo: true, repeat: Math.floor((DUR - 1.3) / 3) - 1 }, 1.3);
  // «BizzCut» · «nuestro editor de video con inteligencia artificial»
  tl.fromTo("#wm", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.6, ease: E }, w("bizcut") - 0.1);
  M.sonido(w("bizcut") - 0.1, "pop");
  tl.fromTo("#sub1", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5, ease: E }, w("nuestro") - 0.05);
  // «y te muestro cómo usarlo de principio a fin»: lo que vas a ver
  [["#ck1", w("muestro")], ["#ck2", w("usarlo")], ["#ck3", w("principio")], ["#ck4", w("fin") - 0.1]].forEach(([s, t]) => {
    tl.fromTo(s, { opacity: 0, y: 18, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: "back.out(1.8)" }, t); M.sonido(t, "pop", { db: -6 });
  });
  // «BizzCut es un editor de video distinto»
  const t2 = w("es") - 0.2;
  tl.to(["#wm", "#sub1", "#chips"], { opacity: 0, y: -30, duration: 0.35, stagger: 0.05 }, t2);
  tl.fromTo("#t2", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.55, ease: E }, t2 + 0.25);
  tl.to("#mundo", { scale: 1.06, x: -60, y: -20, duration: 2.4, ease: "sine.inOut" }, t2);
  M.sonido(t2, "whip");
  // «Adentro tiene todo…»: de la consola salen sus piezas
  const t3 = w("adentro") - 0.15;
  tl.to("#t2", { opacity: 0, y: -30, duration: 0.3 }, t3);
  tl.fromTo("#t3", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.55, ease: E }, t3 + 0.2);
  tl.to("#mundo", { scale: 1, x: 0, y: 0, duration: 1.6, ease: "sine.inOut" }, t3);
  const sale = (id, t, rot) => {
    tl.fromTo(id, { opacity: 0, x: 700, y: -120, rotation: rot * 3, scale: 0.6 }, { opacity: 1, x: 0, y: 0, rotation: rot, scale: 1, duration: 0.7, ease: "back.out(1.3)" }, t);
    M.sonido(t, "whip"); M.sonido(t + 0.6, "pop", { db: -4 });
  };
  sale("#cd1", w("plantillas") - 0.25, -3);
  sale("#cd2", w("estilos") - 0.2, 2);
  sale("#cd3", w("instrucciones") - 0.25, -1.5);
  tl.to("#pad-SUBS", { background: "#FF7A1A", boxShadow: "0 0 34px #FF7A1A", color: "#fff", duration: 0.2 }, w("estilos") - 0.2);
  // «Tú pides y Claude edita con BizzCut»
  const t4 = we("tu") - 0.2;
  tl.to(["#t3", "#cd1", "#cd2", "#cd3"], { opacity: 0, x: -80, duration: 0.35, stagger: 0.04, ease: "power2.in" }, t4);
  tl.fromTo("#t4", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5, ease: E }, t4 + 0.2);
  tl.fromTo("#orden", { opacity: 0, y: -30, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: "back.out(1.6)" }, w("pides") - 0.1);
  M.sonido(w("pides") - 0.1, "envio");
  // el cursor de Claude entra y toca los pads, que se encienden
  tl.fromTo("#clcur", { opacity: 0, x: 1700, y: 300 }, { opacity: 1, x: 1330, y: 700, duration: 0.7, ease: "power2.out" }, w("cloud") - 0.35);
  const pad = (n, t) => { tl.to("#pad-" + n, { background: "#FF7A1A", boxShadow: "0 0 34px #FF7A1A", color: "#fff", duration: 0.12 }, t); M.sonido(t, "clic"); };
  pad("CORTE", w("edita") - 0.05); pad("ZOOM", w("edita") + 0.3); pad("SFX", w("bizcut", 3) - 0.2); pad("EXPORTAR", w("bizcut", 3) + 0.15);
  tl.to("#clcur", { x: 1420, y: 640, duration: 0.5, ease: "power1.inOut" }, w("edita") + 0.1);
  tl.fromTo("#clp", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, ease: E }, w("bizcut", 3) - 0.2);
  tl.to("#mundo", { scale: 1.05, x: -50, y: -30, duration: 2.0, ease: "sine.inOut" }, t4);
});
