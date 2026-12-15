// Reglas de una partida de Caras y Gestos. Sin DOM: todo lo que cambia pasa por estas funciones.
// Un turno = un actor de un equipo ve palabras en su celular y su equipo adivina hasta que se acaba el tiempo.

export const COLORES = ['#e63946', '#2a9d8f', '#f4a261', '#8d6bd1'];
export const MAX_MIEMBROS = 12, MAX_NOMBRE = 24, MAX_EQUIPO = 20;
export const NIVELES = ['facil', 'media', 'dificil'];
const BASE = { facil: 1, media: 2, dificil: 3 };

const num = (v, min, max, def) => {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), min), max) : def;
};

// ---------------------------------------------------------------------------------------------
// Integrantes de un equipo: `miembros: [{nombre}]` y `capitan` (índice en `miembros`, por defecto 0).
// Sin integrantes todo funciona a nivel de equipo.
// ---------------------------------------------------------------------------------------------
export const limpiarNombre = n => String(n ?? '').trim().slice(0, MAX_NOMBRE);

// Acepta {nombre} o texto suelto; descarta vacíos y recorta al máximo.
export function limpiarMiembros(lista) {
  if (!Array.isArray(lista)) return [];
  return lista.map(m => limpiarNombre(typeof m === 'string' ? m : m?.nombre)).filter(Boolean).slice(0, MAX_MIEMBROS).map(nombre => ({ nombre }));
}
export function limpiarCapitan(capitan, total) {
  const n = Math.round(Number(capitan));
  return Number.isFinite(n) && n >= 0 && n < total ? n : 0;
}

// Orden de turnos: el capitán primero y luego los demás en orden de registro. `indice` = posición en `miembros`.
export function ordenMiembros(e) {
  const lista = (e?.miembros ?? []).map((m, indice) => ({ nombre: m.nombre, indice }));
  const cap = limpiarCapitan(e?.capitan, lista.length);
  return lista.length ? [lista[cap], ...lista.filter(m => m.indice !== cap)] : [];
}

