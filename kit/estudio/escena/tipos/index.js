// Los tipos de escena. Para sumar uno: su archivo aquí y su ficha en ../catalogo.js.
import gancho from './gancho.js'; import titular from './titular.js'; import chat from './chat.js'; import antesdespues from './antesdespues.js'; import lista from './lista.js'; import cifra from './cifra.js'; import producto from './producto.js'; import rafaga from './rafaga.js'; import cierre from './cierre.js'; import edicion from './edicion.js';
export const TIPOS = { gancho, titular, chat, antesdespues, lista, cifra, producto, rafaga, cierre, edicion };
import { TIPOS_EFECTO } from '../efectos/index.js'; Object.assign(TIPOS, TIPOS_EFECTO);
