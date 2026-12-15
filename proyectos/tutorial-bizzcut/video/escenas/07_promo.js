const DUR = 18.7667, INI = 128.93333333333334;
const PAL = [[0.167, 0.247, "Y"], [0.247, 0.447, "si"], [0.447, 0.627, "quieres"], [0.627, 0.807, "un"], [0.807, 1.147, "video"], [1.147, 1.747, "promocional"], [1.747, 2.087, "sin"], [2.087, 2.327, "salir"], [2.327, 2.567, "en"], [2.567, 2.827, "cámara,"], [3.107, 3.247, "le"], [3.247, 3.427, "pido"], [3.427, 3.607, "a"], [3.607, 3.807, "Claude"], [3.807, 4.147, "una"], [4.147, 4.407, "promo"], [4.407, 4.807, "animada"], [4.807, 4.967, "de"], [4.967, 5.167, "mi"], [5.167, 5.547, "producto."], [5.787, 6.267, "Biscuit"], [6.267, 6.507, "la"], [6.507, 6.667, "arma"], [6.667, 6.927, "con"], [6.927, 7.347, "movimiento"], [7.347, 7.627, "de"], [7.627, 7.867, "cámara,"], [8.187, 8.407, "el"], [8.407, 8.707, "producto"], [8.707, 9.027, "como"], [9.027, 9.767, "protagonista,"], [10.007, 10.367, "efectos"], [10.367, 10.507, "de"], [10.507, 10.787, "sonidos"], [10.787, 11.627, "sincronizados"], [11.627, 11.827, "y"], [11.827, 12.107, "un"], [12.107, 12.407, "cierre"], [12.407, 12.647, "que"], [12.647, 12.947, "invita"], [12.947, 13.127, "a"], [13.127, 13.707, "comentar."], [13.707, 13.967, "Y"], [13.967, 14.127, "no"], [14.127, 14.427, "solo"], [14.427, 14.647, "me"], [14.647, 14.847, "entrega"], [14.847, 14.987, "el"], [14.987, 15.327, "video,"], [15.667, 15.907, "también"], [15.907, 16.047, "me"], [16.047, 16.267, "deja"], [16.267, 16.647, "listo"], [16.647, 16.807, "el"], [16.807, 17.087, "producto"], [17.087, 17.387, "para"], [17.387, 17.907, "enviarlo"], [17.907, 17.987, "a"], [17.987, 18.127, "quien"], [18.127, 18.367, "lo"], [18.367, 18.687, "pida."]];
const _n = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function w(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]).startsWith(qq) && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra ' + q + ' #' + k); }
const wf = (q, k = 1) => w(q, k, true);
function we(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]) === qq && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra exacta ' + q + ' #' + k); }

Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const pt = M.medir({ nuevo: "#ca-new", comp: "#hc", msgs: ["#ch-msgs", 0.5, 0], f2: "#f2-b0" });
  const aparece = (sel, t, disp = "flex") => { M.on(sel, t, disp); tl.fromTo(sel, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 }, t); };
  // chat nuevo y el pedido
  M.curIn("cur", 0, { x: 1000, y: 600 });
  M.curTo("cur", 0.1, pt.nuevo, 0.5);
  M.clic("cur", 0.7);
  M.cam("cam", 1.0, 1.32, { x: pt.comp.x, y: pt.comp.y - 30 }, 1.6);
  tl.set("#hc-ph", { opacity: 0 }, w("pido") - 0.05);
  const fT = M.type("#hc-tx", w("pido"), 0.037);
  M.enter(fT + 0.08);
  const tE = fT + 0.15;
  tl.to("#homew", { opacity: 0, duration: 0.15 }, tE); tl.to("#chw", { opacity: 1, duration: 0.2 }, tE);
  tl.set("#ca-title", { innerHTML: "Promo de BizzSound" }, tE);
  M.cam("cam", tE, 1.3, { x: pt.msgs.x, y: pt.msgs.y + 160 }, 0.5);
  M.on("#ps", tE + 0.1); M.on("#r1", tE + 0.1);
  tl.fromTo("#ps", { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.25 }, tE + 0.1);
  tl.to("#r1-sp", { rotation: 360, duration: 0.5, ease: "none" }, tE + 0.1);
  tl.set("#r1-sp", { opacity: 0 }, tE + 0.6); tl.set("#r1-ok", { opacity: 1 }, tE + 0.6);
  // «BizzCut la arma»: se abre la promo real
  const tQ = w("arma") - 0.2;
  M.camReset("cam", tQ - 0.2, 0.35);
  tl.to("#velo", { opacity: 1, duration: 0.3 }, tQ);
  M.cambiarApp(tQ, { menubar: "#mbc" }, { menubar: "#mbq" }, 0.15);
  tl.fromTo("#qtwrap", { opacity: 0, scale: 0.95, transformOrigin: "50% 50%" }, { opacity: 1, scale: 1, duration: 0.3, ease: "power2.out" }, tQ);
  M.sonido(tQ, "ventana");
  tl.to("#cur", { opacity: 0, duration: 0.15 }, tQ);
  const lab = (id, t) => { tl.fromTo(id, { opacity: 0, x: id === "#lb3" || id === "#lb4" ? 16 : -16 }, { opacity: 1, x: 0, duration: 0.35, ease: "power2.out" }, t); M.sonido(t, "pop", { db: -6 }); };
  lab("#lb1", w("movimiento") - 0.1);
  lab("#lb2", w("protagonista") - 0.25);
  lab("#lb3", w("efectos") - 0.1);
  tl.fromTo("#sfxh", { x: 0 }, { x: 284, duration: 13.6 - 6.6, ease: "none" }, 6.6);
  lab("#lb4", w("cierre") - 0.1);
  tl.set("#qtf", { opacity: 1 }, 13.6);
  // «Y no solo me entrega el video»
  const tC = w("solo") - 0.3;
  tl.to("#qtwrap", { opacity: 0, scale: 0.96, duration: 0.25 }, tC);
  tl.to("#velo", { opacity: 0, duration: 0.25 }, tC);
  M.cambiarApp(tC, { menubar: "#mbq" }, { menubar: "#mbc" }, 0.15);
  aparece("#a1", tC + 0.1, "block");
  aparece("#f1", w("entrega") - 0.1);
  M.cam("cam", tC + 0.1, 1.3, { x: pt.msgs.x, y: pt.msgs.y + 220 }, 0.6);
  aparece("#f2", w("tambien") - 0.1);
  M.sonido(w("tambien") - 0.1, "archivo");
  // el producto: la carpeta real
  M.curIn("cur", w("tambien"), { x: pt.f2.x + 40, y: pt.f2.y + 60 });
  M.curTo("cur", w("tambien") + 0.05, pt.f2, 0.3);
  M.clic("cur", w("deja"));
  M.camReset("cam", w("deja"), 0.4);
  M.cambiarApp(w("deja") + 0.1, { menubar: "#mbc" }, { menubar: "#mbf" }, 0.15);
  tl.fromTo("#fdwrap", { opacity: 0, scale: 0.96, transformOrigin: "50% 40%" }, { opacity: 1, scale: 1, duration: 0.3, ease: "power2.out" }, w("deja") + 0.1);
  tl.to("#cur", { opacity: 0, duration: 0.15 }, w("deja") + 0.3);
  M.cam("cam", w("producto", 3), 1.22, { x: 770, y: 400 }, 1.2);
  tl.to("#bfl", { backgroundColor: "#0a7aff", color: "#fff", duration: 0.01 }, w("enviarlo") - 0.1);
});
