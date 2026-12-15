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
