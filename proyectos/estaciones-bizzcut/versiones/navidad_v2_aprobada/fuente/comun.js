// Piezas compartidas: onda de audio, logo.
function onda(el, n, color, alto, semilla, cortes) {
  let s = semilla || 7;
  for (let k = 0; k < n; k++) {
    s = (s * 9301 + 49297) % 233280;
    const r = s / 233280;
    const env = .25 + .75 * Math.abs(Math.sin(k / 7.3) * Math.cos(k / 23));
    let h = 4 + alto * r * env;
    const silencio = cortes && cortes.some(([a, b]) => k >= a && k < b);
    if (silencio) h = 3;
    const u = document.createElement('u');
    u.style.height = h + 'px';
    u.style.background = silencio ? 'var(--apagado)' : color;
    el.appendChild(u);
  }
}
function logo(color, fondo) {
  return `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${color}"/><rect x="17" y="8" width="30" height="48" rx="7" fill="${fondo}"/><path d="M27 21v22l17-11z" fill="${color}"/><path d="M12 47L52 17" stroke="${color}" stroke-width="5" stroke-linecap="round"/><path d="M12 47L52 17" stroke="${fondo}" stroke-width="1.6" stroke-linecap="round"/></svg>`;
}
const CHISPA = '<svg viewBox="0 0 24 24"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z" fill="currentColor"/></svg>';
const TIJERA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/></svg>';
