// Una ficha por estación: color, consola, frase, orden a Claude y qué efectos lleva. Para una campaña nueva, copia una y cambia los datos.
const NEGRA = { cuerpo: '#1a1b20', canto: '#0b0b0e', pad: '#2b2c33', pant: '#0e0f13', tinta: '#f4f4f6', gris: '#9a9ba6' };
const CREMA = { cuerpo: '#fff6f3', canto: '#dcbcc2', pad: '#ffffff', pant: '#fffdfc', tinta: '#3a1426', gris: '#a67a8b' };
const TEMAS = {
  invierno: { fondo: 'radial-gradient(70% 90% at 76% 45%,#b9ecff 0%,#5cc0fa 45%,#2b86dc 100%)', tinta: '#071d33', acento: '#FF5200', claro: '#e9f7ff', consola: NEGRA,
    frase: ['Edita en frío.', 'Publica en caliente.'], orden: 'Corta los silencios y subtitúlalo', sombra: '8,60,120' },
  primavera: { fondo: 'radial-gradient(70% 90% at 76% 45%,#fff0f4 0%,#ffc2d6 42%,#ff8fb6 100%)', tinta: '#4a0f2b', acento: '#F0246E', claro: '#fff3f7', consola: CREMA,
    frase: ['Siembra una idea.', 'Cosecha un reel.'], orden: 'Convierte esta idea en un reel', sombra: '150,30,80' },
  verano: { fondo: 'radial-gradient(70% 90% at 76% 42%,#fff2a0 0%,#ffd02a 40%,#ff9a1f 100%)', tinta: '#2b1500', acento: '#FF4A1C', claro: '#fff8e0', consola: NEGRA,
    frase: ['Tú, a la playa.', 'BizzCut edita.'], orden: 'Edítalo mientras descanso', sombra: '140,60,0' },
  otono: { fondo: 'radial-gradient(70% 90% at 76% 45%,#f7a04a 0%,#d65f1c 46%,#8e2f10 100%)', tinta: '#fff3e2', acento: '#FFB01F', claro: '#fff3e2', consola: { ...NEGRA, cuerpo: '#241a17', canto: '#110b09', pad: '#3a2b26', pant: '#140e0c' }, sobre: '#2b1308',
    frase: ['Aquí solo caen', 'los silencios.'], orden: 'Quita cada pausa que sobre', sombra: '60,15,0' },
};
