// Reglas de una partida. Sin DOM: todo lo que cambia pasa por estas funciones.

export const MAX_STRIKES = 3;
export const COLORES = ['#e63946', '#2a9d8f', '#f4a261', '#8d6bd1'];

export function nuevaPartida({ familias, mult = 1, multFinal = 1, maxStrikes = MAX_STRIKES, robo = true, rondas = 0, objetivo = 0 }) {
  return {
    familias: familias.map((f, i) => ({ nombre: f.nombre ?? f, color: f.color ?? COLORES[i % COLORES.length], puntos: 0 })),
    mult, multBase: mult, multFinal, maxStrikes, robo, rondasMax: rondas, objetivo,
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
  return g;
}

export function revelar(g, i) {
  if (g.cerrada || g.reveladas[i]) return false;
  g.reveladas[i] = true;
  g.banco += g.pregunta.respuestas[i].puntos;
  return true;
}

export function strike(g) {
  if (g.cerrada || g.strikes >= g.maxStrikes) return false;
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
