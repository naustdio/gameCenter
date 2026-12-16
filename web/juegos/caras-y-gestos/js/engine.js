// Reglas de una partida de Caras y Gestos. Sin DOM: todo lo que cambia pasa por estas funciones.
// Un turno = un actor de un equipo ve palabras en su celular y su equipo adivina hasta que se acaba el tiempo.

export const COLORES = ['#e63946', '#2a9d8f', '#f4a261', '#8d6bd1'];
export const MAX_MIEMBROS = 12, MAX_NOMBRE = 24, MAX_EQUIPO = 20;
export const NIVELES = ['facil', 'media', 'dificil'];
const BASE = { facil: 1, media: 2, dificil: 3 };
export const TOPE_RONDAS = 30;      // fin por puntos: si nadie llega a la meta, la partida termina tras tantas rondas

// Modalidades: cómo actúa quien tiene la palabra. 'caras' usa palabras de tipo `cara` (con emoji); las demás, de tipo `general`.
export const MODALIDADES = {
  gestos: { nombre: 'Gestos y cara', icono: 'hand-waving', regla: 'Solo gestos y cara: no hables ni escribas. Tu equipo adivina.', tipo: 'general' },
  sonidos: { nombre: 'Solo sonidos', icono: 'speaker-high', regla: 'Solo sonidos: haz ruidos, pero no digas palabras ni uses gestos.', tipo: 'general' },
  palabra: { nombre: 'Una palabra', icono: 'chat-circle-text', regla: 'Puedes decir UNA sola palabra como pista (nunca la palabra misma).', tipo: 'general' },
  caras: { nombre: 'Caras y emojis', icono: 'smiley', regla: 'Imita con tu cara esta expresión. No hables.', tipo: 'cara' },
};
export const tipoDeModalidad = m => MODALIDADES[m]?.tipo ?? 'general';
// Lista de modalidades habilitadas: solo las válidas, sin repetidos y en el orden de MODALIDADES; vacía = solo gestos.
export function limpiarModalidades(lista) {
  const l = Array.isArray(lista) ? Object.keys(MODALIDADES).filter(m => lista.includes(m)) : [];
  return l.length ? l : ['gestos'];
}
// 'azar' o una modalidad habilitada.
export const limpiarModalidad = (m, habilitadas) => (habilitadas.includes(m) ? m : 'azar');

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
export function nuevaPartida({ equipos = [], segundos = 60, rondas = 3, bonoSeg = 10, penalizaSalto = false, entreTurnos = 'auto', entreSeg = 5, modoGuiado = true,
  modo = 'tiempo', finPor = 'rondas', meta = 20, rebote = false, reboteSeg = 10, modalidades = ['gestos'], modalidad = 'azar' } = {}) {
  const lista = (Array.isArray(equipos) && equipos.length ? equipos : ['Equipo 1', 'Equipo 2']).slice(0, 4);
  while (lista.length < 2) lista.push(`Equipo ${lista.length + 1}`);
  const eqs = lista.map((e, i) => {
    const o = typeof e === 'string' ? { nombre: e } : (e ?? {});
    const miembros = limpiarMiembros(o.miembros);
    return { nombre: String(o.nombre || `Equipo ${i + 1}`).trim().slice(0, MAX_EQUIPO) || `Equipo ${i + 1}`, color: o.color || COLORES[i % COLORES.length], puntos: 0, miembros, capitan: limpiarCapitan(o.capitan, miembros.length) };
  });
  const habilitadas = limpiarModalidades(modalidades);
  return {
    fase: 'registro', ronda: 1, turnoNum: 0, turno: null, rotacion: eqs.map(() => 0), equipos: eqs, desempate: false,
    config: {
      segundos: num(segundos, 5, 180, 60), rondas: num(rondas, 1, 10, 3), bonoSeg: num(bonoSeg, 0, 60, 10), penalizaSalto: !!penalizaSalto,
      entreTurnos: entreTurnos === 'manual' ? 'manual' : 'auto', entreSeg: num(entreSeg, 0, 30, 5), modoGuiado: modoGuiado !== false,
      modo: modo === 'palabra' ? 'palabra' : 'tiempo', finPor: finPor === 'puntos' ? 'puntos' : 'rondas', meta: num(meta, 5, 200, 20),
      rebote: !!rebote, reboteSeg: num(reboteSeg, 3, 30, 10), modalidades: habilitadas, modalidad: limpiarModalidad(modalidad, habilitadas),
    },
  };
}

// Fin por rondas: total fijo. Fin por puntos: no se sabe de antemano (null).
export const turnosTotales = g => (g.config.finPor === 'puntos' ? null : g.config.rondas * g.equipos.length);

