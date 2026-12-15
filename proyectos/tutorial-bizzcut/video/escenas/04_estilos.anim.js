Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const K = ["caso", "producto", "tutorial", "reel", "promo", "img"];
  const pt = M.medir({ comp: "#hc", msgs: ["#c2-msgs", 0.5, 0] });
  M.curIn("cur", 0, { x: 1180, y: 760 });
  // se abre la carpeta de estilos (Finder sobre la app)
  const t0 = w("lo") + 0.05;
  M.cambiarApp(t0, { menubar: "#mbc" }, { menubar: "#mbf" }, 0.2);
  tl.fromTo("#fdwrap", { opacity: 0, scale: 0.97, transformOrigin: "50% 50%" }, { opacity: 1, scale: 1, duration: 0.35, ease: "power2.out" }, t0);
  M.sonido(t0, "ventana");
  tl.to("#cur", { opacity: 0, duration: 0.2 }, t0 + 0.3);
  // «sus estilos»: entran las seis miniaturas
  const tE = w("estilos") - 0.15;
  K.forEach((k, i) => { tl.fromTo("#it-" + k, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.3, ease: "power2.out" }, tE + i * 0.09); });
  M.sonido(tE, "pop");
  M.cam("cam", w("cada") - 0.2, 1.12, { x: 768, y: 470 }, 1.4);
  // cada estilo, en su palabra
  const T = [w("reels") - 0.08, w("videos") - 0.08, w("tutoriales") - 0.08, w("reels", 2) - 0.08, w("promos") - 0.08, w("imagenes") - 0.08];
  tl.to("#g-ph", { opacity: 0, duration: 0.2 }, T[0] - 0.1);
  K.forEach((k, i) => {
    const t = T[i];
    if (i) { tl.set("#it-" + K[i - 1], { className: "g-it" }, t); tl.to("#pv-" + K[i - 1], { opacity: 0, duration: 0.18 }, t); tl.to("#in-" + K[i - 1], { opacity: 0, duration: 0.15 }, t); }
    tl.set("#it-" + k, { className: "g-it on" }, t);
    tl.fromTo("#pv-" + k, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.3, ease: "power2.out" }, t + 0.02);
    tl.fromTo("#in-" + k, { opacity: 0, x: 10 }, { opacity: 1, x: 0, duration: 0.25 }, t + 0.06);
    M.sonido(t, "tic");
  });
  // «Tú solo dices qué quieres»: vuelve a Claude, chat nuevo
  const tV = we("tu") - 0.2;
  M.camReset("cam", tV - 0.1, 0.5);
  tl.to("#fdwrap", { opacity: 0, scale: 0.97, duration: 0.25 }, tV);
  M.cambiarApp(tV, { menubar: "#mbf" }, { menubar: "#mbc" }, 0.2);
  tl.set("#ch1w", { opacity: 0 }, tV + 0.1); tl.set("#home", { opacity: 1 }, tV + 0.1);
  tl.set("#ca-title", { innerHTML: "" }, tV + 0.1);
  M.cam("cam", tV + 0.15, 1.32, { x: pt.comp.x, y: pt.comp.y - 30 }, 0.6);
  const tT = tV + 0.5;
  tl.set("#hc-ph", { opacity: 0 }, tT);
  const fT = M.type("#hc-tx", tT, 0.033);
  M.enter(fT + 0.1);
  const tN = fT + 0.18;
  tl.to("#home", { opacity: 0, duration: 0.15 }, tN);
  tl.to("#ch2w", { opacity: 1, duration: 0.2 }, tN);
  tl.set("#ca-title", { innerHTML: "Reel con mis tomas" }, tN);
  M.cam("cam", tN, 1.3, { x: pt.msgs.x, y: pt.msgs.y + 190 }, 0.7);
  // «BizzCut le indica a Claude qué estilo usar»
  const tI = w("indica") - 0.5;
  M.on("#t4", tI, "flex"); tl.fromTo("#t4", { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.25 }, tI);
  tl.to("#t4-sp", { rotation: 540, duration: 0.9, ease: "none" }, tI);
  tl.set("#t4-sp", { opacity: 0 }, tI + 0.9); tl.fromTo("#t4-ok", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.2, ease: "back.out(2)" }, tI + 0.9);
  M.on("#scs", w("claude") - 0.1, "flex"); tl.fromTo("#scs .sc", { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.2, stagger: 0.05 }, w("claude") - 0.1);
  const tS = w("estilo", 3) - 0.05;
  tl.to("#sc-reel", { backgroundColor: "#d97757", color: "#fff", borderColor: "#d97757", scale: 1.08, duration: 0.25, ease: "back.out(2)" }, tS);
  M.sonido(tS, "pop");
  // «y cómo hacerlo»
  M.respuesta("#a2", w("hacerlo") - 0.2); tl.fromTo("#a2", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35 }, w("hacerlo") - 0.2);
  M.cam("cam", w("hacerlo") - 0.2, 1.3, { x: pt.msgs.x, y: pt.msgs.y + 260 }, 1.0);
  // «sin mezclar uno con otro»
  tl.to(["#sc-caso", "#sc-producto", "#sc-tutorial", "#sc-promo", "#sc-img"], { opacity: 0.3, duration: 0.35, stagger: 0.04 }, w("mezclar") - 0.1);
  tl.to(["#sc-caso", "#sc-producto", "#sc-tutorial", "#sc-promo", "#sc-img"], { textDecoration: "line-through", duration: 0.01 }, w("mezclar"));
});
