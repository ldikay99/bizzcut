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
