// Reglas de una partida. Sin DOM: todo lo que cambia pasa por estas funciones.

export const MAX_STRIKES = 3;
export const COLORES = ['#e63946', '#2a9d8f', '#f4a261', '#8d6bd1'];
export const MAX_MIEMBROS = 12, MAX_NOMBRE = 24;

// ---------------------------------------------------------------------------------------------
// Integrantes de una familia: `miembros: [{nombre}]` y `capitan` (índice en `miembros`, por defecto 0).
// Sin integrantes todo funciona a nivel de familia, como antes.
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
export function ordenMiembros(f) {
  const lista = (f?.miembros ?? []).map((m, indice) => ({ nombre: m.nombre, indice }));
  const cap = limpiarCapitan(f?.capitan, lista.length);
  return lista.length ? [lista[cap], ...lista.filter(m => m.indice !== cap)] : [];
}

export function agregarMiembro(f, nombre) {
  const n = limpiarNombre(nombre);
  f.miembros ??= [];
  if (!n || f.miembros.length >= MAX_MIEMBROS) return false;
  f.miembros.push({ nombre: n });
  f.capitan = limpiarCapitan(f.capitan, f.miembros.length);
  return true;
}
// Quitar al capitán deja de capitán al primero de la lista; quitar a otro conserva al mismo capitán.
export function quitarMiembro(f, i) {
  if (!Number.isInteger(i) || !f.miembros || i < 0 || i >= f.miembros.length) return false;
  const cap = limpiarCapitan(f.capitan, f.miembros.length);
  f.miembros.splice(i, 1);
  f.capitan = i === cap ? 0 : i < cap ? cap - 1 : cap;
  return true;
}
export function ponerCapitan(f, i) {
  if (!Number.isInteger(i) || !f.miembros || i < 0 || i >= f.miembros.length) return false;
  f.capitan = i;
  return true;
}

