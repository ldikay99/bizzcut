Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const pt = M.medir({ nuevo: "#ca-new", comp: "#hc" });
  const aparece = (sel, t, disp = "flex") => { M.on(sel, t, disp); tl.fromTo(sel, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 }, t); };
  const herr = (id, t0, t1) => {
    aparece("#" + id, t0);
    tl.to("#" + id + "-sp", { rotation: 540, duration: t1 - t0, ease: "none" }, t0);
    tl.set("#" + id + "-sp", { opacity: 0 }, t1); tl.fromTo("#" + id + "-ok", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.2, ease: "back.out(2)" }, t1);
    M.sonido(t1, "tic");
  };
  // «Ahora, imágenes»: chat nuevo
  M.curIn("cur", 0, { x: 980, y: 640 });
  M.curTo("cur", 0.05, pt.nuevo, 0.55);
  M.clic("cur", w("imagenes") - 0.1);
  tl.set("#ch0w", { opacity: 0 }, w("imagenes")); tl.set("#homew", { opacity: 1 }, w("imagenes")); tl.set("#ca-title", { innerHTML: "" }, w("imagenes"));
  M.cam("cam", w("pido") - 0.3, 1.32, { x: pt.comp.x, y: pt.comp.y - 30 }, 0.7);
  tl.set("#hc-ph", { opacity: 0 }, w("pido") + 0.1);
  const fT = M.type("#hc-tx", w("pido") + 0.15, 0.05);
  M.enter(fT + 0.1);
  const tE = fT + 0.18;
  tl.to("#homew", { opacity: 0, duration: 0.15 }, tE); tl.to("#chw", { opacity: 1, duration: 0.2 }, tE);
  tl.set("#ca-title", { innerHTML: "Imágenes de BizzCut para IG" }, tE);
  M.camReset("cam", tE, 0.6);
  // estilo de imágenes → las tres piezas
  herr("t1", tE + 0.2, w("estilo") + 0.1);
  aparece("#a1", w("estilo") + 0.25, "block");
  const tG = w("producto") - 0.15;
  M.on("#igs", tG, "flex");
  [1, 2, 3].forEach((k, i) => tl.fromTo("#ig" + k, { opacity: 0, y: 30, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: "back.out(1.4)" }, tG + i * 0.22));
  M.sonido(tG, "pop"); M.exito(tG + 0.5);
  // grid: abajo de los mensajes (y 358–714 lógicos); ig1 x 523–723
  M.cam("cam", w("objeto") - 0.2, 1.5, { x: 700, y: 590 }, 0.9);     // la consola en 3D
  M.cam("cam", w("titular") - 0.15, 1.7, { x: 660, y: 450 }, 0.7);   // el titular
  M.cam("cam", w("colores") - 0.15, 1.3, { x: 840, y: 540 }, 0.8);    // los tres colores
  // «Y si solo quiero el objeto… en PNG, sin fondo»
  const tP = w("objeto", 2) - 0.6;
  M.camReset("cam", tP - 0.2, 0.5);
  aparece("#u2", tP);
  M.sonido(tP, "envio");
  aparece("#fc", w("png") - 0.15);
  aparece("#pngv", w("png") + 0.2, "block");
  tl.fromTo("#pngi", { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: "power2.out" }, w("png") + 0.25);
  tl.to(".chk", { opacity: 1, duration: 0.5 }, w("sin") - 0.05);
  M.cam("cam", w("sin"), 1.25, { x: 800, y: 560 }, 0.8);
  // «parecen hechas con un generador»: detalle de la pieza
  M.cam("cam", w("parecen") - 0.1, 1.9, { x: 760, y: 560 }, 1.2);
  // «se editan en segundos»: otro pedido
  const tU = w("pero") - 0.05;
  M.camReset("cam", tU, 0.6);
  aparece("#u3", w("ventaja") - 0.1); M.sonido(w("ventaja") - 0.1, "envio");
  herr("t2", w("enorme"), w("color") - 0.2);
  const tA = w("vuelve") - 0.4;
  aparece("#ads", tA);
  tl.fromTo("#ad2", { scale: 0.9 }, { scale: 1, duration: 0.45, ease: "back.out(1.6)" }, tA);
  M.exito(tA + 0.2);
  M.cam("cam", tA + 0.1, 1.45, { x: 720, y: 540 }, 1.0);
});
