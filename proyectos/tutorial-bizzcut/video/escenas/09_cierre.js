const DUR = 13.7333, INI = 170.26666666666668;
const PAL = [[0.113, 0.453, "Así"], [0.453, 0.653, "de"], [0.653, 0.893, "fácil"], [0.893, 1.113, "es"], [1.113, 1.433, "editar"], [1.433, 1.653, "con"], [1.653, 2.153, "Biscot."], [2.153, 2.533, "tus"], [2.533, 3.053, "tomas,"], [3.213, 3.353, "tus"], [3.353, 3.693, "ideas"], [3.693, 4.033, "y"], [4.033, 4.393, "Claude"], [4.393, 4.793, "haciendo"], [4.793, 5.013, "la"], [5.013, 5.293, "edición"], [5.293, 5.533, "por"], [5.533, 5.773, "ti."], [5.993, 6.473, "Clases,"], [6.693, 7.073, "reels,"], [7.373, 7.613, "imágenes"], [7.613, 7.873, "y"], [7.873, 8.313, "promos,"], [8.573, 8.793, "rápido"], [8.793, 9.073, "y"], [9.073, 9.253, "con"], [9.253, 9.393, "tu"], [9.393, 9.713, "estilo."], [9.993, 10.453, "Pruébalo"], [10.453, 10.593, "y"], [10.593, 11.073, "cuéntame"], [11.073, 11.293, "qué"], [11.293, 11.453, "fue"], [11.453, 11.633, "lo"], [11.633, 11.853, "primero"], [11.853, 12.113, "que"], [12.113, 12.513, "editaste."]];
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
cursorClaude(document.getElementById('ccur'), 0, 0, '#FF7A1A');
document.getElementById('ccur').firstElementChild.id = 'clcur';

Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const E = "power3.out";
  // entra la consola (mismo objeto que en la presentación)
  tl.fromTo("#conw", { x: 300, y: 300, scale: 0.7, opacity: 0 }, { x: 0, y: 0, scale: 0.92, opacity: 1, duration: 0.9, ease: E }, 0);
  tl.fromTo("#con-cuerpo", { "--rz": "-60deg" }, { "--rz": "-24deg", duration: 1.1, ease: E }, 0);
  tl.to("#con-cuerpo", { "--rz": "-14deg", "--rx": "42deg", duration: 5.4, ease: "sine.inOut" }, 1.1);
  M.sonido(0.02, "whoosh");
  // «Así de fácil»
  tl.fromTo("#t1", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5, ease: E }, w("asi") - 0.1);
  // «tus tomas, tus ideas»: entran a la consola
  const entra = (id, t) => {
    tl.fromTo(id, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.35, ease: "back.out(1.6)" }, t);
    M.sonido(t, "pop");
    tl.to(id, { x: 1050, y: -240, scale: 0.2, opacity: 0, duration: 0.5, ease: "power2.in" }, w("claude") + (id === "#in1" ? -0.25 : -0.1));
  };
  entra("#in1", w("tomas") - 0.35);
  entra("#in2", w("ideas") - 0.3);
  M.sonido(w("claude") - 0.1, "whoosh", { db: -4 });
  // «y Claude haciendo la edición por ti»
  tl.fromTo("#clcur", { opacity: 0, x: 1750, y: 320 }, { opacity: 1, x: 1330, y: 690, duration: 0.6, ease: "power2.out" }, w("claude") - 0.1);
  ["CORTE", "ZOOM", "SUBS", "SFX", "EXPORTAR"].forEach((n, k) => {
    const t = w("haciendo") + k * 0.2;
    tl.to("#pad-" + n, { background: "#FF7A1A", boxShadow: "0 0 34px #FF7A1A", color: "#fff", duration: 0.12 }, t); M.sonido(t, "clic", { db: -4 });
  });
  tl.to("#clcur", { x: 1450, y: 640, duration: 0.8, ease: "power1.inOut" }, w("haciendo"));
  // «Clases, reels, imágenes y promos»: lo que sale de BizzCut
  const tS = w("clases") - 0.3;
  tl.to(["#t1", "#clcur"], { opacity: 0, duration: 0.25 }, tS);
  tl.to("#conw", { opacity: 0, scale: 0.7, x: 120, duration: 0.35, ease: "power2.in" }, tS);
  [["#tc", "clases"], ["#tr", "reels"], ["#ti", "imagenes"], ["#tp", "promos"]].forEach(([id, q], k) => {
    const t = w(q) - 0.15;
    tl.fromTo(id, { opacity: 0, y: 120, rotation: k % 2 ? 4 : -4, scale: 0.85 }, { opacity: 1, y: 0, rotation: k % 2 ? 1.5 : -1.5, scale: 1, duration: 0.45, ease: "back.out(1.4)" }, t);
    M.sonido(t, "whip");
  });
  // «rápido y con tu estilo»
  tl.fromTo("#rap", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.35, ease: "back.out(1.8)" }, w("rapido") - 0.1);
  M.sonido(w("rapido") - 0.1, "pop");
  // «Pruébalo…»: cierre con la marca
  const tF = w("pruebalo") - 0.3;
  tl.to(["#tc", "#tr", "#ti", "#tp", "#rap"], { opacity: 0, y: -60, duration: 0.35, stagger: 0.04, ease: "power2.in" }, tF);
  tl.to("#conw", { opacity: 1, scale: 0.92, x: 0, duration: 0.8, ease: E }, tF + 0.2);
  tl.to("#con-cuerpo", { "--rz": "-24deg", "--rx": "46deg", duration: 0.8, ease: E }, tF + 0.2);
  ["CORTE", "ZOOM", "SUBS", "SFX", "EXPORTAR"].forEach((n) => tl.to("#pad-" + n, { background: "#2b2b32", boxShadow: "none", color: "#8a8a94", duration: 0.3 }, tF));
  tl.fromTo("#wm", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.6, ease: E }, tF + 0.35);
  tl.fromTo("#sub1", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5, ease: E }, tF + 0.6);
  M.sonido(tF + 0.35, "exito");
  tl.to("#mundo", { scale: 1.04, x: -40, y: -20, duration: DUR - tF, ease: "sine.inOut" }, tF);
  tl.to("#conw", { y: -16, duration: 1.6, ease: "sine.inOut", yoyo: true, repeat: 1 }, tF + 1.0);
});
