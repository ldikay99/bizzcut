// 08 · CARA (v2): la misma foto de producto pasa de aficionada a campaña con cuatro lecciones de docs/experiencia.md.
// Todo se calcula punto por punto (lata torneada con metal y reflejo de ventana, mango con piel, mango cortado, gotas que
// refractan): por eso se puede iluminar mal a propósito y arreglarlo en vivo. El producto es ficticio.
(async () => {
await Promise.all(['800 60px Tight', '500 40px Tight', '600 40px Tight'].map(f => document.fonts.load(f)));
const W = 1080, H = 1308, HOR = 800, ROJO = '#e10600', rad = g => g * Math.PI / 180;
const T = { p: [2.4, 6.0, 9.6, 13.2], comp: 16.5, cta: 19.2, dur: 21.8 };
const esc = $('esc'), c = esc.getContext('2d'), antes = $('antes'), sobre = $('sobre'), so = sobre.getContext('2d');
const lienzo = (w, h) => { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; };
const hash = (i, j) => { let n = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const sm = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const ruido = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy); return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b); };
const apaga = (r, g, b, k) => { const l = r * .3 + g * .59 + b * .11; return [lerp(r, l, k) * .97, lerp(g, l, k), lerp(b, l, k) * .93]; };   // color lavado de foto con flash

// ---------- etiqueta de la lata (se enrolla en el cilindro al pintar) ----------
const TW = 760, TH = 600, tex = lienzo(TW, TH), tc = tex.getContext('2d', { willReadFrequently: true });
{ const g = tc.createLinearGradient(0, 0, 0, TH); g.addColorStop(0, '#ffc81f'); g.addColorStop(.55, '#ff9a0a'); g.addColorStop(1, '#f25a05'); tc.fillStyle = g; tc.fillRect(0, 0, TW, TH);
  tc.save(); tc.translate(TW / 2, 300); tc.globalAlpha = .13; tc.fillStyle = '#fff'; for (let k = 0; k < 16; k++) { tc.rotate(Math.PI / 8); tc.beginPath(); tc.moveTo(0, 0); tc.lineTo(-46, -700); tc.lineTo(46, -700); tc.fill(); } tc.restore();
  tc.fillStyle = '#c4230a'; tc.fillRect(0, 0, TW, 30); tc.fillRect(0, TH - 30, TW, 30); tc.fillStyle = '#fff4d6'; tc.fillRect(0, 30, TW, 7); tc.fillRect(0, TH - 37, TW, 7);
  tc.textAlign = 'center'; tc.font = '800 168px Tight'; tc.letterSpacing = '-8px'; tc.fillStyle = '#b3140a'; tc.fillText('mango', TW / 2 + 3, 336); tc.fillStyle = '#fffaf0'; tc.fillText('mango', TW / 2 - 3, 328);
  tc.letterSpacing = '5px'; tc.font = '700 29px Tight'; tc.fillStyle = '#5a1300'; tc.fillText('SODA NATURAL', TW / 2 + 2, 384);
  tc.strokeStyle = '#fff4d6'; tc.lineWidth = 4; tc.beginPath(); tc.moveTo(TW / 2 - 150, 410); tc.lineTo(TW / 2 + 150, 410); tc.stroke(); tc.letterSpacing = '4px'; tc.font = '600 26px Tight'; tc.fillStyle = '#fff4d6'; tc.fillText('355 ml', TW / 2 + 2, 520); tc.letterSpacing = '0px'; }
const TX = tc.getImageData(0, 0, TW, TH).data;