export function agregarMiembro(e, nombre) {
  const n = limpiarNombre(nombre);
  e.miembros ??= [];
  if (!n || e.miembros.length >= MAX_MIEMBROS) return false;
  e.miembros.push({ nombre: n });
  e.capitan = limpiarCapitan(e.capitan, e.miembros.length);
  return true;
}
// Quitar al capitán deja de capitán al primero de la lista; quitar a otro conserva al mismo capitán.
export function quitarMiembro(e, i) {
  if (!Number.isInteger(i) || !e.miembros || i < 0 || i >= e.miembros.length) return false;
  const cap = limpiarCapitan(e.capitan, e.miembros.length);
  e.miembros.splice(i, 1);
  e.capitan = i === cap ? 0 : i < cap ? cap - 1 : cap;
  return true;
}
export function ponerCapitan(e, i) {
  if (!Number.isInteger(i) || !e.miembros || i < 0 || i >= e.miembros.length) return false;
  e.capitan = i;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Partida
// g = { fase:'registro'|'turno'|'final', config, equipos:[{nombre,color,puntos,miembros,capitan}], ronda, turnoNum,
//       rotacion:[turnos jugados por equipo], turno:null | {id, equipo, actor:{pos,indice,nombre}, fase:'listo'|'actuando'|'resumen',
//       palabras:[{id,texto,dificultad,categoria,estado,puntos,bono}], actual:{id,texto,dificultad,categoria,desde,restanteAlAparecer}|null,
//       restante, puntos} }
// ---------------------------------------------------------------------------------------------
export function nuevaPartida({ equipos = [], segundos = 60, rondas = 3, bonoSeg = 10, penalizaSalto = false, entreTurnos = 'auto', entreSeg = 5, modoGuiado = true } = {}) {
  const lista = (Array.isArray(equipos) && equipos.length ? equipos : ['Equipo 1', 'Equipo 2']).slice(0, 4);
  while (lista.length < 2) lista.push(`Equipo ${lista.length + 1}`);
  const eqs = lista.map((e, i) => {
    const o = typeof e === 'string' ? { nombre: e } : (e ?? {});
    const miembros = limpiarMiembros(o.miembros);
    return { nombre: String(o.nombre || `Equipo ${i + 1}`).trim().slice(0, MAX_EQUIPO) || `Equipo ${i + 1}`, color: o.color || COLORES[i % COLORES.length], puntos: 0, miembros, capitan: limpiarCapitan(o.capitan, miembros.length) };
  });
  return {
    fase: 'registro', ronda: 1, turnoNum: 0, turno: null, rotacion: eqs.map(() => 0), equipos: eqs,
    config: {
      segundos: num(segundos, 5, 180, 60), rondas: num(rondas, 1, 10, 3), bonoSeg: num(bonoSeg, 0, 60, 10), penalizaSalto: !!penalizaSalto,
      entreTurnos: entreTurnos === 'manual' ? 'manual' : 'auto', entreSeg: num(entreSeg, 0, 30, 5), modoGuiado: modoGuiado !== false,
    },
  };
}

export const turnosTotales = g => g.config.rondas * g.equipos.length;
export const esUltimoTurno = g => g.fase === 'turno' && g.turnoNum >= turnosTotales(g);

// Prepara el turno `n`: equipo alterno y actor que avanza por `ordenMiembros` (da la vuelta).
function prepararTurno(g, n) {
  const equipo = (n - 1) % g.equipos.length;
  const orden = ordenMiembros(g.equipos[equipo]);
  const k = g.rotacion[equipo]++;
  const m = orden.length ? orden[k % orden.length] : null;
  g.turnoNum = n;
  g.ronda = Math.floor((n - 1) / g.equipos.length) + 1;
  g.turno = {
    id: `t${n}`, equipo, actor: { pos: m ? k % orden.length : 0, indice: m ? m.indice : null, nombre: m ? m.nombre : null },
    fase: 'listo', palabras: [], actual: null, restante: g.config.segundos, puntos: 0,
  };
}

// Pasa del registro al primer turno (en fase 'listo').
export function iniciarPartida(g) {
  if (g.fase !== 'registro') return g;
  g.fase = 'turno';
  prepararTurno(g, 1);
  return g;
}

const hayTurno = (g, fase) => g.fase === 'turno' && g.turno?.fase === fase;
const nuevaActual = (p, g, ahora) => ({
  id: String(p.id ?? `p${g.turno.palabras.length + 1}`), texto: String(p.texto ?? ''), dificultad: p.dificultad ?? 'facil', categoria: p.categoria ?? '',
  desde: ahora, restanteAlAparecer: g.turno.restante,
});

export function empezarTurno(g, palabra, ahora = Date.now()) {
  if (!hayTurno(g, 'listo') || !palabra) return false;
  g.turno.fase = 'actuando';
  g.turno.restante = g.config.segundos;
  g.turno.actual = nuevaActual(palabra, g, ahora);
  return true;
}

// Entrega la palabra siguiente cuando no hay una en juego (después de acertar/saltar) y queda tiempo.
export function siguientePalabra(g, palabra, ahora = Date.now()) {
  if (!hayTurno(g, 'actuando') || g.turno.actual || !palabra || g.turno.restante <= 0) return false;
  g.turno.actual = nuevaActual(palabra, g, ahora);
  return true;
}

// Bono de rapidez: se acertó a los `bonoSeg` segundos o antes de aparecer (bonoSeg 0 = sin bono).
export const hayBono = (seg, config) => (config?.bonoSeg ?? 0) > 0 && Number.isFinite(seg) && seg <= config.bonoSeg;
export function puntosPalabra(dificultad, seg, config) {
  const base = BASE[dificultad] ?? (Number.isFinite(Number(dificultad)) ? Math.min(Math.max(Math.round(Number(dificultad)), 1), 3) : 1);
  return base + (hayBono(seg, config) ? 1 : 0);
}

// Cierra la palabra en juego con un estado. Idempotente: solo actúa si `palabraId` es la palabra actual.
function juzgar(g, palabraId, estado, puntos, bono) {
  const a = g.turno?.actual;
  if (!hayTurno(g, 'actuando') || !a || a.id !== String(palabraId)) return false;
  g.turno.palabras.push({ id: a.id, texto: a.texto, dificultad: a.dificultad, categoria: a.categoria, estado, puntos, bono });
  g.turno.actual = null;
  return true;
}
export function acertar(g, palabraId, seg) {
  const a = g.turno?.actual;
  if (!a || a.id !== String(palabraId)) return false;
  return juzgar(g, palabraId, 'acertada', puntosPalabra(a.dificultad, seg, g.config), hayBono(seg, g.config) ? 1 : 0);
}
export function saltar(g, palabraId) { return juzgar(g, palabraId, 'saltada', g.config.penalizaSalto ? -1 : 0, 0); }

// Se acabó el reloj: la palabra en curso queda perdida (0 puntos). Devuelve false si ya no había nada que cerrar.
export function tiempoAgotado(g) {
  if (!hayTurno(g, 'actuando')) return false;
  const a = g.turno.actual;
  if (!a && g.turno.restante <= 0) return false;
  if (a) juzgar(g, a.id, 'perdida', 0, 0);
  g.turno.restante = 0;
  return true;
}

export function ponerRestante(g, seg) {
  if (!g.turno) return false;
  const n = Number(seg);
  if (Number.isFinite(n)) g.turno.restante = Math.min(Math.max(n, 0), g.config.segundos);
  return true;
}

// Suma los puntos del turno al equipo (nunca menos de 0 por turno) y pasa al resumen.
export function cerrarTurno(g) {
  if (g.fase !== 'turno' || !g.turno || g.turno.fase === 'resumen') return false;
  if (g.turno.actual) juzgar(g, g.turno.actual.id, 'perdida', 0, 0);
  g.turno.restante = 0;
  const total = Math.max(0, g.turno.palabras.reduce((s, p) => s + p.puntos, 0));
  g.turno.puntos = total;
  g.equipos[g.turno.equipo].puntos += total;
  g.turno.fase = 'resumen';
  return true;
}

// Avanza al siguiente equipo/actor; tras el último turno de la última ronda la partida pasa a 'final'.
export function siguienteTurno(g) {
  if (!hayTurno(g, 'resumen')) return false;
  if (g.turnoNum >= turnosTotales(g)) g.fase = 'final';
  else prepararTurno(g, g.turnoNum + 1);
  return true;
}

export function resumenTurno(g) {
  const t = g.turno;
  if (!t) return null;
  const cuenta = e => t.palabras.filter(p => p.estado === e).length;
  const suma = Math.max(0, t.palabras.reduce((s, p) => s + p.puntos, 0));
  return {
    turnoId: t.id, equipo: t.equipo, equipoNombre: g.equipos[t.equipo].nombre, actor: t.actor.nombre,
    aciertos: cuenta('acertada'), saltadas: cuenta('saltada'), perdidas: cuenta('perdida'),
    puntos: t.fase === 'resumen' ? t.puntos : suma, palabras: t.palabras.map(p => ({ ...p })),
  };
}

// Equipo con más puntos, o null si hay empate en el primer lugar.
export function ganador(g) {
  const max = Math.max(...g.equipos.map(e => e.puntos));
  const tops = g.equipos.filter(e => e.puntos === max);
  return tops.length === 1 ? tops[0] : null;
}

// Quién actúa ahora: {equipo (índice), equipoNombre, actor (nombre o null si el equipo no tiene integrantes)}.
export function quienActua(g) {
  const t = g.turno;
  return t ? { equipo: t.equipo, equipoNombre: g.equipos[t.equipo].nombre, actor: t.actor.nombre } : null;
}
export const jugadorDeTurno = quienActua;

// ---------------------------------------------------------------------------------------------
// Pasos y "qué sigue" (puros: los usan el anfitrión y la pantalla pública).
// `ui` / `extra` pueden traer `registro`, `fin` y `seg` (segundos de reloj a mostrar).
// ---------------------------------------------------------------------------------------------
export function pasoActual(g, ui = {}) {
  if (ui?.registro || g.fase === 'registro') return 'registro';
  if (ui?.fin || g.fase === 'final') return 'final';
  return g.turno?.fase === 'resumen' ? 'resumen' : 'turno';
}

const etiqueta = (actor, equipo) => (actor ? `${actor} (${equipo})` : equipo);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export function queSigue(g, extra = {}) {
  if (extra?.registro || g.fase === 'registro') return 'Registren a los integrantes de cada equipo y empiecen la partida';
  if (extra?.fin || g.fase === 'final') return 'La partida terminó: celebren al ganador';
  const t = g.turno;
  if (!t) return 'Empieza el primer turno';
  const q = etiqueta(t.actor.nombre, g.equipos[t.equipo].nombre);
  const seg = Number.isFinite(extra?.seg) ? extra.seg : null;
  if (t.fase === 'listo') return `Turno de ${q}: esperando que esté listo para empezar`;
  if (t.fase === 'actuando') {
    const ac = t.palabras.filter(p => p.estado === 'acertada').length;
    return `Turno de ${q}: le quedan ${Math.ceil(seg ?? t.restante)} s · ${plural(ac, 'acierto', 'aciertos')}`;
  }
  const r = resumenTurno(g);
  const cabeza = `${q} sumó ${plural(r.puntos, 'punto', 'puntos')}`;
  if (esUltimoTurno(g)) return `${cabeza}: la partida termina`;
  if (g.config.entreTurnos === 'manual') return `${cabeza}: pasa al siguiente turno`;
  return `${cabeza}: siguiente turno en ${seg ?? g.config.entreSeg} s`;
}
