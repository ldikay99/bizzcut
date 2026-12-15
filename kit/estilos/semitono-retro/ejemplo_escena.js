// El afiche del ejemplo: «Doble espresso» de Café Cometa (negocio ficticio). Lo usan la imagen y el video.
// alto: 1350 o 1920. En 1920 el afiche se encaja en la zona segura 9:16 con Pieza.encajar.
function aficheCafe(papel, alto) {
  const S = Semitono, v = alto > 1400, y0 = v ? 185 : 0;           // en 9:16 todo baja 185 px
  const k = 0.86, tx = 540 - 300 * k, ty = y0 + 700;                // escala y esquina de la taza
  const A = document.createElement('div'), B = document.createElement('div');
  A.className = 'st-tinta a'; B.className = 'st-tinta b';
  const L = v ? Pieza.encajar(papel, { x0: 55, y0: y0 + 70, x1: 1025, y1: y0 + 1285 }, { mezcla: 'multiply' }) : papel;   // 9:16: el afiche entero cabe en la zona segura
  L.append(A, B);
  const disco = S.trama(680, 680, { paso: 17, tono: (u, w) => 1.05 - Math.hypot(u - .5, w - .5) * 2.1 });
  const sombra = S.trama(440, 300, { paso: 11, angulo: 20, tono: (u, w) => (u - .35) * 1.5 });
  // ---------- tinta A (coral): sol de puntos, café, sombra de la taza, titular ----------
  A.innerHTML = `
    <div class="st-abs" id="disco" style="left:200px;top:${y0 + 440}px;width:680px;height:680px;background:currentColor;border-radius:50%;-webkit-mask:${disco} center/100% 100%;mask:${disco} center/100% 100%"></div>
    <div class="st-titular st-abs" id="tA" style="left:0;width:1080px;text-align:center;top:${y0 + 134}px;font-size:246px">Doble</div>
    <svg id="tazaA" style="left:${tx}px;top:${ty}px" width="${600 * k}" height="${460 * k}" viewBox="0 0 600 460">
      <ellipse cx="300" cy="62" rx="186" ry="26"/>
      <clipPath id="cuerpo"><path d="M92 70 L508 70 C508 250 428 352 300 352 C172 352 92 250 92 70Z"/></clipPath>
      <foreignObject x="92" y="70" width="416" height="290" clip-path="url(#cuerpo)"><div xmlns="http://www.w3.org/1999/xhtml" style="width:440px;height:300px;background:currentColor;-webkit-mask:${sombra};mask:${sombra}"></div></foreignObject>
    </svg>
    <svg style="left:0;top:0" width="1080" height="${alto}" id="estA">
      <path d="${S.estrella(940, y0 + 610, 40)}"/><path d="${S.estrella(138, y0 + 650, 22)}"/><path d="${S.estrella(905, y0 + 1040, 18)}"/>
    </svg>`;
  // ---------- tinta B (azul): marco, taza, vapor, contorno del titular, rótulos ----------
  B.innerHTML = `
    ${v ? '' : '<div class="st-marco"></div>'}
    <div class="st-rotulo st-abs" id="marca" style="left:0;width:1080px;text-align:center;top:${y0 + 76}px;font-size:40px">★ Café Cometa ★</div>
    <div class="st-titular st-abs" id="tB" style="left:-10px;width:1080px;text-align:center;top:${y0 + 126}px;font-size:246px;-webkit-text-stroke:5px var(--st-b);-webkit-text-fill-color:transparent">Doble</div>
    <div class="st-titular st-abs" id="tC" style="left:0;width:1080px;text-align:center;top:${y0 + 352}px;font-size:136px">Espresso</div>
    <svg id="vapor" style="left:${tx}px;top:${ty + 62 * k - 292 * k}px" width="${600 * k}" height="${300 * k}" viewBox="0 0 600 300">
      <path class="linea" stroke-width="20" d="M215 290 C165 230 265 190 215 130 C180 85 230 60 215 36"/>
      <path class="linea" stroke-width="20" d="M300 290 C250 220 350 170 300 100 C270 55 320 30 305 4"/>
      <path class="linea" stroke-width="20" d="M385 290 C335 230 435 190 385 130 C350 85 400 60 385 36"/>
    </svg>
    <svg id="tazaB" style="left:${tx}px;top:${ty}px" width="${600 * k}" height="${460 * k}" viewBox="0 0 600 460">
      <path d="M92 70 L508 70 C508 250 428 352 300 352 C172 352 92 250 92 70Z M114 62 a186 26 0 0 0 372 0 a186 26 0 0 0 -372 0Z" fill-rule="evenodd"/>
      <ellipse cx="300" cy="62" rx="208" ry="34" class="linea" stroke-width="12"/>
      <path class="linea" stroke-width="34" d="M500 120 C612 104 624 250 468 274"/>
      <path d="M50 384 Q300 438 550 384 L528 410 Q300 456 72 410Z"/>
    </svg>
    <svg style="left:0;top:0" width="1080" height="${alto}" id="estB">
      <path d="${S.estrella(160, y0 + 560, 32)}"/><path d="${S.estrella(930, y0 + 960, 28)}"/><path d="${S.estrella(985, y0 + 700, 15)}"/>
    </svg>
    <div class="st-cinta" id="cinta" style="left:${v ? 180 : 130}px;width:${v ? 720 : 820}px;top:${y0 + 1128}px;height:92px"><span class="st-rotulo" style="font-size:48px">Molido al momento</span></div>
    <div class="st-rotulo fino st-abs" id="hora" style="left:0;width:1080px;text-align:center;top:${y0 + 1240}px;font-size:31px">Abrimos a las 7:00 · todos los días</div>`;
  // ---------- sello: coral, encima de todo y sin mezclar (para que su texto se lea) ----------
  const sello = document.createElement('div');
  sello.className = 'st-tinta a'; sello.id = 'sello';
  sello.style.cssText = `inset:auto;left:62px;top:${y0 + 880}px;width:236px;height:236px;mix-blend-mode:normal;z-index:5`;
  sello.innerHTML = `<svg width="236" height="236" viewBox="0 0 250 250"><path d="${S.estrella(125, 125, 124, 16, 0.86)}"/></svg>
    <div class="st-rotulo st-abs" style="inset:0;display:flex;align-items:center;justify-content:center;text-align:center;font-size:40px;line-height:1.02;letter-spacing:.06em;color:var(--st-papel);white-space:normal">Recién<br>tostado</div>`;
  L.append(sello);
  gsap.set(sello, { rotation: -12 });
  S.preparar(papel);
  return { A, B, sello };
}