// ---------- la lata: un perfil torneado, con hombro y fondo de aluminio ----------
const LATA = { x: 540, R: 150, top: 330, bot: 930, ry: 27 };
const perfil = v => v < .07 ? lerp(.8, 1, sm(0, .07, v)) : v > .955 ? lerp(1, .88, sm(.955, 1, v)) : 1;
function pintaLata(pro) {
  const { R, top, bot, ry } = LATA, Hh = bot - top, oy = ry + 22, w = 2 * R + 8, h = Hh + 2 * ry + 44, k = lienzo(w, h), x = k.getContext('2d'), im = x.createImageData(w, h), D = im.data;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = i - 4 - R + .5, y = j - oy + .5; let v = cl(y / Hh), pr = perfil(v), nx = dx / (R * pr); if (Math.abs(nx) >= 1.02) continue; let nz = Math.sqrt(Math.max(0, 1 - nx * nx));
    for (let q = 0; q < 2; q++) { v = (y - ry * nz) / Hh; pr = perfil(cl(v)); nx = dx / (R * pr); nz = Math.sqrt(Math.max(0, 1 - nx * nx)); }
    if (Math.abs(nx) >= 1 || v < -.004 || v > 1.004) continue; v = cl(v);
    const metal = v < .075 || v > .95, tv = cl((v - .075) / .875), uu = Math.asin(nx) / Math.PI + .5, p = (Math.min(TH - 1, tv * TH | 0) * TW + Math.min(TW - 1, uu * TW | 0)) * 4;
    let br = metal ? 196 + 34 * ruido(nx * 46, 2) : TX[p], bg = metal ? 199 + 34 * ruido(nx * 46, 2) : TX[p + 1], bb = metal ? 205 + 34 * ruido(nx * 46, 2) : TX[p + 2], r, g, b;
    const junta = 1 - .55 * Math.exp(-(((v - .075) / .007) ** 2)) - .5 * Math.exp(-(((v - .95) / .007) ** 2));
    if (pro) {
      let I = (.8 + .36 * sm(-.7, .6, -nx)) * (.8 + .2 * Math.pow(nz, .55)) * junta; if (v < .075) I *= 1.22; I *= 1 - .06 * Math.exp(-(((nx - .42) / .2) ** 2));
      const barra = (Math.abs(nx + .49) < .013 || Math.abs(v - .33) < .007 || Math.abs(v - .66) < .007) ? 1 : 0;
      const win = sm(-.68, -.63, nx) * (1 - sm(-.35, -.3, nx)) * (1 - .82 * barra) * (.66 - .3 * v) * sm(.02, .09, v) * (1 - sm(.93, .99, v));
      const linea = sm(.69, .705, nx) * (1 - sm(.735, .752, nx)) * .4 * sm(.05, .12, v), rim = Math.pow(1 - nz, 2.3) * (nx > 0 ? .5 : 1.0);
      r = br * I + 255 * (win + linea) + 255 * rim; g = bg * I + 250 * (win + linea) + 196 * rim; b = bb * I + 238 * (win + linea) + 120 * rim;
    } else {
      const I = (.84 + .12 * nz) * (.75 + .25 * junta), fl = 105 * Math.exp(-((nx / .34) ** 2) - (((v - .36) / .2) ** 2)); [r, g, b] = apaga(br, bg, bb, .38); r = r * I + fl; g = g * I + fl; b = b * I + fl;
    }
    const q4 = (j * w + i) * 4, al = cl((1 - Math.abs(nx)) * R * pr) * cl((1 - v) * Hh + .6) * cl(v * Hh + .6); D[q4] = r; D[q4 + 1] = g; D[q4 + 2] = b; D[q4 + 3] = 255 * al;
  }
  x.putImageData(im, 0, 0);
  // la tapa: aro, panel hundido, abertura y anilla
  const cx = 4 + R, cy = oy, rx = R * .8, e = ry * .8 / rx; x.save(); x.translate(cx, cy); x.scale(1, e);
  const elip = (r, f) => { x.beginPath(); x.arc(0, 0, r, 0, 7); x.fillStyle = f; x.fill(); };
  if (pro) {
    let g = x.createLinearGradient(-rx, -rx, rx, rx); g.addColorStop(0, '#ffffff'); g.addColorStop(.45, '#b9bcc2'); g.addColorStop(1, '#5d6068'); elip(rx, g);
    g = x.createLinearGradient(-rx, -rx, rx, rx); g.addColorStop(0, '#70737a'); g.addColorStop(1, '#e9ebee'); elip(rx * .9, g);
    g = x.createRadialGradient(-rx * .35, -rx * .4, 4, 0, 0, rx); g.addColorStop(0, '#f2f3f5'); g.addColorStop(.5, '#b4b7bd'); g.addColorStop(1, '#7b7e86'); elip(rx * .85, g);
    x.globalAlpha = .5; x.strokeStyle = '#fff'; x.lineWidth = 1.2; for (let k = 0; k < 26; k++) { x.beginPath(); x.arc(0, 0, rx * (.12 + k * .028), hash(k, 5) * 6, hash(k, 5) * 6 + 1.2); x.stroke(); } x.globalAlpha = 1;
    x.fillStyle = '#4a4c52'; x.beginPath(); x.ellipse(rx * .1, rx * .42, rx * .3, rx * .22, 0, 0, 7); x.fill(); x.strokeStyle = '#d9dbdf'; x.lineWidth = 3; x.stroke();
    x.strokeStyle = '#3a3c42'; x.lineWidth = 15; x.beginPath(); x.ellipse(-rx * .06, -rx * .16 + 5, rx * .3, rx * .36, 0, 0, 7); x.stroke();
    g = x.createLinearGradient(-rx * .4, -rx * .6, rx * .3, rx * .3); g.addColorStop(0, '#ffffff'); g.addColorStop(.5, '#c2c5ca'); g.addColorStop(1, '#8a8d94'); x.strokeStyle = g; x.lineWidth = 13; x.beginPath(); x.ellipse(-rx * .06, -rx * .16, rx * .3, rx * .36, 0, 0, 7); x.stroke();
    x.fillStyle = '#9da0a6'; x.beginPath(); x.arc(-rx * .06, rx * .2, 9, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(-rx * .08, rx * .17, 3.5, 0, 7); x.fill();
  } else { elip(rx, '#a9a79f'); elip(rx * .88, '#bdbbb2'); x.strokeStyle = '#8e8c84'; x.lineWidth = 9; x.beginPath(); x.ellipse(-rx * .06, -rx * .16, rx * .3, rx * .36, 0, 0, 7); x.stroke(); }
  x.restore(); return k;
}

