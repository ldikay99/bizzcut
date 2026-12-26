// Color: mezclas y contraste medido (WCAG). Puro: sirve en Node y en la página.
export const rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
export const hex = c => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
export const mez = (a, b, k) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * k)); };
export const alfa = (c, a) => `rgba(${rgb(c).join(',')},${a})`;
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export const lumRGB = (r, g, b) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
export const lum = c => lumRGB(...rgb(c));
export const contrasteL = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
export const contraste = (a, b) => contrasteL(lum(a), lum(b));
/** El mismo color, oscurecido o aclarado lo justo para leerse sobre `fondo`. */
export function legible(c, fondo, min = 4.6) {
  const hacia = lum(fondo) > .22 ? '#000000' : '#ffffff'; for (let k = 0; k <= 1; k += .04) { const q = mez(c, hacia, k); if (contraste(q, fondo) >= min) return q; } return hacia;
}
/** La primera tinta de la lista que se lee bien sobre `fondo` (4,6:1); si ninguna, la de mayor contraste entre ellas, blanco y casi negro. */
export const tintaSobre = (fondo, lista = ['#ffffff', '#120c14']) => lista.find(c => contraste(c, fondo) >= 4.6) || [...lista, '#ffffff', '#120c14'].reduce((a, b) => (contraste(b, fondo) > contraste(a, fondo) ? b : a));
/** El color más cercano a `c` que se lee sobre todos esos fondos a la vez; prueba a aclararlo y a oscurecerlo y se queda con el cambio menor. */
export function legibleEn(c, fondos, k = 4.5) { const peor = q => Math.min(...fondos.map(f => contraste(q, f))); let m = c; for (let i = 0; i <= 25; i++) for (const h of ['#000000', '#ffffff']) { const q = mez(c, h, i / 25); if (peor(q) >= k) return q; if (peor(q) > peor(m)) m = q; } return m; }
/** La misma placa, apenas más honda (letra clara) o más clara (letra oscura), hasta que su letra se lea con margen: la luz de la escena siempre le quita algo. */
export const firme = (color, tinta, k = 5) => { const h = contraste(tinta, '#000000') > contraste(tinta, '#ffffff') ? '#000000' : '#ffffff'; let c = color; for (let i = 0; i < 16 && contraste(c, tinta) < k; i++) c = mez(c, h, .03); return c; };
/** Con luz de ventana o de hojas, la sombra oscurece la placa: si la letra clara puede, va clara. */
export const tintaCon = (T, color, tinta) => (T.luz.gobo && contraste(color, '#ffffff') > 2.8 ? '#ffffff' : tinta);
