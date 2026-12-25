// Canal del anfitrión y la pública: lo genérico vive en shared/sala.js (prefijo 'mx' = nombres de canal de siempre).
import { codigoSala, limpiarSala, esSalaEnLinea, LARGO_LOCAL, LARGO_LINEA, crearCanalLocal as local, crearCanalRealtime as realtime } from '../../../shared/sala.js';
export { codigoSala, limpiarSala, esSalaEnLinea, LARGO_LOCAL, LARGO_LINEA };
const PREFIJO = 'mx';
export const crearCanalLocal = sala => local(sala, { prefijo: PREFIJO });
export const crearCanalRealtime = (db, sala) => realtime(db, sala, { prefijo: PREFIJO });

import { totalesFinal, pendientesFinal, jugadorActual, jugadorSiguiente, resumenRonda } from './engine.js';

// Ronda final: la TV solo ve la columna del jugador que está jugando; las dos se revelan al final.
function instantaneaFinal(g) {
  const f = g.final;
  if (!f) return null;
  const activa = f.fase === 'j1' ? 0 : f.fase === 'j2' ? 1 : null;
  const revelado = f.fase === 'resultado';
  const columna = p => f.preguntas.map((_, i) => { const r = f.resp[p][i]; return r && (revelado || p === activa) ? { texto: r.texto, puntos: r.puntos } : null; });
  const t = totalesFinal(f);
  return {
    fase: f.fase, familia: g.familias[f.familia]?.nombre ?? '', color: g.familias[f.familia]?.color ?? '#fff',
    jugador: f.jugador, idx: f.idx, nombres: [f.jugadores?.[0] ?? null, f.jugadores?.[1] ?? null], pendientes: pendientesFinal(f), meta: f.meta, premio: f.premio, segJ1: f.segJ1, segJ2: f.segJ2,
    titulos: f.preguntas.map(q => q.titulo), columnas: [columna(0), columna(1)],
    parcial: activa === null ? null : t.jugador[activa],
    jugadores: revelado ? t.jugador : null, total: revelado ? t.total : null, gano: revelado ? t.gano : null,
  };
}

// Lo que ve el público: las respuestas ocultas nunca salen de la vista del anfitrión.
export function instantaneaPublica(g, ui) {
  return {
    g: {
      familias: g.familias.map(f => ({ nombre: f.nombre, color: f.color, puntos: f.puntos, miembros: f.miembros ?? [], capitan: f.capitan ?? 0 })), turno: g.turno, ronda: g.ronda, rondasMax: g.rondasMax, objetivo: g.objetivo,
      final: instantaneaFinal(g),
      cara: g.cara ? { fase: g.cara.fase, buzz: g.cara.buzz, ganador: g.cara.ganador, intentos: g.cara.intentos, par: g.cara.par ?? [0, 0], agotado: !!g.cara.agotado } : null,
      banco: g.banco, mult: g.mult, strikes: g.strikes, maxStrikes: g.maxStrikes, enRobo: g.enRobo, cerrada: g.cerrada,
      // juego guiado: quién responde (y quién sigue) y, al cerrar la ronda, el resumen; solo nombres y puntos ya públicos
      turnoJ: g.turnoJ ? { ...g.turnoJ } : null, roboJ: g.roboJ ? { ...g.roboJ } : null,
      jugador: jugadorActual(g) && { ...jugadorActual(g), siguiente: jugadorSiguiente(g) }, resumen: resumenRonda(g),
      titulo: ui.verPregunta && g.pregunta ? g.pregunta.titulo : '',
      respuestas: g.pregunta ? g.pregunta.respuestas.map((r, i) => g.reveladas[i] ? { texto: r.texto, puntos: r.puntos } : null) : [],
    },
    ui,
  };
}
