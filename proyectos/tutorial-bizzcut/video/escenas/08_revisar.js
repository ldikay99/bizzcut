const DUR = 22.5667, INI = 147.7;
const PAL = [[0.14, 0.24, "Y"], [0.24, 0.38, "si"], [0.38, 0.58, "algo"], [0.58, 0.74, "que"], [0.74, 1.08, "me"], [1.08, 1.46, "encanta"], [1.46, 1.8, "es"], [1.8, 2.14, "que"], [2.14, 2.42, "antes"], [2.42, 2.62, "de"], [2.62, 2.96, "entregarte"], [2.96, 3.4, "nada,"], [3.68, 3.94, "Biscot"], [3.94, 4.34, "revisa"], [4.34, 4.7, "su"], [4.7, 5.06, "propio"], [5.06, 5.46, "trabajo"], [5.46, 6.18, "fotograma"], [6.18, 6.34, "por"], [6.34, 7.06, "fotograma."], [7.16, 7.32, "Y"], [7.32, 7.46, "si"], [7.46, 7.7, "algo"], [7.7, 7.98, "no"], [7.98, 8.18, "te"], [8.18, 8.5, "gusta,"], [8.66, 8.76, "se"], [8.76, 8.88, "lo"], [8.88, 9.1, "dices"], [9.1, 9.32, "como"], [9.32, 9.38, "a"], [9.38, 9.48, "tu"], [9.48, 9.84, "editor,"], [10.12, 10.26, "el"], [10.26, 10.58, "titular"], [10.58, 10.88, "más"], [10.88, 11.16, "grande,"], [11.36, 11.64, "quita"], [11.64, 11.84, "esa"], [11.84, 12.12, "toma,"], [12.44, 12.64, "cambia"], [12.64, 12.78, "este"], [12.78, 13.1, "color."], [13.36, 13.5, "Y"], [13.5, 13.76, "cuando"], [13.76, 14.0, "algo"], [14.0, 14.4, "te"], [14.4, 14.8, "encanta,"], [15.02, 15.18, "le"], [15.18, 15.34, "pides"], [15.34, 15.5, "que"], [15.5, 15.72, "lo"], [15.72, 15.94, "guarde"], [15.94, 16.2, "como"], [16.2, 16.54, "estilo."], [16.78, 17.16, "Así,"], [17.38, 17.5, "la"], [17.5, 17.86, "próxima"], [17.86, 18.22, "vez"], [18.22, 18.5, "sale"], [18.5, 19.06, "igual"], [19.06, 19.26, "de"], [19.26, 19.4, "bien"], [19.4, 19.66, "desde"], [19.66, 19.9, "el"], [19.9, 20.12, "primer"], [20.12, 20.72, "intento"], [20.72, 20.84, "y"], [20.84, 21.0, "tu"], [21.0, 21.38, "editor"], [21.38, 21.92, "aprende"], [21.92, 22.42, "contigo."]];
const _n = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function w(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]).startsWith(qq) && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra ' + q + ' #' + k); }
const wf = (q, k = 1) => w(q, k, true);
function we(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]) === qq && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra exacta ' + q + ' #' + k); }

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