// ---------- mango entero: piel con rubor, pecas, tallo y hoja ----------
const M1 = { x: 238, y: 846, a: 132, b: 100, g: rad(-20) }, MA = M1, M2 = { x: 822, y: 884, a: 98, b: 77, g: rad(152) }, MB = M2, LK = (() => { const n = Math.hypot(.55, .6, .58); return [-.55 / n, -.6 / n, .58 / n]; })();
function pintaMango(pro, MA = M1, hoja = -96, eh = 1.2) {
  const S = 170, k = lienzo(2 * S, 2 * S), x = k.getContext('2d'), co = Math.cos(MA.g), si = Math.sin(MA.g);
  // hoja y tallo (detrás de la fruta)
  x.save(); x.translate(S - co * MA.a * .96, S - si * MA.a * .96); x.rotate(rad(hoja)); x.scale(eh, eh);
  let g = x.createLinearGradient(0, -40, 150, 40); if (pro) { g.addColorStop(0, '#1f6b2a'); g.addColorStop(.5, '#3f9a36'); g.addColorStop(1, '#9bd14a'); } else { g.addColorStop(0, '#6f8f62'); g.addColorStop(1, '#7f9c70'); }
  x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(40, -62, 120, -56, 172, -8); x.bezierCurveTo(120, 34, 44, 40, 0, 0); x.fill();
  x.strokeStyle = pro ? 'rgba(225,255,170,.75)' : 'rgba(255,255,255,.3)'; x.lineWidth = 3; x.beginPath(); x.moveTo(4, 0); x.quadraticCurveTo(80, -18, 168, -8); x.stroke(); x.lineWidth = 1.4;
  for (let q = 1; q < 8; q++) { const px = q * 20, py = -px * .09; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 22, py - 26 + q * 1.2); x.moveTo(px, py); x.lineTo(px + 24, py + 22 - q); x.stroke(); }
  if (pro) { x.strokeStyle = 'rgba(255,240,170,.8)'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(40, -62, 120, -56, 172, -8); x.stroke(); }
  x.restore(); x.fillStyle = pro ? '#5b3a1a' : '#7d705e'; x.beginPath(); x.ellipse(S - co * MA.a * .97, S - si * MA.a * .97, 13, 9, MA.g, 0, 7); x.fill();
  const fr = lienzo(2 * S, 2 * S), fx = fr.getContext('2d'), im = fx.createImageData(2 * S, 2 * S), D = im.data, hl = Math.hypot(LK[0], LK[1], LK[2] + 1), HX = LK[0] / hl, HY = LK[1] / hl, HZ = (LK[2] + 1) / hl;
  for (let j = 0; j < 2 * S; j++) for (let i = 0; i < 2 * S; i++) {
    const px = i - S + .5, py = j - S + .5, lx = px * co + py * si, ly = -px * si + py * co, ex = lx / MA.a, bb = MA.b * (1 + .16 * ex), ey = (ly + .1 * MA.b * (ex * ex - .3)) / bb, d = ex * ex + ey * ey; if (d >= 1) continue;
    const z = Math.sqrt(1 - d), n0 = ex, n1 = ey, nx = n0 * co - n1 * si, ny = n0 * si + n1 * co, q4 = (j * 2 * S + i) * 4, nn = ruido(px * .035 + 7, py * .035);
    const rub = sm(.05, .75, -ny * .75 + ex * .45 + nn * .5 - .05), s1 = sm(-.6, .7, ex + nn * .4 - ny * .3); let r = lerp(247, 243, s1), g2 = lerp(196, 132, s1), b = lerp(40, 22, s1);
    r = lerp(r, 214, rub * .9); g2 = lerp(g2, 38, rub * .9); b = lerp(b, 30, rub * .9); const ver = sm(-.62, -.95, ex) * .6; r = lerp(r, 150, ver); g2 = lerp(g2, 168, ver); b = lerp(b, 44, ver);
    const cel = 9, ci = Math.floor(px / cel), cj = Math.floor(py / cel), hx = hash(ci, cj); if (hx > .8) { const ddx = px - (ci + .2 + .6 * hash(ci, cj + 9)) * cel, ddy = py - (cj + .2 + .6 * hash(ci + 9, cj)) * cel, pk = cl(1.5 - Math.hypot(ddx, ddy)); r = lerp(r, 255, pk * .32); g2 = lerp(g2, 226, pk * .32); b = lerp(b, 150, pk * .32); }
    if (pro) {
      const dif = Math.max(0, nx * LK[0] + ny * LK[1] + z * LK[2]), nh = Math.max(0, nx * HX + ny * HY + z * HZ), sp = Math.pow(nh, 16) * .34 + Math.pow(nh, 110) * .55, rim = Math.pow(1 - z, 2.6) * lerp(.22, 1, sm(-.45, .45, -(nx + ny) * .7)), reb = Math.max(0, ny) * .16 * (1 - z * .5);
      const I = .17 + .92 * dif + reb; r = r * I + 255 * sp + 255 * rim * .8; g2 = g2 * I + 248 * sp + 205 * rim * .8 + 40 * reb; b = b * I + 230 * sp + 130 * rim * .8;
    } else { const I = .8 + .14 * z, fl = 95 * Math.exp(-(((ex + .1) / .3) ** 2) - (((ey + .1) / .32) ** 2)); [r, g2, b] = apaga(r, g2, b, .42); r = r * I + fl; g2 = g2 * I + fl; b = b * I + fl; }
    D[q4] = r; D[q4 + 1] = g2; D[q4 + 2] = b; D[q4 + 3] = 255 * cl((1 - Math.sqrt(d)) * 60);
  }
  fx.putImageData(im, 0, 0); x.drawImage(fr, 0, 0); return k;
}

