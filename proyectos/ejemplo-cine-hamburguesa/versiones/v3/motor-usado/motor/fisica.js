// Cuerpo rígido (bloque) contra la mesa: impulsos en las 8 esquinas, rebote y rozamiento. Determinista; se calcula una vez y se guarda.
export const G = 46, MEDIO = [.697, .697, .198], PASO = 1 / 960, GUARDA = 1 / 240;
export const azar = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const rot = (q, v) => { const [x, y, z, w] = q, cx = 2 * (y * v[2] - z * v[1]), cy = 2 * (z * v[0] - x * v[2]), cz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * cx + y * cz - z * cy, v[1] + w * cy + z * cx - x * cz, v[2] + w * cz + x * cy - y * cx]; };
const eje = (x, y, z, a) => { const n = Math.hypot(x, y, z), s = Math.sin(a / 2) / n; return [x * s, y * s, z * s, Math.cos(a / 2)]; };
const [HA, HB, HC] = MEDIO, I0 = 3 / (HB * HB + HC * HC), I1 = 3 / (HA * HA + HC * HC), I2 = 3 / (HA * HA + HB * HB);   // inversos, masa 1
// velocidad horizontal posible de cada bloque al soltarse: todos entran por la derecha o de frente, nunca por detrás del texto
const RANGO = [[[-13, -3], [-9, 5]], [[-8, -.5], [-9, 3]], [[-15, -5], [-7, 3]], [[-9, -.5], [-7, 3]]];
export function salida(k, s) { const r = azar(s * 7 + 13), [[a, b], [c, d]] = RANGO[k], o = { alto: 2.2 + r() * 6, vy: -5 + r() * 8, vx: a + r() * (b - a), vz: c + r() * (d - c) }; for (const q in o) o[q] = +o[q].toFixed(2); return o; }
/** o: { alto, vx, vy, vz } de salida; la semilla decide inclinación y giro. */
export function simular(semilla, dur = 2.6, o = {}) {
  const r = azar(semilla), dir = r() * 6.283, tilt = .2 + r() * .9; r(); let [qx, qy, qz, qw] = qm(eje(Math.cos(dir), 0, Math.sin(dir), tilt), eje(1, 0, 0, -Math.PI / 2));
  let px = 0, py = o.alto ?? 8.5, pz = 0, vx = o.vx ?? 0, vy = o.vy ?? -1.5, vz = o.vz ?? 0, wx = (r() - .5) * 9, wy = (r() - .5) * 5, wz = (r() - .5) * 9;
  const est = [], golpes = [], N = Math.round(dur / PASO), cada = Math.round(GUARDA / PASO); let toque = -1, ult = 0, quietos = 0;
  for (let n = 0; n <= N; n++) {
    if (n % cada === 0) { est.push([px, py, pz, qx, qy, qz, qw]); if (quietos > 60) { const e = est.at(-1), F = Math.floor(N / cada) + 1; while (est.length < F) est.push(e); break; } }
    vy -= G * PASO; let imp = 0;
    if (py < 1.03) {
      const a = 1 - 2 * (qy * qy + qz * qz), b = 2 * (qx * qy - qz * qw), c = 2 * (qx * qz + qy * qw), d = 2 * (qx * qy + qz * qw), e = 1 - 2 * (qx * qx + qz * qz), f = 2 * (qy * qz - qx * qw), g = 2 * (qx * qz - qy * qw), h = 2 * (qy * qz + qx * qw), i = 1 - 2 * (qx * qx + qy * qy);
      // inverso de la inercia en ejes del mundo: R·I⁻¹·Rᵀ
      const m00 = a * a * I0 + b * b * I1 + c * c * I2, m01 = a * d * I0 + b * e * I1 + c * f * I2, m02 = a * g * I0 + b * h * I1 + c * i * I2, m11 = d * d * I0 + e * e * I1 + f * f * I2, m12 = d * g * I0 + e * h * I1 + f * i * I2, m22 = g * g * I0 + h * h * I1 + i * i * I2;
      for (let it = 0; it < 6; it++) for (let k = 0; k < 8; k++) {
        const ex = k & 1 ? HA : -HA, ey = k & 2 ? HB : -HB, ez = k & 4 ? HC : -HC, dy = d * ex + e * ey + f * ez; if (py + dy > .0005) continue; const dx = a * ex + b * ey + c * ez, dz = g * ex + h * ey + i * ez;
        const ux = vx + wy * dz - wz * dy, uy = vy + wz * dx - wx * dz, uz = vz + wx * dy - wy * dx; if (uy >= 0) continue;
        // brazo normal: d×(0,1,0) = (-dz,0,dx)
        const qa = -m00 * dz + m02 * dx, qc = -m02 * dz + m22 * dx, kn = 1 - qa * dz + qc * dx, jn = -(1 + (it === 0 && uy < -2.2 ? .30 : 0)) * uy / kn; let jx = 0, jz = 0; const um = Math.hypot(ux, uz);
        if (um > 1e-5) { const tx = ux / um, tz = uz / um, rx = dy * tz, ry = dz * tx - dx * tz, rz = -dy * tx, kt = 1 + rx * (m00 * rx + m01 * ry + m02 * rz) + ry * (m01 * rx + m11 * ry + m12 * rz) + rz * (m02 * rx + m12 * ry + m22 * rz), jt = Math.min(um / kt, .42 * jn); jx = -tx * jt; jz = -tz * jt; }
        vx += jx; vy += jn; vz += jz; const lx = dy * jz - dz * jn, ly = dz * jx - dx * jz, lz = dx * jn - dy * jx; wx += m00 * lx + m01 * ly + m02 * lz; wy += m01 * lx + m11 * ly + m12 * lz; wz += m02 * lx + m12 * ly + m22 * lz; imp += jn;
      }
    }
    const s = n * PASO; if (imp > 0 && toque < 0) toque = s; if (imp > .9 && s - ult > .045) { golpes.push([s, imp]); ult = s; }
    px += vx * PASO; py += vy * PASO; pz += vz * PASO; const H = .5 * PASO, nx = qx + H * (wx * qw + wy * qz - wz * qy), ny = qy + H * (wy * qw + wz * qx - wx * qz), nz = qz + H * (wz * qw + wx * qy - wy * qx), nw = qw - H * (wx * qx + wy * qy + wz * qz), l = 1 / Math.hypot(nx, ny, nz, nw); qx = nx * l; qy = ny * l; qz = nz * l; qw = nw * l;
    if (py < 1.03) { let f = 0; for (let k = 0; k < 8; k++) { const y = py + 2 * (qx * qy + qz * qw) * (k & 1 ? HA : -HA) + (1 - 2 * (qx * qx + qz * qz)) * (k & 2 ? HB : -HB) + 2 * (qy * qz - qx * qw) * (k & 4 ? HC : -HC); if (y < f) f = y; } py -= f * .6; }
    if (toque > 0) { const f = Math.exp(-PASO * 1.6); wx *= f; wy *= f; wz *= f; quietos = Math.abs(vx) + Math.abs(vy) + Math.abs(vz) + Math.abs(wx) + Math.abs(wy) + Math.abs(wz) < .12 ? quietos + 1 : 0; }
  }
  return { est, toque, golpes };
}
/** Coloca la trayectoria entera (giro sobre la vertical y traslado) para que acabe en (x,z) con el giro pedido. El bloque es
 *  igual cada 90°, así que se elige en cuál de sus cuatro lados va el dibujo para girar la trayectoria lo menos posible (m.gira). */
