// La onda de voz de Aura, portada de aura/hud.py (repo de Aura) para dibujarla en un canvas, fotograma a fotograma.
// Misma geometría (tres ondas senoidales espejadas, envolvente (1 - x²)², suma de luz y la línea central), mismos colores
// (azules al escuchar, cian blanquecino al hablar) y la misma física de niveles, modos y fundidos.
// Determinista: el estado de cada instante se simula desde el segundo 0 a pasos fijos de 1/60 s. Sin azar ni relojes.
//
//   const o = Onda(canvas, { k: 2.2, guion: [[0.2, 'speaking'], [2.6, 'idle']], semilla: 0.7 });
//   o.dibujar(t)            // en el cuadro(t) de Pieza.registrar
//   k: escala de la onda (en el HUD mide 480 × 68 px como mucho). El canvas se fabrica a 2× para que no se vea blando con zoom.
window.Onda = (canvas, { k = 1, guion = [], semilla = 0, dpr = 2 }) => {
  const W = 500, H = 120, OX = W / 2, OY = H / 2, HALF = 240, AMP_MAX = 34;
  const FADE_IN = 0.25, FADE_OUT = 0.6, LINGER = 1.2, NB = 12, STEP = 4, DT = 1 / 60;
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const BLUE = hex('#60A5FA'), SKY = hex('#7DD3FC'), ICE = hex('#A5F3FC'), CORE = hex('#E0F7FF');
  const COL_LISTEN = [BLUE, SKY, ICE], COL_SPEAK = [SKY, ICE, CORE];
  const WAVES = [[1.4, 1.00, 0.0, 1.00, 0.46], [2.3, -1.35, 2.1, 0.78, 0.42], [3.4, 1.75, 4.2, 0.55, 0.38]];
  const GROUPS = [[0, 4], [4, 8], [8, 12]];
  const n = Math.floor(2 * HALF / STEP);
  const XN = Array.from({ length: n + 1 }, (_, i) => -1 + 2 * i / n);
  const XS = XN.map(x => OX + HALF * x), ENV = XN.map(x => (1 - x * x) ** 2);
  const smooth = u => (u = Math.max(0, Math.min(1, u)), u * u * (3 - 2 * u));
  const approach = (cur, tg, dt, tau) => cur + (tg - cur) * (1 - Math.exp(-dt / tau));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  canvas.width = W * k * dpr; canvas.height = H * k * dpr;
  canvas.style.width = W * k + 'px'; canvas.style.height = H * k + 'px';
  const cr = canvas.getContext('2d');

  const modo = t => { let m = 'idle'; for (const [t0, mm] of guion) if (t >= t0) m = mm; return m; };
  // la voz de quien habla: una envolvente de habla fija (el HUD recibe el nivel del micrófono)
  const vozTu = t => Math.max(0, Math.min(1, 0.5 + 0.3 * Math.sin(t * 8.3) * Math.sin(t * 1.9 + 0.4) + 0.15 * Math.sin(t * 15.1 + 1)));

  function estado(tFin) {
    const s = { alpha: 0, lu: 0, la: 0, think: 0, speak: 0, phase_u: 0, phase_a: 0, bands: new Array(NB).fill(0), idleSince: -99, modo: 'idle' };
    const pasos = Math.round(tFin / DT);
    for (let p = 1; p <= pasos; p++) {
      const t = p * DT, now = t + semilla * 37, m = modo(t);
      if (m !== s.modo) { if (m === 'idle') s.idleSince = t; s.modo = m; }
      if (m !== 'idle') s.alpha = Math.min(1, s.alpha + DT / FADE_IN);
      else if (t - s.idleSince > LINGER) s.alpha = Math.max(0, s.alpha - DT / FADE_OUT);
      const fr = DT * 30;
      const ur = m === 'listening' ? Math.min(1, vozTu(now) ** 0.7) : 0;
      let ar = 0;
      if (m === 'speaking') {
        ar = 0.40 + 0.22 * Math.sin(now * 7.1) * Math.sin(now * 2.3 + 1.0) + 0.10 * Math.sin(now * 13.7);
        ar = Math.min(1, Math.max(0, ar) ** 0.8);
      }
      s.lu += (ur - s.lu) * (1 - (1 - (ur > s.lu ? 0.5 : 0.12)) ** fr);
      s.la += (ar - s.la) * (1 - (1 - (ar > s.la ? 0.5 : 0.12)) ** fr);
      s.think = approach(s.think, m === 'thinking' ? 1 : 0, DT, 0.25);
      s.speak = approach(s.speak, m === 'speaking' ? 1 : 0, DT, 0.2);
      s.phase_u += DT * (0.9 + 0.8 * s.lu);
      s.phase_a += DT * (1.6 + 2.2 * s.la);
      const lvl = m === 'listening' ? s.lu : m === 'speaking' ? s.la : 0;
      let spec;
      if (m === 'listening' || m === 'speaking') {
        const c = 2.5 + 1.5 * Math.sin(now * 2.1);
        spec = Array.from({ length: NB }, (_, i) => lvl * (0.6 * Math.exp(-(((i - c) / 2.2) ** 2)) + 0.45 * Math.exp(-i / 5.0))
          * (0.75 + 0.25 * Math.sin(now * 9.1 + i * 2.3)));
      } else spec = new Array(NB).fill(0);
      for (let i = 0; i < NB; i++) { const v = spec[i]; s.bands[i] += (v - s.bands[i]) * (1 - (1 - (v > s.bands[i] ? 0.5 : 0.15)) ** fr); }
    }
    return s;
  }

  function dibujar(t) {
    const s = estado(t), now = t + semilla * 37;
    cr.setTransform(1, 0, 0, 1, 0, 0);
    cr.clearRect(0, 0, canvas.width, canvas.height);
    const a = smooth(s.alpha);
    if (a <= 0.001) return;
    cr.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    const th = s.think, lvl = Math.max(s.lu, s.la), breathe = th * (5.0 + 2.5 * Math.sin(now * 1.5));
    const amps = GROUPS.map(([lo, hi], i) => {
      let grp = 0; for (let j = lo; j < hi; j++) grp += s.bands[j]; grp /= hi - lo;
      const g = Math.min(1, (0.5 * grp + 0.5 * lvl) * 1.25);
      return (1 + (AMP_MAX - 1) * g * (1 - th * 0.8) + breathe) * WAVES[i][3];
    });
    const sp = s.speak, ph = s.phase_u * (1 - sp) + s.phase_a * sp, dim = 1 - 0.25 * th;
    cr.globalCompositeOperation = 'lighter';
    WAVES.forEach(([cyc, speed, p0, , al], i) => {
      const phase = ph * speed * 2 + p0, amp = amps[i];
      const hs = XN.map((x, j) => ENV[j] * amp * (0.58 + 0.42 * Math.sin(cyc * Math.PI * x + phase)));
      cr.beginPath(); cr.moveTo(XS[0], OY);
      for (let j = 0; j < XS.length; j++) cr.lineTo(XS[j], OY - hs[j]);
      for (let j = XS.length - 1; j >= 0; j--) cr.lineTo(XS[j], OY + hs[j]);
      cr.closePath();
      const c = mix(COL_LISTEN[i], COL_SPEAK[i], sp).map(v => Math.round(v * 255));
      cr.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${al * a * dim})`;
      cr.fill();
    });
    const g = cr.createLinearGradient(OX - HALF, 0, OX + HALF, 0), cc = CORE.map(v => Math.round(v * 255));
    for (const [u, al] of [[0, 0], [0.2, 0.7], [0.5, 1], [0.8, 0.7], [1, 0]]) g.addColorStop(u, `rgba(${cc[0]},${cc[1]},${cc[2]},${al * a * 0.95})`);
    cr.fillStyle = g; cr.fillRect(OX - HALF, OY - 0.6, 2 * HALF, 1.2);
    cr.globalCompositeOperation = 'source-over';
  }
  return { dibujar, W, H };
};
