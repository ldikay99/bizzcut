// Escena vacía a propósito: solo el fondo durante el primer segundo. Sirve para comprobar el aviso de revisa.
export async function crea(e) { await e.fondo({ sep: 2 }); e.titular(['Tarde'], e.zona, { desde: 1.2 }); }