export function colocar(sim, x, z, giro) {
  const f = sim.est.at(-1); let mejor = null;
  for (let k = 0; k < 4; k++) { const lado = eje(0, 0, 1, k * Math.PI / 2), up = rot(qm(f.slice(3), lado), [0, 1, 0]); let d = giro - Math.atan2(-up[0], -up[2]); d = Math.atan2(Math.sin(d), Math.cos(d)); if (!mejor || Math.abs(d) < Math.abs(mejor.d)) mejor = { d, lado }; }
  const g = eje(0, 1, 0, mejor.d), o = rot(g, f.slice(0, 3));
  return { ...sim, gira: mejor.d, est: sim.est.map(e => { const p = rot(g, e.slice(0, 3)); return [p[0] - o[0] + x, p[1], p[2] - o[2] + z, ...qm(qm(g, e.slice(3)), mejor.lado)]; }) };
}
export function pose(sim, s) {
  const k = Math.max(0, Math.min(sim.est.length - 1.001, s / GUARDA)), i = Math.floor(k), f = k - i, A = sim.est[i], B = sim.est[i + 1], sg = A[3] * B[3] + A[4] * B[4] + A[5] * B[5] + A[6] * B[6] < 0 ? -1 : 1;
  const m = A.map((x, j) => x + ((j > 2 ? sg : 1) * B[j] - x) * f), n = Math.hypot(m[3], m[4], m[5], m[6]); return { p: m.slice(0, 3), q: m.slice(3).map(x => x / n) };
}