export function nuevaPartida({ familias, mult = 1, multFinal = 1, maxStrikes = MAX_STRIKES, robo = true, rondas = 0, objetivo = 0, cara = 'no', caraNulo = 'siguiente' }) {
  return {
    familias: familias.map((f, i) => {
      const miembros = limpiarMiembros(f.miembros);
      return { nombre: f.nombre ?? f, color: f.color ?? COLORES[i % COLORES.length], puntos: 0, miembros, capitan: limpiarCapitan(f.capitan, miembros.length) };
    }),
    mult, multBase: mult, multFinal, maxStrikes, robo, rondasMax: rondas, objetivo, caraModo: cara, caraNulo, cara: null, final: null,
    ronda: 0, pregunta: null, reveladas: [], banco: 0, strikes: 0, cerrada: true, enRobo: false, turno: 0,
    turnoJ: null, roboJ: null, ultimoJ: familias.map(() => null), cierre: null,   // juego guiado (E3), ver más abajo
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
  g.turnoJ = { equipo: g.turno, pos: 0 }; g.roboJ = null; g.cierre = null;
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
export function setTurno(g, i) { if (i >= 0 && i < g.familias.length) { g.turno = i; g.turnoJ = { equipo: i, pos: 0 }; } }

// Entrega el banco de la ronda (con multiplicador) a una familia y cierra la ronda.
export function asignar(g, indiceFamilia) {
  if (g.cerrada) return 0;
  const ganado = g.banco * g.mult;
  g.familias[indiceFamilia].puntos += ganado;
  g.cierre = { equipo: indiceFamilia, puntos: ganado, banco: g.banco, mult: g.mult, motivo: 'manual', ladron: null };   // lo lee resumenRonda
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
// decide → (se cierra) · o nulo si nadie acierta · o agotado (ya pasaron todos los integrantes).
// Con integrantes, `par` = [i0, i1] es la posición en `ordenMiembros` de quien está en el podio por
// familia (empieza en [0,0] = los capitanes) y `vistos` cuántos pares ya pasaron.
// ---------------------------------------------------------------------------------------------
export const otroEquipo = e => 1 - e;

function abrirCara(g, par = [0, 0], vistos = 0) {
  g.cara = { fase: 'abierto', buzz: null, intentos: [], ganador: null, par, vistos, agotado: false };
  return g;
}
export function iniciarCara(g) { return abrirCara(g); }

// Tamaño de la lista de turnos de cada familia (sin integrantes cuenta como 1: la familia misma).
const tamanos = g => g.familias.slice(0, 2).map(f => Math.max(1, f.miembros?.length ?? 0));
const hayMiembros = g => g.familias.slice(0, 2).some(f => f.miembros?.length);

// Par que sigue tras un nulo, o null si ya pasaron todos (la lista más larga se recorrió completa; la corta da la vuelta).
function parSiguiente(g) {
  const c = g.cara, t = tamanos(g), vistos = (c.vistos ?? 0) + 1;
  return vistos >= Math.max(...t) ? null : { par: [vistos % t[0], vistos % t[1]], vistos };
}

// Quién da la respuesta ahora (null si nadie está respondiendo). `jugador` es null si la familia no tiene integrantes.
export function quienResponde(g) {
  const c = g.cara;
  if (!c || (c.fase !== 'responde1' && c.fase !== 'responde2')) return null;
  const equipo = c.fase === 'responde1' ? c.buzz : otroEquipo(c.buzz), f = g.familias[equipo];
  const posicion = c.par?.[equipo] ?? 0;
  return { equipo, familia: f.nombre, jugador: ordenMiembros(f)[posicion]?.nombre ?? null, posicion };
}

// Los dos que están en el podio: [{equipo, familia, jugador}] (jugador null si no hay integrantes).
export function parActual(g) {
  if (!g.cara) return null;
  return [0, 1].map(equipo => ({ equipo, familia: g.familias[equipo].nombre, jugador: ordenMiembros(g.familias[equipo])[g.cara.par?.[equipo] ?? 0]?.nombre ?? null }));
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

// Se acabó el reloj de quien respondía: cuenta como "no está".
export function tiempoAgotadoCara(g) { return responderCara(g, null); }

// El ganador decide: jugar (él juega la ronda) o pasar (juega el otro). Cierra el cara a cara.
export function decidirCara(g, jugar) {
  const c = g.cara;
  if (!c || c.fase !== 'decide') return false;
  g.turno = jugar ? c.ganador : otroEquipo(c.ganador);
  // Empieza a responder quien estuvo en el podio por la familia que juega (sin integrantes, la familia misma).
  g.turnoJ = { equipo: g.turno, pos: g.familias[g.turno].miembros?.length ? (c.par?.[g.turno] ?? 0) : 0 };
  g.roboJ = null;
  g.cara = null;
  return true;
}

// Vuelve a abrir los zumbadores con los mismos jugadores (lo ya revelado se conserva en el banco).
export function repetirCara(g) {
  if (!g.cara || g.cara.fase === 'decide' || g.cara.fase === 'agotado') return false;
  abrirCara(g, [...g.cara.par], g.cara.vistos);
  return true;
}

// Tras un nulo con integrantes pasan los siguientes de cada familia con la misma pregunta.
// Devuelve false si no aplica; si ya pasaron todos la fase queda en `agotado` y devuelve false también.
export function siguientePar(g) {
  const c = g.cara;
  if (!c || c.fase !== 'nulo' || !hayMiembros(g)) return false;
  const sig = parSiguiente(g);
  if (!sig) { c.fase = 'agotado'; c.agotado = true; return false; }
  abrirCara(g, sig.par, sig.vistos);
  return true;
}

// Aplica la regla `caraNulo` tras un nulo: 'siguiente' | 'agotado' | 'repetir', o false si no hay nulo.
export function resolverNulo(g) {
  if (g.cara?.fase !== 'nulo') return false;
  if ((g.caraNulo ?? 'siguiente') === 'siguiente' && hayMiembros(g)) return siguientePar(g) ? 'siguiente' : 'agotado';
  repetirCara(g);
  return 'repetir';
}

// Agotado: el anfitrión reinicia el cara a cara desde los capitanes (el banco se conserva)…
export function reiniciarCara(g) {
  if (!g.cara || (g.cara.fase !== 'agotado' && g.cara.fase !== 'nulo')) return false;
  abrirCara(g);
  return true;
}
// …o da el control a una familia sin más cara a cara.
export function darControlCara(g, equipo) {
  if (g.cara?.fase !== 'agotado' || (equipo !== 0 && equipo !== 1)) return false;
  g.turno = equipo;
  g.turnoJ = { equipo, pos: 0 };
  g.roboJ = null;
  g.cara = null;
  return true;
}

// Sin cara a cara: el anfitrión elige el turno a mano, como antes.
export function saltarCara(g) { if (!g.cara) return false; g.cara = null; return true; }

// ---------------------------------------------------------------------------------------------
// Juego guiado (E3): turnos por integrante, strikes automáticos, robo y cierre de ronda.
// El turno de quien responde vive en `g.turnoJ = {equipo, pos}` (pos = posición en `ordenMiembros`) y el
// del que roba en `g.roboJ = {equipo, pos}` (`g.robo` ya es la regla "hay robo" y no se toca). `g.ultimoJ[e]`
// recuerda el último integrante de cada familia que tuvo turno, para elegir al siguiente que roba.
// Sin integrantes todo pasa a nivel familia (jugador null, pos 0). Nada de esto se ejecuta solo: el
// anfitrión (o su reloj) llama a `acertar` / `fallar` / `tiempoAgotado`; `strike` y `asignar` siguen igual.
// ---------------------------------------------------------------------------------------------
const tam = (g, e) => Math.max(1, g.familias[e]?.miembros?.length ?? 0);
const rival = (g, e) => (e + 1) % g.familias.length;
const hayRonda = g => !!g.pregunta && !g.cerrada && !g.cara;
const persona = (g, equipo, pos) => {
  const f = g.familias[equipo], p = pos % tam(g, equipo);
  return { equipo, familia: f.nombre, jugador: ordenMiembros(f)[p]?.nombre ?? null, posicion: p };
};
const turnoNormal = g => (g.turnoJ?.equipo === g.turno ? g.turnoJ : { equipo: g.turno, pos: 0 });
const marcarUltimo = (g, equipo, pos) => { g.ultimoJ ??= []; g.ultimoJ[equipo] = pos % tam(g, equipo); };
// Quién roba: la otra familia, su capitán la primera vez y luego el siguiente de su orden.
const propuestaRobo = g => {
  const equipo = rival(g, g.turno), ult = g.ultimoJ?.[equipo];
  return { equipo, pos: ult == null ? 0 : (ult + 1) % tam(g, equipo) };
};

// Quién responde ahora: {equipo, familia, jugador|null, posicion, robo}, o null si no hay ronda en juego.
export function jugadorActual(g) {
  if (!hayRonda(g)) return null;
  if (g.enRobo) { const r = g.roboJ ?? propuestaRobo(g); return { ...persona(g, r.equipo, r.pos), robo: true }; }
  const t = turnoNormal(g);
  return { ...persona(g, t.equipo, t.pos), robo: false };
}
// Quien responde después (null en el robo, o si la familia no tiene más de un integrante).
export function jugadorSiguiente(g) {
  if (!hayRonda(g) || g.enRobo || tam(g, g.turno) < 2) return null;
  const t = turnoNormal(g);
  return persona(g, t.equipo, t.pos + 1);
}
// Pasa el turno al siguiente integrante de la familia que juega (da la vuelta). En el robo solo juega uno.
export function avanzarJugador(g) {
  if (!hayRonda(g) || g.enRobo) return false;
  const t = turnoNormal(g);
  marcarUltimo(g, t.equipo, t.pos);
  g.turnoJ = { equipo: t.equipo, pos: (t.pos + 1) % tam(g, t.equipo) };
  return true;
}

function abrirRobo(g) {
  const t = turnoNormal(g);
  marcarUltimo(g, t.equipo, t.pos);
  g.roboJ = propuestaRobo(g);
  return g.roboJ;
}
// Cierra el banco a favor de `equipo` y anota por qué (lo lee resumenRonda). Devuelve {equipo, puntos}.
function cerrarCon(g, equipo, motivo, ladron = null) {
  const puntos = asignar(g, equipo);
  Object.assign(g.cierre, { motivo, ladron });
  return { equipo, puntos };
}
function cerrarRobo(g, acierto) {
  const r = g.roboJ ?? abrirRobo(g);
  marcarUltimo(g, r.equipo, r.pos);
  return acierto ? cerrarCon(g, r.equipo, 'robo', r.equipo) : cerrarCon(g, g.turno, 'robo-fallido', r.equipo);
}

// Cierre automático si ya no queda nada por jugar: tablero completo, o tercer strike sin robo.
// Devuelve {equipo, puntos} (el banco ya se asignó) o null. El robo se resuelve en acertar/fallar.
export function cerrarRondaAuto(g) {
  if (!hayRonda(g) || g.enRobo) return null;
  if (g.reveladas.every(Boolean)) return cerrarCon(g, g.turno, 'completa');
  if (!g.robo && g.strikes >= g.maxStrikes) return cerrarCon(g, g.turno, 'strikes');
  return null;
}

// El anfitrión toca una respuesta del tablero. Devuelve false si no vale; si no, {cierre} (null si la ronda sigue).
// En el robo, acertar = el que roba se lleva el banco. Si no, suma al banco y pasa el siguiente integrante.
export function acertar(g, i) {
  if (!hayRonda(g) || !Number.isInteger(i) || i < 0 || i >= g.reveladas.length || !revelar(g, i)) return false;
  if (g.enRobo) return { cierre: cerrarRobo(g, true) };
  const cierre = cerrarRondaAuto(g);
  if (!cierre) avanzarJugador(g);
  return { cierre };
}

// Fallo de quien responde (✗ o tiempo): {strike, robo, cierre}. `cuentaStrike` solo importa con el tiempo agotado.
function fallo(g, cuentaStrike) {
  if (!hayRonda(g)) return false;
  if (g.enRobo) return { strike: false, robo: false, cierre: cerrarRobo(g, false) };   // falla el que roba: el banco no se mueve
  if (g.strikes >= g.maxStrikes) return { strike: false, robo: false, cierre: cerrarRondaAuto(g) };
  if (!cuentaStrike) { avanzarJugador(g); return { strike: false, robo: false, cierre: null }; }
  strike(g);
  if (g.enRobo) { abrirRobo(g); return { strike: true, robo: true, cierre: null }; }
  const cierre = cerrarRondaAuto(g);
  if (!cierre) avanzarJugador(g);
  return { strike: true, robo: false, cierre };
}
export const fallar = g => fallo(g, true);
// Se acabó el reloj del turno: strike solo si `cuentaStrike` (config `tiempoCuentaStrike`); si no, solo pasa al siguiente.
export const tiempoAgotado = (g, cuentaStrike = true) => fallo(g, !!cuentaStrike);

// Datos del cartel de fin de ronda, o null si la ronda sigue abierta. `texto` es la frase corta; `detalle` el porqué.
export function resumenRonda(g) {
  const c = g.cerrada && g.cierre;
  if (!c) return null;
  const f = g.familias[c.equipo], orig = g.familias[g.turno]?.nombre, otra = g.familias[c.ladron]?.nombre ?? '';
  const detalle = {
    completa: 'Se descubrió todo el tablero',
    strikes: `${orig} llegó a ${g.maxStrikes} strikes`,
    robo: `¡Robo exitoso de ${otra}!`,
    'robo-fallido': `${otra} no logró robar: el banco se queda con ${orig}`,
  }[c.motivo] ?? '';
  return {
    equipo: c.equipo, familia: f.nombre, color: f.color, puntos: c.puntos, banco: c.banco, mult: c.mult, motivo: c.motivo,
    texto: `${f.nombre} suman ${c.puntos} ${c.puntos === 1 ? 'punto' : 'puntos'}`, detalle,
    marcador: g.familias.map(x => ({ nombre: x.nombre, color: x.color, puntos: x.puntos })),
  };
}

// ---------------------------------------------------------------------------------------------
// Ronda final (dinero rápido). La familia ganadora manda 2 jugadores a las mismas preguntas:
// el jugador 1 con `segJ1` segundos, el jugador 2 con `segJ2` y sin poder repetir las respuestas del 1.
// Fases: listo → j1 → entre → j2 → cierre → resultado. El anfitrión captura cada respuesta tocándola.
// ---------------------------------------------------------------------------------------------
// Jugadores de la ronda final: por defecto los dos primeros del orden de la familia (capitán primero); null = sin nombre.
const jugadoresPorDefecto = fam => { const o = ordenMiembros(fam); return [o[0]?.nombre ?? null, o[1]?.nombre ?? null]; };
export const nombreJugadorFinal = (f, p) => f?.jugadores?.[p] || `jugador ${p + 1}`;

export function iniciarFinal(g, preguntas, { familia = 0, segJ1 = 20, segJ2 = 25, meta = 200, premio = '' } = {}) {
  g.final = {
    fase: 'listo', familia, preguntas, segJ1, segJ2, meta, premio,
    jugador: 0, idx: 0, jugadores: jugadoresPorDefecto(g.familias[familia]),
    resp: [preguntas.map(() => null), preguntas.map(() => null)],     // por jugador y pregunta: { indice, texto, puntos }
    pasadas: [preguntas.map(() => false), preguntas.map(() => false)], // por jugador: preguntas que pasó para volver después
  };
  return g;
}

// Solo en la pantalla "listo": cambiar la familia reinicia a sus dos primeros integrantes.
export function elegirFamiliaFinal(g, i) {
  const f = g.final;
  if (!f || f.fase !== 'listo' || !Number.isInteger(i) || i < 0 || i >= g.familias.length) return false;
  f.familia = i; f.jugadores = jugadoresPorDefecto(g.familias[i]);
  return true;
}

// `pos` = [a, b]: posiciones en el orden de integrantes (capitán primero); dos distintas y existentes.
export function elegirJugadoresFinal(g, pos) {
  const f = g.final;
  if (!f || f.fase !== 'listo' || !Array.isArray(pos) || pos.length !== 2) return false;
  const orden = ordenMiembros(g.familias[f.familia]);
  const [a, b] = pos;
  if (![a, b].every(n => Number.isInteger(n) && n >= 0 && n < orden.length) || a === b) return false;
  f.jugadores = [orden[a].nombre, orden[b].nombre];
  return true;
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

// Siguiente pregunta sin respuesta después de la actual; tras la última se regresa a la primera pendiente (-1 si ya no hay).
function siguienteSinResponder(f) {
  const n = f.preguntas.length, fila = f.resp[f.jugador];
  for (let k = 1; k <= n; k++) { const i = (f.idx + k) % n; if (!fila[i]) return i; }
  return -1;
}
function avanzar(f) {
  const i = siguienteSinResponder(f);
  if (i < 0) { cerrarTurno(f); return 'fin'; }
  f.idx = i;
  return 'ok';
}

// `indice` = posición de la respuesta tocada en la pregunta actual; null = "no sabe" (0 puntos, definitivo).
// Devuelve 'ok' (pasa a la siguiente sin responder o vuelve a una pasada), 'fin' (ya no queda ninguna: termina el turno),
// 'repetida' (el jugador 2 repitió una respuesta del 1: no cuenta y debe dar otra) o false (acción no válida).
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
  f.pasadas[f.jugador][f.idx] = false;
  return avanzar(f);
}

// "Pasar (volver después)": la pregunta queda pendiente y se sigue con la siguiente sin responder; sin otra a la que ir no hace nada.
export function pasarFinal(g) {
  const f = g.final;
  if (!turnoActivo(f)) return false;
  const i = siguienteSinResponder(f);
  if (i < 0 || i === f.idx) return false;
  f.pasadas[f.jugador][f.idx] = true;
  f.idx = i;
  return 'ok';
}

// Preguntas pasadas del jugador en turno que siguen sin respuesta.
export const pendientesFinal = f => (turnoActivo(f) ? f.preguntas.map((_, i) => i).filter(i => f.pasadas[f.jugador][i] && !f.resp[f.jugador][i]) : []);

// Se acabó el tiempo: lo que falte (incluidas las pasadas) cuenta 0.
export function terminarTurnoFinal(g) {
  const f = g.final;
  if (!turnoActivo(f)) return false;
  for (let i = 0; i < f.preguntas.length; i++) { f.resp[f.jugador][i] ??= { indice: null, texto: '—', puntos: 0 }; f.pasadas[f.jugador][i] = false; }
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

// ---------------------------------------------------------------------------------------------
// Pasos de la partida y texto de "qué sigue" (puros: los usan el anfitrión y la pantalla pública).
// `ui` / `extra` pueden traer `registro` (se está en la pantalla de registro) y `fin` (la partida terminó).
// ---------------------------------------------------------------------------------------------
export function pasoActual(g, ui = {}) {
  if (ui?.registro) return 'registro';
  if (g.final) return 'ronda-final';
  if (ui?.fin) return 'final';
  if (g.cara) return 'cara';
  if (!g.pregunta) return 'juego';
  if (g.enRobo && !g.cerrada) return 'robo';
  return g.cerrada ? 'cierre' : 'juego';
}

const etiqueta = (jugador, familia) => (jugador ? `${jugador} (${familia})` : familia);

// `pasoActual` más lo que necesita la pantalla del juego guiado: quién responde, quién sigue, segundos y resumen.
export function pasoDetalle(g, ui = {}) {
  const paso = pasoActual(g, ui);
  return {
    paso, jugador: jugadorActual(g), siguiente: jugadorSiguiente(g),
    seg: Number.isFinite(ui?.seg) ? ui.seg : null, resumen: paso === 'cierre' ? resumenRonda(g) : null,
  };
}

export function queSigue(g, extra = {}) {
  const reloj = Number.isFinite(extra?.seg) ? `: le quedan ${extra.seg} s` : '';
  if (extra?.registro) return 'Registren a los integrantes de cada familia y empiecen la partida';
  const f = g.final;
  if (f) {
    const nombres = f.jugadores ?? f.nombres;     // el público recibe `nombres` en su instantánea
    const quien = nombres?.[f.jugador] || `jugador ${f.jugador + 1}`;
    const sujeto = p => nombres?.[p] || `el jugador ${p + 1}`, prepara = p => (nombres?.[p] ? `a ${nombres[p]}` : `al jugador ${p + 1}`);
    return {
      listo: `Ronda final: prepara ${prepara(0)}`, j1: `Responde ${sujeto(0)}${reloj}`, entre: `Prepara ${prepara(1)}`,
      j2: `Responde ${sujeto(1)}${reloj}`, cierre: 'Revela el resultado de la ronda final', resultado: 'Ronda final terminada',
    }[f.fase] ?? `Ronda final: ${quien}`;
  }
  if (extra?.fin) return 'La partida terminó: celebren al ganador';
  const c = g.cara;
  if (c) {
    const [a, b] = parActual(g);
    const r = quienResponde(g);
    switch (c.fase) {
      case 'abierto': return hayMiembros(g) ? `Esperando zumbido: ${etiqueta(a.jugador, a.familia)} contra ${etiqueta(b.jugador, b.familia)}` : 'Esperando zumbido';
      case 'responde1': case 'responde2': return `Responde ${etiqueta(r.jugador, r.familia)}${reloj}`;
      case 'decide': return `${g.familias[c.ganador].nombre} ganó el control: ¿jugar o pasar?`;
      case 'nulo': {
        if ((g.caraNulo ?? 'siguiente') !== 'siguiente' || !hayMiembros(g)) return 'Nadie acertó: se vuelven a abrir los zumbadores';
        const sig = parSiguiente(g);
        if (!sig) return 'Nadie acertó y ya pasaron todos: elige quién juega o reinicia el cara a cara';
        const orden = g.familias.slice(0, 2).map((fam, e) => etiqueta(ordenMiembros(fam)[sig.par[e]]?.nombre ?? null, fam.nombre));
        return `Nadie acertó: pasan ${orden[0]} y ${orden[1]} con la misma pregunta`;
      }
      case 'agotado': return 'Cara a cara agotado, ya pasaron todos: da el control a una familia o reinicia';
    }
  }
  if (!g.pregunta) return 'Empieza la primera ronda';
  if (extra?.guiado) {
    const j = jugadorActual(g), sig = jugadorSiguiente(g), r = resumenRonda(g);
    if (j?.robo) return `Robo: ${etiqueta(j.jugador, j.familia)} puede robar el banco${reloj}`;
    if (j) return `Turno de ${etiqueta(j.jugador, j.familia)}${reloj}${sig ? `; sigue ${sig.jugador}` : ''}`;
    if (r) {
      if (extra.ultima) return `${r.texto}: la partida termina`;
      if (extra.entreRondas === 'manual') return `${r.texto}: pasa a la siguiente ronda`;
      return `${r.texto}: siguiente ronda${Number.isFinite(extra.seg) ? ` en ${extra.seg} s` : ' en unos segundos'}`;
    }
  }
  if (g.enRobo && !g.cerrada) return 'Hay robo: otra familia puede robar el banco';
  if (g.cerrada) return 'Ronda cerrada: pasa a la siguiente ronda';
  return `Revela las respuestas; juega ${g.familias[g.turno]?.nombre ?? ''}`.trim();
}
