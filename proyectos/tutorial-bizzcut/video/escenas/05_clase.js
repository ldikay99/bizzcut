const DUR = 31.8, INI = 69.8;
const PAL = [[0.14, 0.44, "Empecemos"], [0.44, 0.7, "por"], [0.7, 0.78, "lo"], [0.78, 1.08, "más"], [1.08, 1.38, "común,"], [1.66, 2.02, "editar"], [2.02, 2.22, "un"], [2.22, 2.56, "video."], [2.86, 3.0, "Grave"], [3.0, 3.26, "una"], [3.26, 3.5, "clase"], [3.5, 3.8, "en"], [3.8, 4.18, "varias"], [4.18, 4.54, "tomas,"], [4.7, 4.82, "con"], [4.82, 5.7, "repeticiones,"], [6.02, 6.34, "pausas"], [6.34, 6.62, "y"], [6.62, 7.14, "muchos"], [7.14, 7.68, "errores,"], [7.76, 8.0, "como"], [8.0, 8.2, "nos"], [8.2, 8.44, "pasa"], [8.44, 8.58, "a"], [8.58, 8.88, "todos."], [9.12, 9.34, "Le"], [9.34, 9.5, "paso"], [9.5, 9.74, "las"], [9.74, 10.0, "tomas"], [10.0, 10.08, "a"], [10.08, 10.42, "Claude"], [10.42, 10.6, "y"], [10.6, 10.8, "le"], [10.8, 11.02, "digo,"], [11.26, 11.48, "arma"], [11.48, 11.72, "la"], [11.72, 11.98, "clase"], [11.98, 12.28, "y"], [12.28, 12.58, "ponle"], [12.58, 12.94, "apoyos"], [12.94, 13.66, "visuales."], [13.76, 14.3, "Biscut"], [14.3, 14.82, "escucha"], [14.82, 15.14, "cada"], [15.14, 15.44, "toma,"], [15.44, 16.06, "Encuentra"], [16.06, 16.24, "la"], [16.24, 16.6, "mejor"], [16.6, 16.98, "versión"], [16.98, 17.24, "de"], [17.24, 17.48, "cada"], [17.48, 17.84, "frase,"], [18.12, 18.3, "quita"], [18.3, 18.5, "los"], [18.5, 18.94, "silencios"], [18.94, 19.1, "y"], [19.1, 19.16, "lo"], [19.16, 19.38, "que"], [19.38, 19.68, "sobra"], [19.68, 20.02, "y"], [20.02, 20.24, "crea"], [20.24, 20.52, "videos"], [20.52, 20.74, "de"], [20.74, 21.0, "apoyo"], [21.0, 21.88, "sincronizados"], [21.88, 22.02, "con"], [22.02, 22.18, "lo"], [22.18, 22.26, "que"], [22.26, 22.42, "voy"], [22.42, 22.9, "diciendo."], [23.18, 23.28, "Yo"], [23.28, 23.52, "quedo"], [23.52, 23.64, "en"], [23.64, 23.82, "una"], [23.82, 24.16, "esquina"], [24.16, 24.34, "y"], [24.34, 24.52, "en"], [24.52, 24.82, "pantalla"], [24.82, 25.04, "se"], [25.04, 25.18, "ve"], [25.18, 25.56, "justo"], [25.56, 25.74, "lo"], [25.74, 25.84, "que"], [25.84, 26.04, "estoy"], [26.04, 26.78, "explicando."], [26.92, 26.96, "Lo"], [26.96, 27.16, "que"], [27.16, 27.34, "antes"], [27.34, 27.58, "me"], [27.58, 27.96, "tomaba"], [27.96, 28.28, "horas"], [28.28, 28.5, "de"], [28.5, 28.94, "edición"], [28.94, 29.16, "y"], [29.16, 29.64, "dinero,"], [29.96, 30.24, "ahora"], [30.24, 30.52, "sale"], [30.52, 30.92, "en"], [30.92, 31.38, "minutos."]];
const _n = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function w(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]).startsWith(qq) && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra ' + q + ' #' + k); }
const wf = (q, k = 1) => w(q, k, true);
function we(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]) === qq && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra exacta ' + q + ' #' + k); }

Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const pt = M.medir({ tk0: "#tk0", tk4: "#tk4", tks: [".tks", 0.5, 0.5], comp: "#hc", drop: ["#hc", 0.72, 0.4], msgs: ["#ch-msgs", 0.5, 0], abrir: "#fc-b0" });
  // la carpeta con las tomas
  M.curIn("cur", 0, { x: 1100, y: 600 });
  tl.fromTo("#fdwrap", { opacity: 0, scale: 0.97, transformOrigin: "30% 40%" }, { opacity: 1, scale: 1, duration: 0.35, ease: "power2.out" }, 0.05);
  M.sonido(0.05, "ventana");
  M.cam("cam", w("editar") - 0.4, 1.28, { x: 424, y: 300 }, 1.2);
  const tG = w("clase") - 0.25;
  [0, 1, 2, 3, 4].forEach((k) => tl.fromTo("#tk" + k, { opacity: 0, y: 12, scale: 0.92 }, { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: "back.out(1.6)" }, tG + k * 0.14));
  M.sonido(tG, "pop");
  // repeticiones, pausas y errores sobre la onda real de la primera toma
  const tO = w("varias") - 0.1;
  tl.fromTo("#onda", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.35 }, tO);
  M.cam("cam", tO, 1.28, { x: 470, y: 520 }, 1.0);
  tl.to(["#mr1", "#mr2"], { opacity: 1, duration: 0.25, stagger: 0.18 }, w("repeticiones") - 0.05);
  tl.to("#mkp .mk", { opacity: 1, duration: 0.2, stagger: 0.06 }, w("pausas") - 0.05);
  tl.to(["#me1", "#me2"], { opacity: 1, duration: 0.25, stagger: 0.18 }, w("errores") - 0.1);
  M.sonido(w("errores"), "error", { db: -8 });
  // «Le paso las tomas a Claude»: seleccionar todo y arrastrar a la caja de Claude
  M.camReset("cam", w("paso") - 0.6, 0.6);
  tl.to("#onda", { opacity: 0, duration: 0.2 }, w("paso") - 0.4);
  M.curTo("cur", w("paso") - 0.6, pt.tk0, 0.45);
  const tS = w("paso") - 0.1;
  M.clic("cur", tS);
  [0, 1, 2, 3, 4].forEach((k) => tl.set("#tk" + k, { className: "tk on" }, tS + 0.05 + k * 0.03));
  M.sonido(tS + 0.1, "atajo");
  M.arrastrar("#ghost", "cur", pt.tk0, pt.drop, w("tomas", 2) - 0.25, 0.75);
  const tD = w("tomas", 2) + 0.65;
  tl.to("#ghost", { opacity: 0, duration: 0.15 }, tD);
  tl.to("#fdwrap", { opacity: 0, duration: 0.25 }, tD + 0.05);
  M.cambiarApp(tD + 0.05, { menubar: "#mbf" }, { menubar: "#mbc" }, 0.2);
  tl.fromTo("#hc-adj", { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.25 }, tD);
  // «arma la clase y ponle apoyos visuales»
  M.cam("cam", w("digo") - 0.4, 1.32, { x: pt.comp.x, y: pt.comp.y - 30 }, 0.7);
  tl.set("#hc-ph", { opacity: 0 }, w("digo") + 0.1);
  const fT = M.type("#hc-tx", w("digo") + 0.15, 0.036);
  M.enter(fT + 0.12);
  const tE = fT + 0.2;
  tl.to("#home", { opacity: 0, duration: 0.15 }, tE);
  tl.to("#chw", { opacity: 1, duration: 0.2 }, tE);
  tl.set("#ca-title", { innerHTML: "Clase del Día 3 con apoyos" }, tE);
  M.cam("cam", tE, 1.3, { x: pt.msgs.x, y: pt.msgs.y + 190 }, 0.7);
  M.on("#ps", tE + 0.3); tl.fromTo("#ps", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 }, tE + 0.3);
  const paso = (id, a, b) => {
    M.on("#" + id, a); tl.fromTo("#" + id, { opacity: 0 }, { opacity: 1, duration: 0.2 }, a);
    tl.to("#" + id + "-sp", { rotation: 360 * Math.max(1, Math.round(b - a)), duration: b - a, ease: "none" }, a);
    tl.set("#" + id + "-sp", { opacity: 0 }, b); tl.fromTo("#" + id + "-ok", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.2, ease: "back.out(2)" }, b);
    M.sonido(b, "tic");
  };
  // escucha cada toma
  paso("r1", w("escucha") - 0.2, w("encuentra") - 0.05);
  tl.fromTo("#mscan", { x: 0 }, { x: 560, duration: w("encuentra") - w("escucha") + 0.1, ease: "none" }, w("escucha") - 0.2);
  tl.to("#mscan", { opacity: 0, duration: 0.15 }, w("encuentra") - 0.05);
  paso("r2", w("encuentra") - 0.05, w("frase") + 0.3);
  paso("r3", w("quita") - 0.1, w("sobra") + 0.3);
  paso("r4", w("crea") - 0.1, w("diciendo") + 0.1);
  for (let k = 1; k <= 8; k++) tl.fromTo("#ap" + k, { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.25, ease: "back.out(2)" }, we("apoyo") - 0.1 + (k - 1) * 0.17);
  M.cam("cam", w("crea") - 0.2, 1.3, { x: pt.msgs.x, y: pt.msgs.y + 300 }, 1.2);
  paso("r5", w("yo") - 0.15, w("esquina") - 0.1);
  // el resultado y abrirlo
  const tR = w("esquina") - 0.25;
  M.on("#fc", tR, "flex"); tl.fromTo("#fc", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 }, tR);
  M.exito(tR + 0.1);
  M.camReset("cam", tR + 0.1, 0.5);
  M.curTo("cur", tR - 0.4, pt.abrir, 0.6);
  const tA = tR + 0.45;
  M.clic("cur", tA);
  M.cambiarApp(tA + 0.05, { menubar: "#mbc" }, { menubar: "#mbq" }, 0.15);
  tl.fromTo("#qtwrap", { opacity: 0, scale: 0.96, transformOrigin: "40% 45%" }, { opacity: 1, scale: 1, duration: 0.3, ease: "power2.out" }, tA + 0.1);
  tl.to("#cur", { opacity: 0, duration: 0.2 }, tA + 0.5);
  // «ahora sale en minutos»
  tl.fromTo("#noti", { opacity: 0, x: 30 }, { opacity: 1, x: 0, duration: 0.4, ease: "power2.out" }, w("ahora") - 0.1);
  M.sonido(w("ahora") - 0.1, "notificacion");
});
