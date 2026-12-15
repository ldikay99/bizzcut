Motor.iniciar("escena", (M) => {
  const { tl } = M;
  const pt = M.medir({ comp: "#hc" });
  // la pregunta: se pide en el chat
  M.cam("cam", 0, 1.35, { x: pt.comp.x, y: pt.comp.y - 40 }, 0.01);
  tl.set("#hc-ph", { opacity: 0 }, w("editar") - 0.1);
  const fT = M.type("#hc-tx", w("editar") - 0.1, 0.045);
  M.enter(Math.min(fT + 0.08, w("cortar") - 0.2));
  // los resultados aparecen sobre la app (cámara quieta mientras corren los videos reales)
  const tV = w("cortar") - 0.25;
  M.camReset("cam", tV - 0.3, 0.4);
  tl.to("#velo", { opacity: 1, duration: 0.3 }, tV);
  const pop = (id, lab, t) => {
    tl.fromTo(id, { opacity: 0, y: 40, scale: 0.9, transformOrigin: "50% 60%" }, { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: "back.out(1.5)" }, t);
    tl.fromTo(lab, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 }, t + 0.1);
    M.sonido(t, "pop");
  };
  // «Cortar tus tomas»: la línea pierde los trozos malos
  pop("#cA", "#lA", w("cortar") - 0.05);
  ["#sg2", "#sg5", "#sg8"].forEach((s, k) => {
    const t = w("tomas") + 0.05 + k * 0.18;
    tl.to(s, { flexGrow: 0, opacity: 0, marginLeft: -3, duration: 0.25, ease: "power2.in" }, t); M.sonido(t, "clic", { db: -6 });
  });
  tl.to("#cAm", { opacity: 1, duration: 0.2 }, w("tomas") + 0.6);
  // «ponerle subtítulos»: reel real con subtítulos
  pop("#cB", "#lB", w("subtitulos") - 0.05);
  // «crear imágenes para Instagram»
  tl.fromTo("#lC", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 }, w("imagenes"));
  [0, 1, 2].forEach((k) => {
    const t = w("crear") + k * 0.15;
    tl.fromTo("#ig" + k, { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: 0.35, ease: "back.out(1.5)" }, t); M.sonido(t, "pop", { db: -6 });
  });
  // «o una promo animada de tu producto»
  pop("#cD", "#lD", w("promo") - 0.05);
  // el último fotograma real queda debajo cuando termina el video incrustado
  tl.set(["#fB", "#fD"], { opacity: 1 }, w("todo") - 0.1);
  // «todo hablando con Claude»: todo vuelve al chat
  const tT = w("todo") - 0.05;
  const ids = ["#cA", "#cB", "#cC", "#cD"];
  ids.forEach((id, k) => tl.to(id, { x: () => 0, scale: 0.15, opacity: 0, duration: 0.45, ease: "power2.in" }, tT + k * 0.05));
  tl.to(["#lA", "#lB", "#lC", "#lD"], { opacity: 0, duration: 0.2 }, tT);
  tl.to("#cA", { x: 380, y: 60 }, tT); tl.to("#cB", { x: 120, y: 40 }, tT + 0.05);
  tl.to("#cC", { x: -150, y: 40 }, tT + 0.1); tl.to("#cD", { x: -460, y: 40 }, tT + 0.15);
  M.sonido(tT, "whoosh");
  tl.to("#velo", { opacity: 0, duration: 0.4 }, tT + 0.25);
  M.cam("cam", tT + 0.3, 1.25, { x: pt.comp.x, y: pt.comp.y - 40 }, 0.8);
  tl.fromTo("#hc", { boxShadow: "0 0 0 0 rgba(217,119,87,0)" }, { boxShadow: "0 0 0 8px rgba(217,119,87,.25)", duration: 0.3, yoyo: true, repeat: 1 }, w("claude") - 0.1);
  M.sonido(w("claude") - 0.1, "exito", { db: -4 });
});
