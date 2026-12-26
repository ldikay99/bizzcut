// Dónde va cada cosa en cada formato. cuadro: [x, y, tamaño] del cuadro 3D, en unidades desde el centro. seguro: izquierda, derecha, arriba, abajo.
import * as THREE from 'three';
const camara = (W, H) => { const d = 1920 / 200 / Math.tan(15 * Math.PI / 180), c = new THREE.PerspectiveCamera(2 * Math.atan(H / 200 / d) * 180 / Math.PI, W / H, 1, 400); c.position.z = d; return c; };
export const FORMATOS = {
  '9x16': { W: 1080, H: 1920, seguro: [60, 1020, 270, 1450], cuadro: [0, -.5, 1], riega: 1, abanico: 1,
    entrada: { cx: 540, cy: 860, tope: 810, alto: 760, px: 180, fuerte: 1.18 }, tema: { cx: 540, cy: 880, tope: 810, alto: 420, px: 300 }, foto: { cx: 540, cy: 1235, tope: 810, alto: 480, px: 150, fuerte: 1.45 }, problema: { cx: 540, cy: 420, tope: 810, alto: 300, px: 190 }, giro: { cx: 540, cy: 430, tope: 810, alto: 400, px: 215 }, paso: { cx: 540, cy: 420, tope: 810, alto: 250, px: 210 }, marca: { cx: 540, cy: 398, tope: 810, alto: 250, px: 130 },
    metal: { y: 1.5, ancho: 6.8, alto: 5.5 }, metalSolo: { y: .6, ancho: 8.2 }, nombre: { cx: 540, cy: 1210, tope: 800, alto: 230, px: 190 }, cierre: { icono: [540, 440, 250], sigue: { cx: 540, cy: 670, tope: 800, alto: 190, px: 160 }, cuenta: [540, 860, 800, 78], otras: [540, 1012, 90, 64, 1], final: { cx: 540, cy: 1340, tope: 800, alto: 190, px: 110 } } },
  '16x9': { W: 1920, H: 1080, seguro: [96, 1824, 76, 1010], cuadro: [4.35, 0, .93], riega: .55, abanico: .62,
    entrada: { cx: 960, cy: 540, tope: 1500, alto: 640, px: 190, fuerte: 1.12 }, tema: { cx: 960, cy: 540, tope: 1500, alto: 420, px: 330 }, foto: { cx: 960, cy: 815, tope: 1560, alto: 330, px: 150, fuerte: 1.15 }, problema: { cx: 500, cy: 540, tope: 800, alto: 560, px: 190 }, giro: { cx: 500, cy: 540, tope: 780, alto: 640, px: 215 }, paso: { cx: 500, cy: 540, tope: 780, alto: 500, px: 210 }, marca: { cx: 500, cy: 540, tope: 780, alto: 460, px: 190 },
    metal: { x: 4.3, y: 1.35, ancho: 6.6, alto: 4.7 }, metalSolo: { y: 0, ancho: 7.8 }, nombre: { cx: 1390, cy: 850, tope: 760, alto: 220, px: 170 }, cierre: { icono: [960, 190, 190], sigue: { cx: 960, cy: 385, tope: 1500, alto: 170, px: 140 }, cuenta: [960, 550, 900, 84], otras: [960, 706, 84, 60, 3], final: { cx: 960, cy: 880, tope: 1500, alto: 170, px: 124 } } },
};
for (const F of Object.values(FORMATOS)) F.camara = camara(F.W, F.H);
