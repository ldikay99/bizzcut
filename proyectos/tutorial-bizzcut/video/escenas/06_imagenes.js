const DUR = 27.3333, INI = 101.6;
const PAL = [[0.14, 0.48, "Ahora,"], [0.78, 1.38, "imágenes."], [1.54, 1.66, "Le"], [1.66, 2.04, "pido,"], [2.24, 2.6, "hazme"], [2.6, 2.8, "3"], [2.8, 3.2, "imágenes"], [3.2, 3.48, "para"], [3.48, 3.94, "Instagram"], [3.94, 4.2, "de"], [4.2, 4.78, "Biscuit."], [4.9, 5.06, "Con"], [5.06, 5.32, "el"], [5.32, 5.5, "estilo"], [5.5, 5.74, "de"], [5.74, 6.14, "imágenes,"], [6.3, 6.4, "el"], [6.4, 6.72, "producto"], [6.72, 7.08, "aparece"], [7.08, 7.34, "como"], [7.34, 7.56, "un"], [7.56, 7.86, "objeto"], [7.86, 8.28, "en"], [8.28, 8.72, "3D"], [8.72, 9.0, "con"], [9.0, 9.2, "un"], [9.2, 9.54, "titular"], [9.54, 9.9, "grande"], [9.9, 10.18, "y"], [10.18, 10.52, "colores"], [10.52, 10.74, "que"], [10.74, 10.96, "llaman"], [10.96, 11.16, "la"], [11.16, 11.52, "atención."], [11.52, 11.8, "Y"], [11.8, 11.96, "si"], [11.96, 12.22, "solo"], [12.22, 12.42, "quiero"], [12.42, 12.62, "el"], [12.62, 12.94, "objeto,"], [13.1, 13.18, "se"], [13.18, 13.36, "lo"], [13.36, 13.58, "pido"], [13.58, 13.94, "en"], [13.94, 14.5, "PNG,"], [14.72, 14.92, "sin"], [14.92, 15.32, "fondo,"], [15.52, 15.9, "listo"], [15.9, 16.06, "para"], [16.06, 16.34, "usar"], [16.34, 16.68, "donde"], [16.68, 17.12, "quiera."], [17.26, 17.58, "Parecen"], [17.58, 17.84, "hechas"], [17.84, 18.04, "con"], [18.04, 18.2, "un"], [18.2, 18.6, "generador"], [18.6, 18.82, "de"], [18.82, 19.26, "imágenes,"], [19.34, 19.52, "pero"], [19.52, 19.82, "tienen"], [19.82, 20.02, "una"], [20.02, 20.6, "ventaja"], [20.6, 21.2, "enorme,"], [21.42, 21.68, "se"], [21.68, 22.08, "editan"], [22.08, 22.4, "en"], [22.4, 22.96, "segundos."], [23.3, 23.54, "Cambias"], [23.54, 23.76, "un"], [23.76, 24.08, "texto"], [24.08, 24.28, "o"], [24.28, 24.52, "un"], [24.52, 24.8, "color"], [24.8, 25.12, "y"], [25.12, 25.48, "Biscuit"], [25.48, 25.66, "la"], [25.66, 25.94, "vuelve"], [25.94, 26.32, "a"], [26.32, 26.32, "crear"], [26.32, 26.78, "igual"], [26.78, 26.98, "de"], [26.98, 27.16, "bien."]];
const _n = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function w(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]).startsWith(qq) && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra ' + q + ' #' + k); }
const wf = (q, k = 1) => w(q, k, true);
function we(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]) === qq && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra exacta ' + q + ' #' + k); }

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