// ¿Qué pasa al cerrar el turno actual? 'final' | 'seguir'. Por puntos solo se decide al terminar una ronda completa (todos jugaron lo mismo);
// con la meta alcanzada y un único líder gana; si empatan arriba, las rondas siguientes son de desempate (una palabra por equipo).
function despuesDelTurno(g) {
  const n = g.equipos.length;
  if (g.config.finPor !== 'puntos') return g.turnoNum >= g.config.rondas * n ? 'final' : 'seguir';
  if (g.turnoNum % n) return 'seguir';
  const max = Math.max(...g.equipos.map(e => e.puntos));
  if (max >= g.config.meta && g.equipos.filter(e => e.puntos === max).length === 1) return 'final';
  return g.ronda >= TOPE_RONDAS ? 'final' : 'seguir';
}
export const esUltimoTurno = g => g.fase === 'turno' && (g.config.finPor === 'puntos' ? g.turno?.fase === 'resumen' && despuesDelTurno(g) === 'final' : g.turnoNum >= turnosTotales(g));

// Prepara el turno `n`: equipo alterno y actor que avanza por `ordenMiembros` (da la vuelta).
function prepararTurno(g, n, rnd = Math.random) {
  const equipo = (n - 1) % g.equipos.length;
  const orden = ordenMiembros(g.equipos[equipo]);
  const k = g.rotacion[equipo]++;
  const m = orden.length ? orden[k % orden.length] : null;
  g.turnoNum = n;
  g.ronda = Math.floor((n - 1) / g.equipos.length) + 1;
  const { modalidades, modalidad } = g.config;
  g.turno = {
    id: `t${n}`, equipo, actor: { pos: m ? k % orden.length : 0, indice: m ? m.indice : null, nombre: m ? m.nombre : null },
    modo: g.desempate ? 'palabra' : g.config.modo,        // el desempate siempre es de una palabra
    modalidad: modalidad !== 'azar' ? modalidad : modalidades[Math.min(Math.floor(rnd() * modalidades.length), modalidades.length - 1)],
    fase: 'listo', palabras: [], actual: null, restante: g.config.segundos, puntos: 0, rebote: null,
  };
}

// Pasa del registro al primer turno (en fase 'listo').
export function iniciarPartida(g, rnd = Math.random) {
  if (g.fase !== 'registro') return g;
  g.fase = 'turno';
  prepararTurno(g, 1, rnd);
  return g;
}

