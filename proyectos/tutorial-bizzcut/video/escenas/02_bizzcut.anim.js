Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const E = "power3.out";
  // la consola entra girando (cámara que orbita y se acerca)
  tl.fromTo("#conw", { x: 260, y: 520, scale: 0.6, rotation: 18, opacity: 0 }, { x: 0, y: 0, scale: 0.92, rotation: 0, opacity: 1, duration: 1.3, ease: E }, 0);
  tl.fromTo("#con-cuerpo", { "--rx": "62deg", "--rz": "-70deg" }, { "--rx": "46deg", "--rz": "-24deg", duration: 1.5, ease: E }, 0);
  M.sonido(0.05, "whoosh");
  // flotación y órbita lentas durante toda la escena
  tl.to("#con-cuerpo", { "--rz": "-16deg", "--rx": "42deg", duration: DUR - 1.5, ease: "sine.inOut" }, 1.5);
  tl.to("#conw", { y: -14, duration: 3, ease: "sine.inOut", yoyo: true, repeat: Math.floor((DUR - 1.3) / 3) - 1 }, 1.3);
  // «BizzCut» · «nuestro editor de video con inteligencia artificial»
  tl.fromTo("#wm", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.6, ease: E }, w("bizcut") - 0.1);
  M.sonido(w("bizcut") - 0.1, "pop");
  tl.fromTo("#sub1", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5, ease: E }, w("nuestro") - 0.05);
  // «y te muestro cómo usarlo de principio a fin»: lo que vas a ver
  [["#ck1", w("muestro")], ["#ck2", w("usarlo")], ["#ck3", w("principio")], ["#ck4", w("fin") - 0.1]].forEach(([s, t]) => {
    tl.fromTo(s, { opacity: 0, y: 18, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: "back.out(1.8)" }, t); M.sonido(t, "pop", { db: -6 });
  });
  // «BizzCut es un editor de video distinto»
  const t2 = w("es") - 0.2;
  tl.to(["#wm", "#sub1", "#chips"], { opacity: 0, y: -30, duration: 0.35, stagger: 0.05 }, t2);
  tl.fromTo("#t2", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.55, ease: E }, t2 + 0.25);
  tl.to("#mundo", { scale: 1.06, x: -60, y: -20, duration: 2.4, ease: "sine.inOut" }, t2);
  M.sonido(t2, "whip");
  // «Adentro tiene todo…»: de la consola salen sus piezas
  const t3 = w("adentro") - 0.15;
  tl.to("#t2", { opacity: 0, y: -30, duration: 0.3 }, t3);
  tl.fromTo("#t3", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.55, ease: E }, t3 + 0.2);
  tl.to("#mundo", { scale: 1, x: 0, y: 0, duration: 1.6, ease: "sine.inOut" }, t3);
  const sale = (id, t, rot) => {
    tl.fromTo(id, { opacity: 0, x: 700, y: -120, rotation: rot * 3, scale: 0.6 }, { opacity: 1, x: 0, y: 0, rotation: rot, scale: 1, duration: 0.7, ease: "back.out(1.3)" }, t);
    M.sonido(t, "whip"); M.sonido(t + 0.6, "pop", { db: -4 });
  };
  sale("#cd1", w("plantillas") - 0.25, -3);
  sale("#cd2", w("estilos") - 0.2, 2);
  sale("#cd3", w("instrucciones") - 0.25, -1.5);
  tl.to("#pad-SUBS", { background: "#FF7A1A", boxShadow: "0 0 34px #FF7A1A", color: "#fff", duration: 0.2 }, w("estilos") - 0.2);
  // «Tú pides y Claude edita con BizzCut»
  const t4 = we("tu") - 0.2;
  tl.to(["#t3", "#cd1", "#cd2", "#cd3"], { opacity: 0, x: -80, duration: 0.35, stagger: 0.04, ease: "power2.in" }, t4);
  tl.fromTo("#t4", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5, ease: E }, t4 + 0.2);
  tl.fromTo("#orden", { opacity: 0, y: -30, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: "back.out(1.6)" }, w("pides") - 0.1);
  M.sonido(w("pides") - 0.1, "envio");
  // el cursor de Claude entra y toca los pads, que se encienden
  tl.fromTo("#clcur", { opacity: 0, x: 1700, y: 300 }, { opacity: 1, x: 1330, y: 700, duration: 0.7, ease: "power2.out" }, w("cloud") - 0.35);
  const pad = (n, t) => { tl.to("#pad-" + n, { background: "#FF7A1A", boxShadow: "0 0 34px #FF7A1A", color: "#fff", duration: 0.12 }, t); M.sonido(t, "clic"); };
  pad("CORTE", w("edita") - 0.05); pad("ZOOM", w("edita") + 0.3); pad("SFX", w("bizcut", 3) - 0.2); pad("EXPORTAR", w("bizcut", 3) + 0.15);
  tl.to("#clcur", { x: 1420, y: 640, duration: 0.5, ease: "power1.inOut" }, w("edita") + 0.1);
  tl.fromTo("#clp", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, ease: E }, w("bizcut", 3) - 0.2);
  tl.to("#mundo", { scale: 1.05, x: -50, y: -30, duration: 2.0, ease: "sine.inOut" }, t4);
});
