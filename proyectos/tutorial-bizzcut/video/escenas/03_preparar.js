const DUR = 14.8, INI = 33.4;
const PAL = [[0.1, 0.26, "Para"], [0.26, 0.7, "empezar,"], [0.96, 1.2, "abrimos"], [1.2, 1.34, "la"], [1.34, 1.5, "app"], [1.5, 1.72, "de"], [1.72, 1.94, "Cloud"], [1.94, 2.16, "y"], [2.16, 2.34, "le"], [2.34, 2.5, "damos"], [2.5, 2.72, "la"], [2.72, 3.14, "carpeta"], [3.14, 3.26, "de"], [3.26, 3.76, "BizCut."], [4.02, 4.14, "Le"], [4.14, 4.7, "pedimos,"], [5.08, 5.32, "prepara"], [5.32, 5.78, "BizCut"], [5.78, 6.04, "para"], [6.04, 6.64, "editar."], [6.76, 7.06, "Cloud"], [7.06, 7.36, "lee"], [7.36, 7.68, "cómo"], [7.68, 8.08, "funciona"], [8.08, 8.4, "nuestro"], [8.4, 8.84, "editor,"], [9.3, 9.46, "instala"], [9.46, 9.66, "lo"], [9.66, 9.92, "que"], [9.92, 10.26, "necesita"], [10.26, 10.54, "y"], [10.54, 10.76, "nos"], [10.76, 11.02, "avisa"], [11.02, 11.28, "cuando"], [11.28, 11.52, "está"], [11.52, 12.02, "listo,"], [12.06, 12.3, "sin"], [12.3, 12.82, "comandos"], [12.82, 12.98, "y"], [12.98, 13.24, "sin"], [13.24, 13.88, "configurar"], [13.88, 14.2, "nada"], [14.2, 14.38, "a"], [14.38, 14.6, "mano."]];
const _n = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function w(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]).startsWith(qq) && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra ' + q + ' #' + k); }
const wf = (q, k = 1) => w(q, k, true);
function we(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]) === qq && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra exacta ' + q + ' #' + k); }

Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const pt = M.medir({ dock: "#dk-cl", code: "#ca-nv-code", sel: "#hc-fold", fila: "#dl-r0", ok: "#dl-ok", comp: "#hc", chat: ["#ch-msgs", 0.5, 0] },
    { mostrar: [] });
  // abrir la app desde el Dock
  M.curIn("cur", 0.05, { x: 640, y: 430 });
  M.curTo("cur", 0.45, { x: pt.dock.x + 2, y: pt.dock.y - 4 }, 0.8);
  const tA = w("app") - 0.05;
  M.clic("cur", tA);
  tl.to("#dk-cl", { y: -18, duration: 0.22, ease: "power2.out", yoyo: true, repeat: 1 }, tA + 0.05);
  tl.set("#dk-cl-dot", { opacity: 1 }, tA + 0.1);
  tl.fromTo("#appw", { opacity: 0, scale: 0.96, transformOrigin: "50% 80%" }, { opacity: 1, scale: 1, duration: 0.35, ease: "power2.out" }, tA + 0.45);
  M.cambiarApp(tA + 0.45, { menubar: "#mb" }, { menubar: "#mbc" }, 0.2);
  tl.set("#dk", { opacity: 0 }, tA + 0.8);
  // «le damos la carpeta de BizzCut»: Code → Seleccionar carpeta → bizzcut → Abrir
  const tC = w("damos") - 0.25;
  M.curTo("cur", tA + 0.55, pt.code, 0.5);
  M.clic("cur", tC);
  tl.set("#ca-nv-chats", { className: "ca-nv" }, tC + 0.05); tl.set("#ca-nv-code", { className: "ca-nv on" }, tC + 0.05);
  M.curTo("cur", tC + 0.1, pt.sel, 0.4);
  const tS = w("carpeta") - 0.1;
  M.clic("cur", tS);
  tl.fromTo("#dlg", { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: 0.25, ease: "power2.out" }, tS + 0.12);
  M.sonido(tS + 0.12, "dialogo");
  M.curTo("cur", tS + 0.2, pt.fila, 0.35);
  M.clic("cur", tS + 0.6);
  tl.set("#dl-r0", { background: "#0a7aff", color: "#fff" }, tS + 0.62);
  M.curTo("cur", tS + 0.7, pt.ok, 0.35);
  const tO = tS + 1.12;
  M.clic("cur", tO);
  tl.to("#dlg", { opacity: 0, duration: 0.15 }, tO + 0.08);
  tl.set("#hc-f0", { display: "none" }, tO + 0.1); tl.set("#hc-f1", { display: "inline-flex" }, tO + 0.1);
  tl.fromTo("#hc-fold", { scale: 0.85 }, { scale: 1, duration: 0.25, ease: "back.out(2)" }, tO + 0.1);
  tl.set("#hc-ph", { opacity: 1 }, tO + 0.12);
  tl.set("#hc-ph", { innerHTML: "Describe una tarea o pide algo…" }, tO + 0.12);
  // zoom a la caja y «prepara BizzCut para editar»
  M.cam("cam", w("pedimos") - 0.3, 1.32, { x: pt.comp.x, y: pt.comp.y - 30 }, 1.0);
  const tT = w("pedimos") + 0.45;
  tl.set("#hc-ph", { opacity: 0 }, tT);
  const fT = M.type("#hc-tx", tT, 0.045);
  tl.set("#hc-send", { scale: 0.9 }, w("editar") - 0.05); tl.set("#hc-send", { scale: 1 }, w("editar") + 0.08);
  M.enter(w("editar") - 0.05);
  // pasa a la conversación
  const tE = w("editar") + 0.12;
  tl.to("#home", { opacity: 0, duration: 0.18 }, tE);
  tl.to("#chatw", { opacity: 1, duration: 0.25 }, tE + 0.05);
  tl.set("#ca-title", { innerHTML: "Preparar BizzCut para editar" }, tE + 0.05);
  M.cam("cam", tE, 1.3, { x: pt.chat.x, y: pt.chat.y + 200 }, 0.8);
  M.cam("cam", w("instala") - 0.3, 1.3, { x: pt.chat.x, y: pt.chat.y + 330 }, 1.6);
  // lee
  const herr = (id, t0, t1) => {
    M.on("#" + id, t0, "flex"); tl.fromTo("#" + id, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.25 }, t0);
    tl.to("#" + id + "-sp", { rotation: 720, duration: t1 - t0, ease: "none" }, t0);
    tl.set("#" + id + "-sp", { opacity: 0 }, t1); tl.fromTo("#" + id + "-ok", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.2, ease: "back.out(2)" }, t1);
    M.sonido(t1, "tic");
  };
  herr("t1", w("lee") - 0.1, w("funciona"));
  herr("t2", w("funciona") - 0.25, w("editor") + 0.05);
  herr("t3", w("editor") - 0.15, w("instala") - 0.05);
  // instala
  const tI = w("instala") - 0.1;
  M.on("#ps", tI); tl.fromTo("#ps", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 }, tI);
  [["p1", tI + 0.05, w("necesita") + 0.05], ["p2", w("necesita") - 0.1, w("avisa") - 0.15], ["p3", w("nos") - 0.05, w("avisa") + 0.25]].forEach(([id, a, b]) => {
    M.on("#" + id, a); tl.fromTo("#" + id, { opacity: 0 }, { opacity: 1, duration: 0.2 }, a);
    tl.to("#" + id + "-sp", { rotation: 540, duration: b - a, ease: "none" }, a);
    tl.set("#" + id + "-sp", { opacity: 0 }, b); tl.fromTo("#" + id + "-ok", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.2, ease: "back.out(2)" }, b);
    M.sonido(b, "tic");
  });
  // avisa que está listo
  const tL = w("listo") - 0.35;
  M.respuesta("#a1", tL); tl.fromTo("#a1", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35 }, tL);
  M.on("#okp", tL + 0.35, "inline-flex"); tl.fromTo("#okp", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2)" }, tL + 0.35);
  M.exito(tL + 0.4);
  // «sin comandos y sin configurar nada a mano»: se ve la app entera, nada más que la conversación
  M.camReset("cam", w("comandos") + 0.2, 1.4);
  M.curTo("cur", w("comandos") + 0.4, { x: 1180, y: 760 }, 1.2);
});
