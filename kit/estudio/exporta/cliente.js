// Corre DENTRO de la página que se exporta. Pide cada segundo a la pieza, lee su lienzo y manda el cuadro a Node.
// 1. El lienzo (2D o WebGL) se copia a una textura y la tarjeta lo convierte a I420 BT.709: así el color no depende de cómo
//    lo convierta cada codificador. Se lee con dos cuadros de atraso para no esperar a la GPU.
// 2. El cuadro se comprime AQUÍ con WebCodecs y a Node solo va el resultado. Sacar cuadros crudos de Chrome cuesta diez veces más.
(() => {
  const ATRASO = 2;

  class ErrorPieza extends Error {}
  const pieza = () => window.pieza;

  async function dibuja(t) {
    try { const r = pieza().dibuja(t); if (r && typeof r.then === 'function') await r; }
    catch (e) { throw new ErrorPieza(`PIEZA: dibuja(${t.toFixed(3)}) falló: ${e?.stack || e}`); }
  }

  async function listo() {
    const p = pieza();
    try { await p.listo?.(); } catch (e) { throw new ErrorPieza(`PIEZA: listo() falló: ${e?.stack || e}`); }
    await document.fonts.ready;
    const l = p.lienzo;
    if (!l || !l.getContext) throw new ErrorPieza('PIEZA: pieza.lienzo no es un lienzo (canvas).');
    // Oculto no se compone en pantalla: se ahorra ese trabajo y el lienzo se lee igual.
    if (l.style) l.style.visibility = 'hidden';
    return { ancho: l.width, alto: l.height, fps: p.fps || 30, dur: p.dur };
  }

  // ---------- lectura con conversión en la tarjeta ----------
  const VERT = `#version 300 es
  void main(){ gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }`;
  // Cada píxel de salida son 4 bytes seguidos del archivo I420: todo el plano Y, luego U, luego V.
  const FRAG = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2D;
  uniform sampler2D s; uniform ivec2 m; out vec4 o;
  const vec3 K = vec3(.2126, .7152, .0722);
  vec3 c(int x, int y){ return texelFetch(s, clamp(ivec2(x, y), ivec2(0), m - 1), 0).rgb; }
  float valor(int i){
    int n = m.x * m.y;
    if (i < n) return (16. + 219. * dot(c(i % m.x, i / m.x), K)) / 255.;
    i -= n; int w = m.x / 2, q = n / 4; bool v = i >= q; if (v) i -= q; if (i >= q) return 0.;
    int x = (i % w) * 2, y = (i / w) * 2;                         // croma a la izquierda, como espera H.264
    vec3 p = (c(x-1,y) + c(x-1,y+1) + c(x+1,y) + c(x+1,y+1) + 2. * (c(x,y) + c(x,y+1))) / 8.;
    float l = dot(p, K);
    return (128. + 224. * (v ? (p.r - l) / 1.5748 : (p.b - l) / 1.8556)) / 255.;
  }
  void main(){ int i = (int(gl_FragCoord.y) * m.x + int(gl_FragCoord.x)) * 4; o = vec4(valor(i), valor(i+1), valor(i+2), valor(i+3)); }`;

  function lectorGPU(l) {
    const W = l.width, H = l.height, bytes = W * H * 3 / 2, tw = W, th = Math.ceil(bytes / 4 / W);
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2', { antialias: false, depth: false, alpha: true });
    if (!gl) return null;
    const pr = gl.createProgram();
    for (const [tipo, fuente] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(tipo); gl.shaderSource(s, fuente); gl.compileShader(s); gl.attachShader(pr, s); }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr); gl.uniform2i(gl.getUniformLocation(pr, 'm'), W, H);
    const nueva = (w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); return t; };
    const salida = nueva(tw, th), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, salida, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
    nueva(W, H);                                                    // queda enlazada: aquí se copia el lienzo
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);        // lo transparente queda sobre negro
    gl.viewport(0, 0, tw, th); gl.disable(gl.DITHER); gl.disable(gl.BLEND);
    const pbo = Array.from({ length: ATRASO + 1 }, () => { const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, tw * th * 4, gl.STREAM_READ); return b; });
    const vallas = []; let metidos = 0, sacados = 0;
    return {
      formato: 'yuv420p', bytes,
      mete() {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, l);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo[metidos++ % pbo.length]);
        gl.readPixels(0, 0, tw, th, gl.RGBA, gl.UNSIGNED_BYTE, 0); vallas.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)); gl.flush();
        if (gl.isContextLost()) throw new Error('GPU: la tarjeta gráfica se reinició');
      },
      pendientes: () => metidos - sacados,
      /** Espera a que la tarjeta termine el cuadro más viejo, sin congelar la página: así sigue avisando que vive. */
      async espera() {
        const v = vallas.shift();
        for (;;) {
          const r = gl.clientWaitSync(v, 0, 0);
          if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break;
          if (r === gl.WAIT_FAILED || gl.isContextLost()) throw new Error('GPU: la tarjeta gráfica se reinició');
          await new Promise(ok => setTimeout(ok, 1));
        }
        gl.deleteSync(v);
      },
      saca() {
        const d = new Uint8Array(bytes);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo[sacados++ % pbo.length]); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d);
        if (gl.isContextLost() || gl.getError()) throw new Error('GPU: no se pudo leer el cuadro');
        return d;
      },
      suelta() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
  }

  // Sin WebGL2: se lee en RGBA con el procesador y convierte ffmpeg.
  function lectorCPU(l) {
    const c = document.createElement('canvas'); c.width = l.width; c.height = l.height;
    const g = c.getContext('2d', { willReadFrequently: true, alpha: false }); let d = null;
    return { formato: 'rgba', bytes: l.width * l.height * 4, mete() { g.fillRect(0, 0, c.width, c.height); g.drawImage(l, 0, 0); d = g.getImageData(0, 0, c.width, c.height).data; }, pendientes: () => (d ? ATRASO + 1 : 0), async espera() {}, saca() { const r = d; d = null; return r; }, suelta() {} };
  }

  const manda = async (url, cuerpo) => { const r = await fetch(url, { method: 'POST', body: cuerpo }); if (!r.ok) throw new Error(`NODE: ${await r.text()}`); };

  // ---------- caminos ----------
  //   web        H.264 por procesador, dentro de Chrome. El normal
  //   hardware   H.264 con la tarjeta, dentro de Chrome. Solo si `medir` vio que aquí rinde más
  //   puente     VP9 casi sin pérdida y ffmpeg lo pasa a H.264: para Chromium sin H.264
  //   crudo      cuadros sin comprimir a ffmpeg: último recurso
  function ajustes(camino, { ancho, alto, fps, cal }) {
    const base = { width: ancho, height: alto, framerate: fps, latencyMode: 'quality' };
    const h264 = { ...base, codec: `avc1.6400${cal.nivel.toString(16)}`, avc: { format: 'annexb' } };
    return { web: { ...h264, hardwareAcceleration: 'prefer-software', bitrateMode: 'variable', bitrate: cal.bits },
      hardware: { ...h264, hardwareAcceleration: 'prefer-hardware', bitrateMode: 'quantizer' },
      puente: { ...base, codec: 'vp09.00.51.08', hardwareAcceleration: 'prefer-software', bitrateMode: 'quantizer' } }[camino];
  }
  const sirve = async a => { try { return 'VideoEncoder' in window && (await VideoEncoder.isConfigSupported(a)).supported; } catch { return false; } };

  let lector = null;
  /** Primer camino de la lista que este navegador puede usar. */
  async function prepara({ caminos, ...o }) {
    lector ||= lectorGPU(pieza().lienzo) || lectorCPU(pieza().lienzo);
    let camino = 'crudo';
    for (const c of caminos) if (c === 'crudo' || (lector.formato === 'yuv420p' && await sirve(ajustes(c, o)))) { camino = c; break; }
    return { camino, formato: lector.formato, bytes: lector.bytes };
  }

  const texto = (v, pos, t) => [...t].forEach((c, i) => v.setUint8(pos + i, c.charCodeAt(0)));
  function cabeceraIVF(W, H, fps) { const v = new DataView(new ArrayBuffer(32)); texto(v, 0, 'DKIF'); v.setUint16(6, 32, true); texto(v, 8, 'VP90'); v.setUint16(12, W, true); v.setUint16(14, H, true); v.setUint32(16, Math.round(fps * 1000), true); v.setUint32(20, 1000, true); return v.buffer; }
  function cuadroIVF(largo, i) { const v = new DataView(new ArrayBuffer(12)); v.setUint32(0, largo, true); v.setBigUint64(4, BigInt(i), true); return v.buffer; }

  /** Dibuja `n` cuadros desde `desde` y los manda en orden. En camino va un solo envío: si Node se atrasa, aquí se espera. */
  async function tramo({ url, desde, n, fps, camino, cal }) {
    const T = { dibuja: 0, grafica: 0, copia: 0, codifica: 0, envia: 0 }, reloj = async (k, f) => { const t = performance.now(); try { return await f(); } finally { T[k] += performance.now() - t; } };
    let viaje = Promise.resolve();
    let dibujados = 0, ultimo = performance.now(), base = null;
    // Lo que lleva y a qué ritmo: cuánto espera a la gráfica (g, que incluye la copia: si hay cola, se espera ahí) y cuánto trabaja el procesador (p) por cuadro. Los primeros no cuentan.
    const parte = () => { const k = dibujados - (base?.n || 0), r = base && k > 0 ? `&g=${((T.grafica + T.copia - base.g) / k).toFixed(1)}&p=${((T.dibuja + T.codifica - base.p) / k).toFixed(1)}` : ''; return `d=${dibujados}${r}`; };
    // `n`: cuadros completos que ya van en lo enviado. Si algo falla, se sigue desde ahí.
    const despacha = (d, n) => reloj('envia', async () => { await viaje; viaje = manda(`${url}?n=${n}&${parte()}`, d); viaje.catch(() => {}); });
    const late = () => { ultimo = performance.now(); fetch(`${url}?${parte()}`, { method: 'POST' }).catch(() => {}); };

    const { width: W, height: H } = pieza().lienzo, cada = Math.round(2 * fps);
    let codificador = null, falla = null, hechos = 0, metidos = 0, lote = [], peso = 0;
    const suelta = async () => { const b = lote; lote = []; peso = 0; ultimo = performance.now(); if (b.length) await despacha(new Blob(b), hechos); };
    if (camino !== 'crudo') {
      if (camino === 'puente') lote.push(cabeceraIVF(W, H, fps));
      codificador = new VideoEncoder({
        error: e => { falla = new Error(`CODIFICADOR: ${e.message}`); },
        output: c => { const b = new Uint8Array(c.byteLength); c.copyTo(b); if (camino === 'puente') lote.push(cuadroIVF(b.length, hechos)); lote.push(b); peso += b.length; hechos++; },
      });
      codificador.configure(ajustes(camino, { ancho: W, alto: H, fps, cal }));
    }
    const procesa = async () => {
      await reloj('grafica', () => lector.espera());
      const d = await reloj('copia', () => lector.saca());
      if (!codificador) return despacha(d, ++metidos);
      await reloj('codifica', async () => {
        const f = new VideoFrame(d, { format: 'I420', codedWidth: W, codedHeight: H, timestamp: Math.round(metidos * 1e6 / fps), duration: Math.round(1e6 / fps), colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } });
        codificador.encode(f, { keyFrame: metidos % cada === 0, ...(camino === 'hardware' ? { avc: { quantizer: cal.q } } : camino === 'puente' ? { vp9: { quantizer: 8 } } : {}) });
        f.close(); metidos++;
        while (codificador.encodeQueueSize > 2 && !falla) await new Promise(ok => { const t = setTimeout(ok, 50); codificador.addEventListener('dequeue', () => { clearTimeout(t); ok(); }, { once: true }); });
      });
      if (falla) throw falla;
      if (peso > 6e5 || lote.length > 24 || (lote.length && performance.now() - ultimo > 2000)) await suelta();   // también por tiempo: así Node ve que avanza
    };
    const pulso = setInterval(late, 1000);
    try {
      for (let i = 0; i < n; i++) {
        await reloj('dibuja', () => dibuja((desde + i) / fps));
        await reloj('grafica', () => lector.mete());
        if (lector.pendientes() > ATRASO) await procesa();
        if (++dibujados === 4) base = { n: 4, g: T.grafica + T.copia, p: T.dibuja + T.codifica };
        if (performance.now() - ultimo > 2000) late();
      }
      while (lector.pendientes()) await procesa();
      if (codificador) { await reloj('codifica', () => codificador.flush()); if (falla) throw falla; if (hechos !== n) throw new Error(`CODIFICADOR: entregó ${hechos} cuadros de ${n}`); await suelta(); }
      await reloj('envia', () => viaje);
      return T;
    } catch (e) { lector.suelta(); lector = null; throw falla || e; }
    finally { clearInterval(pulso); if (codificador && codificador.state !== 'closed') codificador.close(); }
  }

  /** Fotos sueltas para hojas y revisiones, ya reducidas. */
  async function foto({ url, t, ancho, tipo }) {
    await dibuja(t);
    const l = pieza().lienzo, w = Math.min(ancho || l.width, l.width), h = Math.max(1, Math.round(l.height * w / l.width));
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { alpha: false });
    g.imageSmoothingQuality = 'high'; g.drawImage(l, 0, 0, w, h);
    await manda(url, await c.convertToBlob({ type: tipo, quality: .92 }));
    return { ancho: w, alto: h };
  }

  window.__exporta = { listo, prepara, tramo, foto };
})();
