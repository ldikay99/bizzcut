// Escenas y pasos de efecto que se suman a los del motor. Para agregar uno: su archivo en ../tipos/, su línea aquí y su ficha en catalogo.js.
import fuego from '../tipos/fuego.js'; import fotos from '../tipos/fotos.js'; import arma from '../tipos/arma.js'; import vidrio from '../tipos/vidrio.js'; import letras3d from '../tipos/letras3d.js'; import bloques from '../tipos/bloques.js'; import dibuja from '../tipos/dibuja.js';
import oro from '../tipos/oro.js'; import cuadritos from '../tipos/cuadritos.js'; import puestos from '../tipos/puestos.js'; import papelitos from '../tipos/papelitos.js'; import qr from '../tipos/qr.js';
import { filtroTele } from './televisor.js'; import { PASOS_EFECTO } from './catalogo.js';
export { cruza } from './pasos.js'; export { PASOS_EFECTO };
export const TIPOS_EFECTO = { fuego, fotos, arma, vidrio, letras3d, bloques, dibuja, oro, cuadritos, puestos, papelitos, qr };
export const FILTROS = { televisor: filtroTele };