// ---------- mango cortado: pulpa en cuadros, jugosa, con su cáscara ----------
function pintaCorte(pro) {
  const S = 150, k = lienzo(2 * S, 2 * S), x = k.getContext('2d'), im = x.createImageData(2 * S, 2 * S), D = im.data, c45 = Math.SQRT1_2;
  for (let j = 0; j < 2 * S; j++) for (let i = 0; i < 2 * S; i++) {
    const qx = i - S + .5, qy = j - S + .5 + 18, px = qx * Math.cos(MB.g) + qy * Math.sin(MB.g), py = -qx * Math.sin(MB.g) + qy * Math.cos(MB.g), ex = px / MB.a, ey = py / MB.b, d = ex * ex + ey * ey, d2 = ex * ex + ((py - MB.gr) / MB.b) ** 2, q4 = (j * 2 * S + i) * 4; let r, g, b, al;
    if (d < 1) {
      const borde = sm(.8, .9, d), ux = px, uy = py * MB.a / MB.b, gx = (ux * c45 + uy * c45) / 58 + .25, gy = (-ux * c45 + uy * c45) / 58 + .1, fx = gx - Math.floor(gx) - .5, fy = gy - Math.floor(gy) - .5, m = Math.max(Math.abs(fx), Math.abs(fy)), surco = sm(.4, .5, m) * (1 - borde);
      const rr = Math.sqrt(d), nn = ruido(px * .09, py * .09), borde2 = sm(.9, .97, d);
      // cada cubo es una almohadilla: arriba a la izquierda recibe la luz, abajo a la derecha enseña su pared (el corte)
      const dom = 1 - sm(.18, .5, m), pared = sm(.2, .46, Math.max(fx, fy)) * (1 - borde2), filo = sm(.3, .46, Math.max(-fx, -fy)) * (1 - sm(.44, .5, m));
      let sh = cl(.62 + .5 * dom - .75 * pared + .3 * filo + .1 * nn - .12 * rr);
      if (pro) {
        r = lerp(232, 255, sh); g = lerp(96, 208, sh); b = lerp(0, 46, sh);
        const sp = Math.exp(-(((fx + .14) ** 2 + (fy + .17) ** 2) / .013)) * .85 * (1 - borde2) + (hash(i >> 1, j >> 1) > .994 ? .45 : 0), glow = sm(.3, 1, -ex * .6 - ey * .7 + .3) * 26;
        r = r + 255 * sp; g = g + glow + 246 * sp; b = b + glow * .6 + 200 * sp;
        r = lerp(r, 255, borde2 * .8); g = lerp(g, 232, borde2 * .8); b = lerp(b, 130, borde2 * .8);
      } else { r = lerp(196, 226, sh); g = lerp(150, 190, sh); b = lerp(84, 120, sh); r = lerp(r, 214, borde2 * .5); g = lerp(g, 200, borde2 * .5); b = lerp(b, 150, borde2 * .5); }
      al = cl((1 - Math.sqrt(d)) * 70);
    } else if (d2 < 1) {
      const z = Math.sqrt(1 - d2 * .96), nn = ruido(px * .04 + 3, py * .04), rub = sm(.1, .7, ex * .6 + nn * .7); r = lerp(236, 200, rub); g = lerp(160, 36, rub); b = lerp(30, 30, rub); const vd = sm(.3, .9, -ex + nn * .5) * .5; r = lerp(r, 120, vd); g = lerp(g, 150, vd); b = lerp(b, 40, vd);
      if (pro) { const I = .3 + .62 * sm(-.9, .9, -ex) * z + .18 * Math.pow(1 - z, 2); r = r * I + 60 * Math.pow(1 - z, 3); g = g * I + 30 * Math.pow(1 - z, 3); b *= I; } else { [r, g, b] = apaga(r, g, b, .45); r *= .78; g *= .78; b *= .78; }
      al = cl((1 - Math.sqrt(d2)) * 70);
    } else continue;
    D[q4] = r; D[q4 + 1] = g; D[q4 + 2] = b; D[q4 + 3] = 255 * al;
  }
  x.putImageData(im, 0, 0); return k;
}
function cubo(x, cx, cy, s, pro) { const f = (pts, col) => { x.fillStyle = col; x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(cx + a * s, cy + b * s) : x.moveTo(cx + a * s, cy + b * s)); x.fill(); };
  f([[-1, -.5], [0, -1], [1, -.5], [0, 0]], pro ? '#ffd84a' : '#d9c078'); f([[-1, -.5], [0, 0], [0, 1.05], [-1, .55]], pro ? '#ffae14' : '#c9ac62'); f([[0, 0], [1, -.5], [1, .55], [0, 1.05]], pro ? '#e87a06' : '#b99a55');
  if (pro) { x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.ellipse(cx - s * .28, cy - s * .62, s * .22, s * .07, -.46, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,240,170,.8)'; x.lineWidth = 2; x.beginPath(); x.moveTo(cx - s, cy - s * .5); x.lineTo(cx, cy - s); x.lineTo(cx + s, cy - s * .5); x.stroke(); } }

// ---------- capas ----------
const capa = fn => { const k = lienzo(W, H); fn(k.getContext('2d')); return k; };
const objetos = pro => capa(x => { const m = pintaMango(pro), l = pintaLata(pro), q = pintaMango(pro, M2, -58, .92); /* segundo mango: más chico, girado, con su hoja */ x.drawImage(m, MA.x - 170, MA.y - 170); x.drawImage(l, LATA.x - LATA.R - 4, LATA.top - LATA.ry - 22); x.drawImage(q, M2.x - 170, M2.y - 170); });
const OBJ0 = objetos(false), OBJ1 = objetos(true);
const BG0 = capa(x => { x.fillStyle = '#cdc8b6'; x.fillRect(0, 0, W, H); x.save(); x.translate(W / 2, HOR); x.rotate(rad(1.3)); x.fillStyle = '#b7b19e'; x.fillRect(-900, 0, 1800, 900); x.fillStyle = '#9a9480'; x.fillRect(-900, -2, 1800, 5); x.restore();
  const g = x.createRadialGradient(540, 620, 60, 540, 620, 900); g.addColorStop(0, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(60,60,40,.22)'); x.fillStyle = g; x.fillRect(0, 0, W, H); });
const BG1 = capa(x => { let g = x.createRadialGradient(540, 500, 30, 540, 500, 860); g.addColorStop(0, '#ffe38c'); g.addColorStop(.22, '#ffb62c'); g.addColorStop(.55, '#f0620e'); g.addColorStop(1, '#8f1a08'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  g = x.createLinearGradient(0, HOR - 46, 0, H); g.addColorStop(0, 'rgba(226,104,22,0)'); g.addColorStop(.09, 'rgba(226,104,22,.94)'); g.addColorStop(.5, '#c2480c'); g.addColorStop(1, '#6e1404'); x.fillStyle = g; x.fillRect(0, HOR - 46, W, H - HOR + 46);
  x.save(); x.translate(540, 930); x.scale(1, .34); g = x.createRadialGradient(0, 0, 20, 0, 0, 700); g.addColorStop(0, 'rgba(255,224,140,.9)'); g.addColorStop(.5, 'rgba(255,170,70,.45)'); g.addColorStop(1, 'rgba(255,150,50,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 700, 0, 7); x.fill(); x.restore();
  g = x.createRadialGradient(540, 640, 520, 540, 640, 1060); g.addColorStop(0, 'rgba(40,0,0,0)'); g.addColorStop(1, 'rgba(40,0,0,.5)'); x.fillStyle = g; x.fillRect(0, 0, W, H); });
const REFL = capa(x => { const k = capa(y => { y.save(); y.translate(0, 2 * 952); y.scale(1, -1); y.drawImage(OBJ1, 0, 0); y.restore(); y.globalCompositeOperation = 'destination-in'; const g = y.createLinearGradient(0, 952, 0, 1230); g.addColorStop(0, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); y.fillStyle = g; y.fillRect(0, 0, W, H); }); x.filter = 'blur(4px)'; x.drawImage(k, 0, 0); });
const PAL = capa(x => { x.font = '800 330px Tight'; x.letterSpacing = '-12px'; x.textAlign = 'center'; const an = x.measureText('MANGO').width, s = Math.min(1, 930 / an); x.translate(546, 470); x.scale(s, 1); x.fillStyle = '#fff3d2'; x.fillText('MANGO', 0, 0); });
const BASES = [[MA.x + 6, 940, 112, 200], [LATA.x, 954, 150, -10], [M2.x, 963, 92, 250]];   // x, y del apoyo, medio ancho, hacia dónde cae la sombra mala (grados)
const SD = [.62, .78];   // la sombra buena cae hacia adelante y a la derecha: la luz viene de atrás a la izquierda

// p: { m1 una sola luz · m2 dos sombras · m3 texto en la escena · m4 detalle vivo }
function mala(x) { x.drawImage(BG0, 0, 0); x.filter = 'blur(6px)'; for (const [bx, by, w, a] of BASES) { x.fillStyle = 'rgba(0,0,0,.62)'; x.beginPath(); x.ellipse(bx + Math.cos(rad(a)) * w * .8, by - 4 + Math.sin(rad(a)) * w * .34, w * 1.05, w * .32, 0, 0, 7); x.fill(); } x.filter = 'none'; x.drawImage(OBJ0, 0, 0); }
function buena(x, p) {
  x.drawImage(BG1, 0, 0);
  if (p.m3 > .3) { const k = E.out5(u(.3, 1, p.m3)); x.save(); x.beginPath(); x.rect(0, 0, W, HOR - 18); x.clip(); x.globalAlpha = .97; x.drawImage(PAL, 0, (1 - k) * 560); x.restore(); }
  x.drawImage(REFL, 0, 0);
  if (p.m2 > 0) for (const [bx, by, w] of BASES) { const alto = w === 150 ? 3.0 : 1.9, L = w * alto * E.out3(p.m2), a = Math.atan2(SD[1] * .62, SD[0]);
    x.save(); x.translate(bx + 14, by); x.rotate(a); const g = x.createLinearGradient(0, 0, L + w, 0); g.addColorStop(0, `rgba(44,3,0,${.86 * p.m2})`); g.addColorStop(.6, `rgba(44,3,0,${.5 * p.m2})`); g.addColorStop(1, 'rgba(44,3,0,0)'); x.filter = 'blur(13px)'; x.fillStyle = g; x.beginPath(); x.ellipse((L + w) / 2 - w * .5, 0, (L + w) / 2 + w * .2, w * .62, 0, 0, 7); x.fill(); x.restore();
    x.filter = 'blur(6px)'; x.fillStyle = `rgba(24,1,0,${.92 * cl(p.m2 * 2)})`; x.beginPath(); x.ellipse(bx + 8, by + 3, w * .95, w * .15, 0, 0, 7); x.fill(); x.filter = 'none'; }
  x.drawImage(OBJ1, 0, 0);
  if (p.m4 > 0) gotas(x, p.m4);
}
// gotas de frío: cada una es una lente que muestra la lata al revés, con su borde oscuro, su luz concentrada y su sombra
const Rg = azar(21), GOT = Array.from({ length: 120 }, () => ({ n: -.86 + Rg() * 1.72, v: .1 + Rg() * .84, s: 4 + Rg() * Rg() * 13 })).filter(q => !(q.s > 6.5 && q.v > .3 && q.v < .7 && Math.abs(q.n) < .86)).sort((a, b) => a.s - b.s);
const ROCIO = capa(x => { const r = azar(5); for (let k = 0; k < 1000; k++) { const n = -.95 + r() * 1.9, v = .09 + r() * .86, nz = Math.sqrt(1 - n * n), gx = LATA.x + LATA.R * n, gy = LATA.top + LATA.ry * nz + v * 600, s = .8 + r() * 1.7; x.fillStyle = 'rgba(255,250,235,.5)'; x.beginPath(); x.arc(gx - .4, gy - .4, s, 0, 7); x.fill(); x.fillStyle = 'rgba(90,30,0,.14)'; x.beginPath(); x.arc(gx + .7, gy + .8, s * .8, 0, 7); x.fill(); } });
function gota(x, n, v, s, k) {
  if (k <= 0) return; const nz = Math.sqrt(1 - n * n), gx = LATA.x + LATA.R * n, gy = LATA.top + LATA.ry * nz + v * 600, sx = s * k * (nz * .72 + .28), sy = s * k * 1.12;
  x.fillStyle = 'rgba(50,10,0,.24)'; x.beginPath(); x.ellipse(gx + sx * .3, gy + sy * .42, sx, sy, 0, 0, 7); x.fill();
  x.save(); x.beginPath(); x.ellipse(gx, gy, sx, sy, 0, 0, 7); x.clip(); x.translate(gx, gy); x.scale(-1, -1); x.drawImage(OBJ1, gx - sx * 1.7, gy - sy * 1.7, sx * 3.4, sy * 3.4, -sx, -sy, 2 * sx, 2 * sy); x.scale(-1, -1);
  let g = x.createLinearGradient(-sx, -sy, sx * .6, sy); g.addColorStop(0, 'rgba(40,8,0,.3)'); g.addColorStop(.45, 'rgba(255,240,200,.1)'); g.addColorStop(1, 'rgba(255,246,210,.75)'); x.fillStyle = g; x.fillRect(-sx, -sy, 2 * sx, 2 * sy); x.restore();
  x.strokeStyle = 'rgba(40,8,0,.22)'; x.lineWidth = 1; x.beginPath(); x.ellipse(gx, gy, sx, sy, 0, 0, 7); x.stroke(); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(gx - sx * .36, gy - sy * .42, sx * .26, sy * .2, -.5, 0, 7); x.fill();
}
function gotas(x, m) {
  x.globalAlpha = cl(m * 3); x.drawImage(ROCIO, 0, 0); x.globalAlpha = 1;
  GOT.forEach((q, i) => gota(x, q.n, q.v, q.s, E.back(u(i * .0042, i * .0042 + .12, m))));
  const res = E.io(u(.4, 1, m)), n = .9, v0 = .14, v1 = v0 + .66 * res; if (m > .36) { const nz = Math.sqrt(1 - n * n), gx = LATA.x + LATA.R * n, y0 = LATA.top + LATA.ry * nz + v0 * 600, y1 = LATA.top + LATA.ry * nz + v1 * 600, g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(255,250,230,0)'); g.addColorStop(1, 'rgba(255,250,230,.5)'); x.strokeStyle = g; x.lineWidth = 11; x.lineCap = 'round'; x.beginPath(); x.moveTo(gx, y0); x.lineTo(gx, y1); x.stroke(); gota(x, n, v1, 17, u(.36, .44, m)); }
  const b = u(.55, .95, m); if (b > 0 && b < 1) { const bx = LATA.x - 150 + 300 * b; x.save(); x.globalCompositeOperation = 'lighter'; x.beginPath(); x.rect(LATA.x - 150, LATA.top + 30, 300, 570); x.clip(); const g = x.createLinearGradient(bx - 50, 0, bx + 50, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, `rgba(255,250,230,${.3 * Math.sin(Math.PI * b)})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(bx - 50, LATA.top, 100, 640); x.restore(); }
}
// el letrero pegado encima (lo barato)
function letrero(x, m3) { const k = E.in2(u(0, .45, m3)); if (k >= 1) return; x.save(); x.translate(540 + k * 90, 196 + k * 1500); x.rotate(rad(-7 + 60 * k)); x.font = '800 124px Tight'; x.textAlign = 'center'; x.lineJoin = 'round'; x.letterSpacing = '-3px';
  x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineWidth = 24; x.strokeText('¡NUEVO SABOR!', 11, 13); x.strokeText('¡NUEVO SABOR!', 0, 0); const g = x.createLinearGradient(0, -90, 0, 14); g.addColorStop(0, '#fff200'); g.addColorStop(1, '#ff7a00'); x.fillStyle = g; x.fillText('¡NUEVO SABOR!', 0, 0); x.restore(); x.letterSpacing = '0px'; }
const LUZ = [-60, -120];
function escena(x, p) {
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.filter = 'none';
  if (p.m1 < 1) mala(x);
  if (p.m1 > 0) { const R = 1900 * p.m1; x.save(); x.beginPath(); x.arc(LUZ[0], LUZ[1], R, 0, 7); x.clip(); buena(x, p); x.restore();
    if (p.m1 < 1) { x.strokeStyle = `rgba(255,244,200,${.9 * (1 - p.m1)})`; x.lineWidth = 26; x.filter = 'blur(10px)'; x.beginPath(); x.arc(LUZ[0], LUZ[1], R, 0, 7); x.stroke(); x.filter = 'none'; } }
  letrero(x, p.m3);
}
const FINAL = capa(x => escena(x, { m1: 1, m2: 1, m3: 1, m4: 1 }));
antes.getContext('2d').drawImage(capa(x => escena(x, { m1: 0, m2: 0, m3: 0, m4: 0 })), 0, 0);

// ---------- página ----------
const cab = $('cab');
const bloque = html => crea('div', 'position:absolute;inset:0', cab, html);
const G = bloque('<div class="gan">¿Por qué se ve<b>barata?</b></div><div class="sub">Mismo producto. 4 cambios.</div>');
const TIT = [['Una sola<br>luz.', 'Todas las sombras, al mismo lado.'], ['Dos sombras<br>por objeto.', 'Una corta y oscura. Otra larga y suave.'], ['El texto, dentro<br>de la escena.', 'Detrás del producto, no pegado encima.'], ['Un detalle<br>vivo.', 'Unas gotas. Algo pequeño que se mueva.']];
const F = TIT.map(([a, b], i) => bloque(`<div class="num">0${i + 1}</div><div class="tit">${a}</div><div class="sub">${b}</div>`));
const M = bloque('<div class="gan">Mismo producto.<b>4 cambios.</b></div>'), K = bloque('<div class="gan">Comenta<b>CARA</b></div><div class="sub">y te envío la lista de revisión.</div>');
const cort = crea('div', '', cab); cort.id = 'cort';
const CAB = [G, ...F, M, K], CORTES = [0, ...T.p, T.comp, T.cta];
const ver = (e, v) => { e.style.visibility = v ? 'visible' : 'hidden'; };
const div = $('div'), ca = $('ca'), cd = $('cd');
const flecha = (x, bx, by, a, k) => { if (k <= 0) return; const dx = Math.cos(rad(a)), dy = Math.sin(rad(a)) * .45, n = Math.hypot(dx, dy), ux = dx / n, uy = dy / n, L = 190 * k, ex = bx + ux * L, ey = by + uy * L; x.strokeStyle = ROJO; x.fillStyle = ROJO; x.lineWidth = 13; x.lineCap = 'round'; x.beginPath(); x.moveTo(bx, by); x.lineTo(ex, ey); x.stroke(); x.beginPath(); x.moveTo(ex + ux * 34, ey + uy * 34); x.lineTo(ex - uy * 26, ey + ux * 26); x.lineTo(ex + uy * 26, ey - ux * 26); x.fill(); };

function cuadro(t) {
  if (PORTADA) return portada();
  let act = 0; CORTES.forEach((s, i) => { if (t >= s) act = i; });
  CAB.forEach((e, i) => ver(e, i === act));
  let cx = -1000; CORTES.slice(1).forEach(s => { if (t > s - .22 && t < s + .26) cx = lerp(-1000, 1000, mov(t, s - .22, s + .26, E.io)); }); cort.style.transform = `translate(${cx.toFixed(1)}px,0)`;
  const s0 = CORTES[act], e = CAB[act], k = mov(t, s0 + .04, s0 + .4);
  [...e.querySelectorAll('.tit,.gan')].forEach((q, j) => { q.style.transform = `translate(${((1 - mov(t, s0 + .04 + j * .08, s0 + .45 + j * .08)) * 46).toFixed(1)}px,0)`; });
  const n = e.querySelector('.num'); if (n) { n.style.transform = `scale(${lerp(1.25, 1, k).toFixed(4)})`; n.style.transformOrigin = '0 60%'; }
  const sb = e.querySelector('.sub'), ts = act === 0 ? 1.25 : act === 6 ? s0 + .75 : s0 + .5; if (sb) { sb.style.opacity = u(ts, ts + .2, t).toFixed(3); sb.style.transform = `translate(${((1 - mov(t, ts, ts + .35)) * 40).toFixed(1)}px,0)`; }
  const b = e.querySelector('.gan b'); if (b) { b.style.transformOrigin = '0 50%'; b.style.transform = act === 0 ? `translate(${((1 - mov(t, .12, .42, E.out5)) * -60).toFixed(1)}px,0) scale(${(1 + .06 * Math.sin(Math.PI * u(1.3, 1.6, t))).toFixed(4)})` : act === 6 ? `scale(${(lerp(.7, 1, mov(t, T.cta + .25, T.cta + .6, E.back)) * (1 + .05 * Math.sin(Math.PI * u(20.7, 21.05, t)))).toFixed(4)})` : 'none'; b.style.opacity = act === 0 ? u(.1, .2, t) : 1; }
  // la escena
  const [p1, p2, p3, p4] = T.p, m1 = mov(t, p1 + .6, p1 + 1.8, E.io), m2 = mov(t, p2 + .7, p2 + 1.9, E.io), m3 = mov(t, p3 + .6, p3 + 1.9, E.lin), m4 = u(p4 + .6, p4 + 3.1, t);
  if (m4 >= 1) { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(FINAL, 0, 0); } else escena(c, { m1, m2, m3, m4 });
  // cámara dentro del marco
  const enf = (a, b, z, fx, fy) => { const k = Math.min(mov(t, a, a + .6, E.io), 1 - mov(t, b - .55, b, E.io)); return [k * (z - 1), fx, fy, k]; };
  let z = 1 + .08 * (1 - mov(t, 0, 1.3, E.io)) + .05 * u(p1 + 1.8, p2 - .2, t) * (1 - u(p2 - .3, p2, t)), fx = 540, fy = 640;
  for (const [dz, x, y, k] of [enf(p2 + .25, p3 - .1, 1.32, 600, 1010), enf(p3 + .4, p4 - .1, 1.05, 540, 420), enf(p4 + .25, T.comp - .15, 1.72, 540, 610)]) if (k > 0) { z += dz; fx = x; fy = y; }
  z += .04 * u(T.cta, T.dur, t);
  const tr = `translate(${(fx * (1 - z)).toFixed(2)}px,${(fy * (1 - z)).toFixed(2)}px) scale(${z.toFixed(4)})`; esc.style.transform = tr; sobre.style.transform = tr; antes.style.transform = tr;
  // marcas rojas: cada sombra cae hacia un lado distinto
  so.clearRect(0, 0, W, H); const fa = 1 - u(p1 + .5, p1 + .9, t);
  if (fa > 0) { so.globalAlpha = fa; BASES.forEach(([bx, by, w, a], i) => { const kc = mov(t, .14 + i * .22, .42 + i * .22, E.back), ox = Math.cos(rad(a)) * w * .8, oy = Math.sin(rad(a)) * w * .34 - 4;
    if (kc > 0) { so.strokeStyle = ROJO; so.lineWidth = 11; so.beginPath(); so.ellipse(bx + ox, by + oy, (w * 1.22 + 26) * kc, (w * .4 + 24) * kc, 0, 0, 7); so.stroke(); } flecha(so, bx + ox * 1.2, by + oy, a, mov(t, .3 + i * .22, .6 + i * .22, E.back) * (1 + .12 * Math.sin(Math.PI * u(1.5, 1.9, t)))); }); so.globalAlpha = 1; }
  ver(sobre, fa > 0);
  // comparación en pantalla partida
  const q = t - T.comp, sal = mov(t, T.cta - .1, T.cta + .4, E.io);
  const dx = q < 0 ? 0 : lerp(lerp(lerp(lerp(0, 540, mov(q, 0, .55, E.out5)), 930, mov(q, .95, 1.4, E.io)), 170, mov(q, 1.5, 2.05, E.io)), 540, mov(q, 2.15, 2.5, E.io)) * (1 - sal);
  ver(antes, dx > 0); ver(div, dx > 0); antes.style.clipPath = `inset(0 ${(W - dx).toFixed(1)}px 0 0)`; div.style.left = (dx - 4).toFixed(1) + 'px';
  ver(ca, dx > 260); ver(cd, q > .3 && dx < 760 && sal < .5); ca.style.left = '30px'; cd.style.left = (W - 30 - 290) + 'px';
}
function portada() {
  CAB.forEach(e => ver(e, false)); ver(cort, false); ver(sobre, false); bloque('<div class="gan">¿Se ve barata<b>o cara?</b></div><div class="sub">Mismo producto. <span style="color:#e10600">4 cambios.</span></div>');
  c.drawImage(FINAL, 0, 0); antes.style.clipPath = `inset(0 540px 0 0)`; div.style.left = '536px'; ca.style.left = '30px'; cd.style.left = (W - 30 - 290) + 'px';
}
registra(T.dur, cuadro);
})();
