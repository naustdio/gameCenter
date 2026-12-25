// Sala del anfitrión y la pantalla pública / celulares: lo genérico vive en shared/sala.js (aquí solo el prefijo 'cg' de este juego).
import { codigoSala, limpiarSala, esSalaEnLinea, LARGO_LOCAL, LARGO_LINEA, crearCanalLocal as local, crearCanalRealtime as realtime, crearCanalPrivado as privado, idPrivado, esIdPrivado } from '../../../shared/sala.js';
export { codigoSala, limpiarSala, esSalaEnLinea, LARGO_LOCAL, LARGO_LINEA, idPrivado, esIdPrivado };
const PREFIJO = 'cg';
export const crearCanalLocal = sala => local(sala, { prefijo: PREFIJO });
export const crearCanalRealtime = (db, sala) => realtime(db, sala, { prefijo: PREFIJO });
// Canal privado de un jugador (la palabra en juego solo viaja por aquí); sin `db` usa BroadcastChannel.
export const crearCanalJugador = (db, sala, jugadorId) => privado(db, sala, jugadorId, { prefijo: PREFIJO });
