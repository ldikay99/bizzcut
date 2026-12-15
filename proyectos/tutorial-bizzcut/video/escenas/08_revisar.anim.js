Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const aparece = (sel, t, disp = "flex") => { M.on(sel, t, disp); tl.fromTo(sel, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 }, t); };
  const ocultar = (sels, t) => sels.forEach((s) => M.off(s, t));
  const herr = (id, t0, t1) => {
    aparece("#" + id, t0);
    tl.to("#" + id + "-sp", { rotation: 540, duration: t1 - t0, ease: "none" }, t0);
    tl.set("#" + id + "-sp", { opacity: 0 }, t1); tl.fromTo("#" + id + "-ok", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.2, ease: "back.out(2)" }, t1);
    M.sonido(t1, "tic");
  };
  // «antes de entregarte nada»
  aparece("#th", w("antes") - 0.2);
  tl.to("#th-b", { rotation: 180, duration: 1.6, ease: "none" }, w("antes") - 0.2);
  // «revisa su propio trabajo fotograma por fotograma»: la hoja real de la promo
  const tR = w("revisa") - 0.3;
  M.off("#th", tR);
  aparece("#rv", tR, "block");
  M.cam("cam", tR, 1.28, { x: 893, y: 470 }, 0.8);
  const tA = tR + 0.35, tB = w("fotograma", 2) + 0.6;
  // dos filas: la línea barre cada fila; cada miniatura se marca al pasar
  const fila = (k0, a, b) => {
    tl.fromTo("#scan", { x: 0, y: (k0 / 12) * 0 }, { x: 600, duration: b - a, ease: "none" }, a);
    for (let k = k0; k < k0 + 12; k++) tl.fromTo(`#tl${k} .tk`, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.15 }, a + ((k - k0) / 12) * (b - a));
  };
  const mid = (tA + tB) / 2;
  fila(0, tA, mid);
  tl.set("#scan", { top: "50%" }, mid);
  fila(12, mid, tB);
  // un fotograma con un problema: se marca y se corrige
  tl.to("#tl16 .bad", { opacity: 1, duration: 0.1 }, mid + 0.6); tl.set("#tl16 .tk", { opacity: 0 }, mid + 0.6);
  M.sonido(mid + 0.6, "error", { db: -6 });
  aparece("#rvf", mid + 0.7);
  tl.to("#tl16 .bad", { opacity: 0, duration: 0.2 }, tB - 0.2); tl.to("#tl16 .tk", { opacity: 1, duration: 0.15 }, tB - 0.2);
  tl.to("#scan", { opacity: 0, duration: 0.2 }, tB);
  tl.fromTo("#rvn", { innerText: 0 }, { innerText: 900, snap: { innerText: 1 }, duration: tB - tA, ease: "none" }, tA);
  M.exito(tB);
  // «se lo dices como a tu editor»: tres pedidos cortos
  M.cam("cam", w("dices") - 0.3, 1.3, { x: 893, y: 560 }, 0.8);
  const pedido = (u, k, t) => { aparece(u, t); M.sonido(t, "envio"); aparece(k, t + 0.4, "inline-flex"); M.sonido(t + 0.4, "tic"); };
  pedido("#u1", "#k1", w("titular") - 0.15);
  pedido("#u2", "#k2", w("quita") - 0.1);
  pedido("#u3", "#k3", w("cambia") - 0.1);
  // «le pides que lo guarde como estilo»
  const tP = w("pides") - 0.7;
  tl.set("#cc-ph", { opacity: 0 }, tP);
  const fT = M.type("#cc-tx", tP, 0.03);
  M.enter(fT + 0.08);
  tl.set("#cc-tx", { display: "none" }, fT + 0.12); tl.set("#cc-ph", { opacity: 1 }, fT + 0.12);
  aparece("#u4", fT + 0.12);
  ocultar(["#u0", "#a0", "#f0", "#rv"], fT + 0.12);
  herr("t1", fT + 0.3, w("estilo") + 0.25);
  herr("t2", w("estilo") + 0.1, w("asi") + 0.1);
  aparece("#a1", w("asi") + 0.2, "block");
  // «la próxima vez sale igual de bien… tu editor aprende contigo»
  ocultar(["#u1", "#k1", "#u2", "#k2", "#u3", "#k3"], w("proxima") - 0.1);
  aparece("#sl", w("proxima") - 0.1, "block");
  tl.fromTo("#sl5", { backgroundColor: "rgba(217,119,87,0)" }, { backgroundColor: "rgba(217,119,87,.14)", duration: 0.4, yoyo: true, repeat: 3 }, w("sale"));
  M.sonido(w("sale"), "exito");
  M.cam("cam", w("editor", 2) - 0.4, 1.1, { x: 893, y: 520 }, 1.4);
});