const hayTurno = (g, fase) => g.fase === 'turno' && g.turno?.fase === fase;
const nuevaActual = (p, g, ahora) => ({
  id: String(p.id ?? `p${g.turno.palabras.length + 1}`), texto: String(p.texto ?? ''), dificultad: p.dificultad ?? 'facil', categoria: p.categoria ?? '', emoji: p.emoji ?? null,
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
  if (!hayTurno(g, 'actuando') || g.turno.actual || !palabra || g.turno.restante <= 0 || g.turno.modo === 'palabra') return false;
  g.turno.actual = nuevaActual(palabra, g, ahora);
  return true;
}

// Bono de rapidez: se acertó a los `bonoSeg` segundos o antes de aparecer (bonoSeg 0 = sin bono).
export const hayBono = (seg, config) => (config?.bonoSeg ?? 0) > 0 && Number.isFinite(seg) && seg <= config.bonoSeg;
export function puntosPalabra(dificultad, seg, config) {
  const base = BASE[dificultad] ?? (Number.isFinite(Number(dificultad)) ? Math.min(Math.max(Math.round(Number(dificultad)), 1), 3) : 1);
  return base + (hayBono(seg, config) ? 1 : 0);
}

// Hay palabra que juzgar mientras el turno actúa o está en rebote.
const enJuego = g => g.fase === 'turno' && (g.turno?.fase === 'actuando' || g.turno?.fase === 'rebote');
// Cierra la palabra en juego con un estado. Idempotente: solo actúa si `palabraId` es la palabra actual.
function juzgar(g, palabraId, estado, puntos, bono) {
  const a = g.turno?.actual;
  if (!enJuego(g) || !a || a.id !== String(palabraId)) return false;
  g.turno.palabras.push({ id: a.id, texto: a.texto, dificultad: a.dificultad, categoria: a.categoria, emoji: a.emoji ?? null, estado, puntos, bono });
  g.turno.actual = null;
  return true;
}
// En el rebote el otro equipo roba la palabra: vale la mitad (redondeo arriba) y sin bono; los puntos son suyos.
export function acertar(g, palabraId, seg) {
  const a = g.turno?.actual;
  if (!a || a.id !== String(palabraId)) return false;
  if (g.turno.fase === 'rebote') return juzgar(g, palabraId, 'robada', Math.ceil(puntosPalabra(a.dificultad, Infinity, g.config) / 2), 0);
  return juzgar(g, palabraId, 'acertada', puntosPalabra(a.dificultad, seg, g.config), hayBono(seg, g.config) ? 1 : 0);
}

// Al agotarse el tiempo con una palabra en curso, el otro equipo tiene `reboteSeg` para robarla (si el rebote está activo).
export function abrirRebote(g, ahora = Date.now()) {
  const t = g.turno;
  if (!g.config.rebote || !hayTurno(g, 'actuando') || !t.actual || g.equipos.length < 2) return false;
  t.fase = 'rebote';
  t.rebote = { equipo: (t.equipo + 1) % g.equipos.length, seg: g.config.reboteSeg };
  t.restante = g.config.reboteSeg;
  t.actual.desde = ahora; t.actual.restanteAlAparecer = g.config.reboteSeg;
  return true;
}
// Tras juzgar: en modo palabra o en rebote ya no hay más palabras y el turno se cierra solo.
export const cierreAutomatico = g => !!g.turno && !g.turno.actual && g.turno.palabras.length > 0 && (g.turno.modo === 'palabra' || g.turno.rebote !== null) && (g.turno.fase === 'actuando' || g.turno.fase === 'rebote');
export function saltar(g, palabraId) { return juzgar(g, palabraId, 'saltada', g.config.penalizaSalto ? -1 : 0, 0); }

// Se acabó el reloj: la palabra en curso queda perdida (0 puntos). Devuelve false si ya no había nada que cerrar.
export function tiempoAgotado(g) {
  if (!enJuego(g)) return false;
  const a = g.turno.actual;
  if (!a && g.turno.restante <= 0) return false;
  if (a) juzgar(g, a.id, 'perdida', 0, 0);
  g.turno.restante = 0;
  return true;
}

export function ponerRestante(g, seg) {
  if (!g.turno) return false;
  const n = Number(seg);
  if (Number.isFinite(n)) g.turno.restante = Math.min(Math.max(n, 0), g.turno.fase === 'rebote' ? g.config.reboteSeg : g.config.segundos);
  return true;
}

// Suma los puntos del turno al equipo (nunca menos de 0 por turno) y pasa al resumen.
export function cerrarTurno(g) {
  if (g.fase !== 'turno' || !g.turno || g.turno.fase === 'resumen') return false;
  if (g.turno.actual) juzgar(g, g.turno.actual.id, 'perdida', 0, 0);
  g.turno.restante = 0;
  const propios = g.turno.palabras.filter(p => p.estado !== 'robada'), robo = g.turno.palabras.filter(p => p.estado === 'robada').reduce((s, p) => s + p.puntos, 0);
  const total = Math.max(0, propios.reduce((s, p) => s + p.puntos, 0));
  g.turno.puntos = total;
  g.equipos[g.turno.equipo].puntos += total;
  if (robo) g.equipos[g.turno.rebote.equipo].puntos += robo;       // lo robado en el rebote es del otro equipo
  g.turno.fase = 'resumen';
  return true;
}

// Avanza al siguiente equipo/actor; al terminar la partida (ver despuesDelTurno) pasa a 'final'.
export function siguienteTurno(g, rnd = Math.random) {
  if (!hayTurno(g, 'resumen')) return false;
  if (despuesDelTurno(g) === 'final') g.fase = 'final';
  else {
    if (g.config.finPor === 'puntos' && g.turnoNum % g.equipos.length === 0 && Math.max(...g.equipos.map(e => e.puntos)) >= g.config.meta) g.desempate = true;
    prepararTurno(g, g.turnoNum + 1, rnd);
  }
  return true;
}

export function resumenTurno(g) {
  const t = g.turno;
  if (!t) return null;
  const cuenta = e => t.palabras.filter(p => p.estado === e).length;
  const suma = Math.max(0, t.palabras.filter(p => p.estado !== 'robada').reduce((s, p) => s + p.puntos, 0));
  const robo = t.palabras.filter(p => p.estado === 'robada').reduce((s, p) => s + p.puntos, 0), re = t.rebote?.equipo ?? null;
  return {
    turnoId: t.id, equipo: t.equipo, equipoNombre: g.equipos[t.equipo].nombre, actor: t.actor.nombre,
    aciertos: cuenta('acertada'), saltadas: cuenta('saltada'), perdidas: cuenta('perdida'), robadas: cuenta('robada'),
    puntos: t.fase === 'resumen' ? t.puntos : suma, robo, roboEquipo: robo ? re : null, roboEquipoNombre: robo && re !== null ? g.equipos[re].nombre : null,
    palabras: t.palabras.map(p => ({ ...p })),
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
  const desempate = g.desempate ? 'Desempate: ' : '';
  if (t.fase === 'listo') return `${desempate}Turno de ${q}: esperando que esté listo para empezar`;
  if (t.fase === 'rebote') return `Rebote: ${g.equipos[t.rebote.equipo].nombre} puede robar la palabra · le quedan ${Math.ceil(seg ?? t.restante)} s`;
  if (t.fase === 'actuando') {
    const ac = t.palabras.filter(p => p.estado === 'acertada').length, quedan = `le quedan ${Math.ceil(seg ?? t.restante)} s`;
    return `${desempate}Turno de ${q}: ${t.modo === 'palabra' ? quedan : `${quedan} · ${plural(ac, 'acierto', 'aciertos')}`}`;
  }
  const r = resumenTurno(g);
  const cabeza = `${q} sumó ${plural(r.puntos, 'punto', 'puntos')}${r.robo ? ` y ${r.roboEquipoNombre} robó ${plural(r.robo, 'punto', 'puntos')}` : ''}`;
  if (esUltimoTurno(g)) return `${cabeza}: la partida termina`;
  if (g.config.entreTurnos === 'manual') return `${cabeza}: pasa al siguiente turno`;
  return `${cabeza}: siguiente turno en ${seg ?? g.config.entreSeg} s`;
}
