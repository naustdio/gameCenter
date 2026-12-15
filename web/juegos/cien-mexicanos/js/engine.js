// Reglas de una partida. Sin DOM: todo lo que cambia pasa por estas funciones.

export const MAX_STRIKES = 3;
export const COLORES = ['#e63946', '#2a9d8f', '#f4a261', '#8d6bd1'];

export function nuevaPartida({ familias, mult = 1, multFinal = 1, maxStrikes = MAX_STRIKES, robo = true, rondas = 0, objetivo = 0, cara = 'no' }) {
  return {
    familias: familias.map((f, i) => ({ nombre: f.nombre ?? f, color: f.color ?? COLORES[i % COLORES.length], puntos: 0 })),
    mult, multBase: mult, multFinal, maxStrikes, robo, rondasMax: rondas, objetivo, caraModo: cara, cara: null, final: null,
    ronda: 0, pregunta: null, reveladas: [], banco: 0, strikes: 0, cerrada: true, enRobo: false, turno: 0,
  };
}

export function iniciarRonda(g, pregunta) {
  g.ronda++;
  g.pregunta = pregunta;
  g.reveladas = pregunta.respuestas.map(() => false);
  g.banco = 0;
  g.strikes = 0;
  g.cerrada = false;
  g.enRobo = false;
  g.mult = g.rondasMax && g.ronda === g.rondasMax && g.multFinal > 1 ? g.multFinal : g.multBase;
  g.cara = null;
  const quiereCara = g.caraModo === 'cada' || (g.caraModo === 'primera' && g.ronda === 1);
  if (quiereCara && g.familias.length === 2) iniciarCara(g);   // el cara a cara es entre dos jugadores
  return g;
}

export function revelar(g, i) {
  if (g.cerrada || g.reveladas[i]) return false;
  g.reveladas[i] = true;
  g.banco += g.pregunta.respuestas[i].puntos;
  return true;
}

export function strike(g) {
  if (g.cerrada || g.cara || g.strikes >= g.maxStrikes) return false;
  g.strikes++;
  if (g.robo && g.strikes >= g.maxStrikes) g.enRobo = true;
  return true;
}

export function setMultiplicador(g, mult) { g.mult = mult; }
export function setTurno(g, i) { if (i >= 0 && i < g.familias.length) g.turno = i; }

// Entrega el banco de la ronda (con multiplicador) a una familia y cierra la ronda.
export function asignar(g, indiceFamilia) {
  if (g.cerrada) return 0;
  const ganado = g.banco * g.mult;
  g.familias[indiceFamilia].puntos += ganado;
  g.cerrada = true;
  g.enRobo = false;
  g.banco = 0;
  return ganado;
}

// Robo guiado: `ladron` = índice del equipo que roba, o null si no robó (el banco va al equipo en turno).
export function resolverRobo(g, ladron) {
  if (g.cerrada || !g.enRobo) return 0;
  return asignar(g, ladron ?? g.turno);
}

export function revelarTodas(g) { g.reveladas = g.reveladas.map(() => true); }

export function objetivoAlcanzado(g) { return g.objetivo > 0 && g.familias.some(f => f.puntos >= g.objetivo); }
export function ultimaRonda(g) { return g.rondasMax > 0 && g.ronda >= g.rondasMax; }

// Familia con más puntos, o null si hay empate en el primer lugar.
export function ganador(g) {
  const max = Math.max(...g.familias.map(f => f.puntos));
  const tops = g.familias.filter(f => f.puntos === max);
  return tops.length === 1 ? tops[0] : null;
}

// ---------------------------------------------------------------------------------------------
// Cara a cara (2 familias). Un jugador de cada familia zumba; el primero responde; si da la
// respuesta #1 gana el control al instante, si no responde el otro. Gana la respuesta más popular
// (menor índice) y esa familia decide jugar o pasar. Fases: abierto → responde1 → (responde2) →
// decide → (se cierra) · o nulo si nadie acierta.
// ---------------------------------------------------------------------------------------------
export const otroEquipo = e => 1 - e;

export function iniciarCara(g) {
  g.cara = { fase: 'abierto', buzz: null, intentos: [], ganador: null };
  return g;
}

// Solo el primero en llegar cuenta; después los zumbidos se ignoran.
export function zumbar(g, equipo) {
  const c = g.cara;
  if (!c || c.fase !== 'abierto' || (equipo !== 0 && equipo !== 1)) return false;
  c.buzz = equipo; c.fase = 'responde1';
  return true;
}

