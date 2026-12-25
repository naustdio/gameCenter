// Lo que viaja por la sala: instantánea pública (TV y celulares) y mensajes privados anfitrión <-> actor.
// Regla de oro: la palabra en juego (`g.turno.actual`) NUNCA sale en la instantánea pública.
import { resumenTurno, ganador, turnosTotales, esUltimoTurno } from './engine.js';

const equipoPublico = e => ({ nombre: e.nombre, color: e.color, puntos: e.puntos, miembros: (e.miembros ?? []).map(m => ({ nombre: m.nombre })), capitan: e.capitan ?? 0 });

function turnoPublico(g) {
  const t = g.turno;
  if (!t) return null;
  const r = resumenTurno(g);
  return {
    id: t.id, equipo: t.equipo, equipoNombre: g.equipos[t.equipo].nombre, actor: t.actor.nombre, fase: t.fase,
    modo: t.modo, modalidad: t.modalidad,            // la modalidad se anuncia a todos; la palabra, nunca
    rebote: t.rebote ? { equipo: t.rebote.equipo, equipoNombre: g.equipos[t.rebote.equipo].nombre, seg: t.rebote.seg } : null,
    segundos: g.config.segundos, restante: t.restante,
    aciertos: r.aciertos, saltadas: r.saltadas, perdidas: r.perdidas, robadas: r.robadas, puntosTurno: r.puntos, puntosRobo: r.robo,
    hayPalabra: !!t.actual,                       // solo avisa que hay una palabra en juego, nunca cuál es
    palabras: t.palabras.map(p => ({ id: p.id, texto: p.texto, dificultad: p.dificultad, categoria: p.categoria, emoji: p.emoji ?? null, estado: p.estado, puntos: p.puntos, bono: p.bono })),
  };
}

export function instantaneaPublica(g, ui = {}) {
  const gan = g.fase === 'final' ? ganador(g) : null;
  return {
    g: {
      fase: g.fase, ultimo: esUltimoTurno(g), ronda: g.ronda, rondasMax: g.config.rondas, turnoNum: g.turnoNum, turnosTotal: turnosTotales(g),
      entreTurnos: g.config.entreTurnos, entreSeg: g.config.entreSeg, modoGuiado: g.config.modoGuiado,
      modo: g.config.modo, finPor: g.config.finPor, meta: g.config.meta, rebote: g.config.rebote, reboteSeg: g.config.reboteSeg, bonoSeg: g.config.bonoSeg, desempate: !!g.desempate,
      equipos: g.equipos.map(equipoPublico),
      turno: turnoPublico(g),
      resumen: g.turno?.fase === 'resumen' ? resumenTurno(g) : null,
      ganador: gan ? g.equipos.indexOf(gan) : null,
    },
    ui: { ...ui },
  };
}

// ---------------------------------------------------------------------------------------------
// Mensajes privados (canal por jugador). Anfitrión -> actor: turno, palabra, reloj, fin.
// Actor -> anfitrión: listo, juicio. El anfitrión valida SIEMPRE lo que llega con `validarJuicio` / `validarListo`.
// ---------------------------------------------------------------------------------------------
export const mensajesPrivados = {
  turno: g => ({ t: 'turno', turnoId: g.turno.id, equipo: g.turno.equipo, equipoNombre: g.equipos[g.turno.equipo].nombre, color: g.equipos[g.turno.equipo].color, actor: g.turno.actor.nombre, modalidad: g.turno.modalidad, modo: g.turno.modo, segundos: g.config.segundos,
    ...(g.turno.rebote ? { rebote: { equipo: g.turno.rebote.equipo, equipoNombre: g.equipos[g.turno.rebote.equipo].nombre, seg: g.turno.rebote.seg } } : {}) }),
  palabra: g => {
    const a = g.turno?.actual;
    return a ? { t: 'palabra', turnoId: g.turno.id, palabra: { id: a.id, texto: a.texto, dificultad: a.dificultad, emoji: a.emoji ?? null }, desde: a.desde } : null;
  },
  reloj: seg => ({ t: 'reloj', seg }),
  fin: g => ({ t: 'fin', resumen: resumenTurno(g) }),
  listo: turnoId => ({ t: 'listo', turnoId }),
  juicio: (turnoId, palabraId, accion) => ({ t: 'juicio', turnoId, palabraId, accion }),
};

export const ACCIONES = ['acertada', 'saltada'];

// Devuelve 'acertada' | 'saltada' si el juicio es del turno y la palabra vigentes; si no, null.
export function validarJuicio(m, turnoId, palabraActualId) {
  if (!m || typeof m !== 'object' || m.t !== 'juicio') return null;
  if (palabraActualId === null || palabraActualId === undefined) return null;
  if (m.turnoId !== turnoId || String(m.palabraId) !== String(palabraActualId)) return null;
  return ACCIONES.includes(m.accion) ? m.accion : null;
}
export const validarListo = (m, turnoId) => !!m && typeof m === 'object' && m.t === 'listo' && m.turnoId === turnoId;