// `indice` = posición en el tablero de la respuesta dicha (0 = la más popular); null = "no está en el tablero".
// Una respuesta ya revelada o inexistente cuenta como "no está".
export function responderCara(g, indice) {
  const c = g.cara;
  if (!c || (c.fase !== 'responde1' && c.fase !== 'responde2')) return false;
  const equipo = c.fase === 'responde1' ? c.buzz : otroEquipo(c.buzz);
  const valido = Number.isInteger(indice) && indice >= 0 && indice < g.pregunta.respuestas.length;
  const rango = valido && revelar(g, indice) ? indice : null;
  c.intentos.push({ equipo, rango });
  if (c.fase === 'responde1') {
    if (rango === 0) { c.ganador = equipo; c.fase = 'decide'; } else c.fase = 'responde2';
    return true;
  }
  const aciertos = c.intentos.filter(i => i.rango !== null);
  if (!aciertos.length) { c.fase = 'nulo'; return true; }
  c.ganador = aciertos.reduce((mejor, i) => (i.rango < mejor.rango ? i : mejor)).equipo;
  c.fase = 'decide';
  return true;
}

// El ganador decide: jugar (él juega la ronda) o pasar (juega el otro). Cierra el cara a cara.
export function decidirCara(g, jugar) {
  const c = g.cara;
  if (!c || c.fase !== 'decide') return false;
  g.turno = jugar ? c.ganador : otroEquipo(c.ganador);
  g.cara = null;
  return true;
}

// Vuelve a abrir los zumbadores (lo ya revelado se conserva en el banco).
export function repetirCara(g) {
  if (!g.cara || g.cara.fase === 'decide') return false;
  iniciarCara(g);
  return true;
}

// Sin cara a cara: el anfitrión elige el turno a mano, como antes.
export function saltarCara(g) { if (!g.cara) return false; g.cara = null; return true; }

// ---------------------------------------------------------------------------------------------
// Ronda final (dinero rápido). La familia ganadora manda 2 jugadores a las mismas preguntas:
// el jugador 1 con `segJ1` segundos, el jugador 2 con `segJ2` y sin poder repetir las respuestas del 1.
// Fases: listo → j1 → entre → j2 → cierre → resultado. El anfitrión captura cada respuesta tocándola.
// ---------------------------------------------------------------------------------------------
export function iniciarFinal(g, preguntas, { familia = 0, segJ1 = 20, segJ2 = 25, meta = 200, premio = '' } = {}) {
  g.final = {
    fase: 'listo', familia, preguntas, segJ1, segJ2, meta, premio,
    jugador: 0, idx: 0,
    resp: [preguntas.map(() => null), preguntas.map(() => null)],     // por jugador y pregunta: { indice, texto, puntos }
  };
  return g;
}

export function empezarTurnoFinal(g) {
  const f = g.final;
  if (!f || (f.fase !== 'listo' && f.fase !== 'entre')) return false;
  f.jugador = f.fase === 'listo' ? 0 : 1;
  f.idx = 0;
  f.fase = f.jugador === 0 ? 'j1' : 'j2';
  return true;
}

const turnoActivo = f => f && (f.fase === 'j1' || f.fase === 'j2');
function cerrarTurno(f) { f.fase = f.jugador === 0 ? 'entre' : 'cierre'; }

// `indice` = posición de la respuesta tocada en la pregunta actual; null = "no sabe"/pasar (0 puntos).
// Devuelve 'ok' (pasa a la siguiente), 'fin' (era la última: termina el turno), 'repetida' (el jugador 2
// repitió una respuesta del 1: no cuenta y debe dar otra) o false (acción no válida).
export function responderFinal(g, indice) {
  const f = g.final;
  if (!turnoActivo(f)) return false;
  const q = f.preguntas[f.idx];
  let r = { indice: null, texto: '—', puntos: 0 };
  if (indice !== null) {
    if (!Number.isInteger(indice) || indice < 0 || indice >= q.respuestas.length) return false;
    if (f.jugador === 1 && f.resp[0][f.idx]?.indice === indice) return 'repetida';
    r = { indice, texto: q.respuestas[indice].texto, puntos: q.respuestas[indice].puntos };
  }
  f.resp[f.jugador][f.idx] = r;
  f.idx++;
  if (f.idx >= f.preguntas.length) { cerrarTurno(f); return 'fin'; }
  return 'ok';
}

// Se acabó el tiempo: lo que falte cuenta 0.
export function terminarTurnoFinal(g) {
  const f = g.final;
  if (!turnoActivo(f)) return false;
  for (let i = f.idx; i < f.preguntas.length; i++) f.resp[f.jugador][i] ??= { indice: null, texto: '—', puntos: 0 };
  cerrarTurno(f);
  return true;
}

export function revelarFinal(g) {
  const f = g.final;
  if (!f || f.fase !== 'cierre') return false;
  f.fase = 'resultado';
  return true;
}

export function totalesFinal(f) {
  const suma = fila => fila.reduce((a, r) => a + (r?.puntos ?? 0), 0);
  const t = [suma(f.resp[0]), suma(f.resp[1])];
  return { jugador: t, total: t[0] + t[1], gano: t[0] + t[1] >= f.meta };
}

export function saltarFinal(g) { if (!g.final) return false; g.final = null; return true; }
