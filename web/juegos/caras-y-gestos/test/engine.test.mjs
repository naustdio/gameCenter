import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_MIEMBROS, MAX_NOMBRE, limpiarMiembros, ordenMiembros, agregarMiembro, quitarMiembro, ponerCapitan,
  nuevaPartida, iniciarPartida, empezarTurno, siguientePalabra, acertar, saltar, tiempoAgotado, cerrarTurno, siguienteTurno,
  resumenTurno, ganador, puntosPalabra, pasoActual, queSigue, jugadorDeTurno, quienActua, ponerRestante, esUltimoTurno,
} from '../js/engine.js';

const P = (id, dificultad = 'facil') => ({ id, texto: 'palabra-' + id, dificultad, categoria: 'x' });
const equipos = () => [
  { nombre: 'Pumas', miembros: [{ nombre: 'Ana' }, { nombre: 'Beto' }, { nombre: 'Caro' }], capitan: 1 },
  { nombre: 'Tigres', miembros: [{ nombre: 'Dani' }, { nombre: 'Eva' }] },
];
const partida = (cfg = {}) => iniciarPartida(nuevaPartida({ equipos: equipos(), ...cfg }));
// Juega un turno completo: acierta `n` palabras fáciles rápido y cierra.
function turnoCon(g, n, seg = 30) {
  empezarTurno(g, P('w' + g.turnoNum + '-0'));
  for (let i = 0; i < n; i++) { acertar(g, g.turno.actual.id, seg); siguientePalabra(g, P(`w${g.turnoNum}-${i + 1}`)); }
  tiempoAgotado(g); cerrarTurno(g);
}

test('roster: límites, capitán primero y quitar/poner capitán', () => {
  const f = { miembros: [], capitan: 0 };
  for (let i = 0; i < MAX_MIEMBROS + 3; i++) agregarMiembro(f, 'J' + i);
  assert.equal(f.miembros.length, MAX_MIEMBROS);
  assert.equal(agregarMiembro(f, 'extra'), false);
  const g = { miembros: [{ nombre: 'a' }, { nombre: 'b' }, { nombre: 'c' }], capitan: 2 };
  assert.deepEqual(ordenMiembros(g).map(m => m.nombre), ['c', 'a', 'b']);
  assert.ok(ponerCapitan(g, 1)); assert.equal(ordenMiembros(g)[0].nombre, 'b');
  assert.ok(quitarMiembro(g, 1)); assert.equal(g.capitan, 0);
  assert.equal(quitarMiembro(g, 9), false);
  assert.equal(limpiarMiembros(['x'.repeat(50)])[0].nombre.length, MAX_NOMBRE);
  assert.deepEqual(limpiarMiembros(['  ', null, { nombre: ' Ok ' }]), [{ nombre: 'Ok' }]);
});

test('nuevaPartida: valores por defecto y límites (segundos 5..180, rondas 1..10, bonoSeg 0..60)', () => {
  const g = nuevaPartida({ equipos: equipos() });
  assert.equal(g.fase, 'registro');
  assert.deepEqual([g.config.segundos, g.config.rondas, g.config.bonoSeg, g.config.penalizaSalto, g.config.entreTurnos, g.config.entreSeg, g.config.modoGuiado], [60, 3, 10, false, 'auto', 5, true]);
  const c = nuevaPartida({ equipos: equipos(), segundos: 1, rondas: 99, bonoSeg: -4 }).config;
  assert.deepEqual([c.segundos, c.rondas, c.bonoSeg], [5, 10, 0]);
  const d = nuevaPartida({ equipos: equipos(), segundos: 999, rondas: 0, bonoSeg: 500, entreTurnos: 'x' }).config;
  assert.deepEqual([d.segundos, d.rondas, d.bonoSeg, d.entreTurnos], [180, 1, 60, 'auto']);
  assert.equal(nuevaPartida({ equipos: ['A', 'B'] }).equipos[1].nombre, 'B');
  assert.equal(nuevaPartida({ equipos: equipos() }).equipos[0].puntos, 0);
});

test('turnos alternan equipos 0,1,0,1 y la ronda sube cada dos turnos', () => {
  const g = partida({ rondas: 2 });
  const vistos = [];
  while (g.fase === 'turno') { vistos.push([g.ronda, g.turno.equipo]); turnoCon(g, 0); siguienteTurno(g); }
  assert.deepEqual(vistos, [[1, 0], [1, 1], [2, 0], [2, 1]]);
  assert.equal(g.fase, 'final');
});

test('el actor de cada equipo rota por ordenMiembros (capitán primero) y da la vuelta entre rondas', () => {
  const g = partida({ rondas: 4 });
  const actores = [[], []];
  while (g.fase === 'turno') { actores[g.turno.equipo].push(g.turno.actor.nombre); turnoCon(g, 0); siguienteTurno(g); }
  assert.deepEqual(actores[0], ['Beto', 'Ana', 'Caro', 'Beto']);
  assert.deepEqual(actores[1], ['Dani', 'Eva', 'Dani', 'Eva']);
});

test('sin integrantes: actor null y se juega a nivel de equipo', () => {
  const g = iniciarPartida(nuevaPartida({ equipos: [{ nombre: 'A' }, { nombre: 'B' }], rondas: 1 }));
  assert.equal(g.turno.actor.nombre, null);
  assert.deepEqual(quienActua(g), { equipo: 0, equipoNombre: 'A', actor: null });
  assert.match(queSigue(g), /Turno de A/);
  empezarTurno(g, P('a')); assert.ok(acertar(g, 'a', 5)); tiempoAgotado(g); cerrarTurno(g);
  assert.equal(g.equipos[0].puntos, 2);
});

test('jugadorDeTurno / quienActua devuelven {equipo, equipoNombre, actor}', () => {
  const g = partida();
  assert.deepEqual(jugadorDeTurno(g), { equipo: 0, equipoNombre: 'Pumas', actor: 'Beto' });
  assert.deepEqual(quienActua(g), jugadorDeTurno(g));
  assert.equal(quienActua(nuevaPartida({ equipos: equipos() })), null);
});

test('puntosPalabra: 1/2/3 por dificultad y bono si seg <= bonoSeg (límite incluido)', () => {
  const c = { bonoSeg: 10 };
  assert.equal(puntosPalabra('facil', 30, c), 1);
  assert.equal(puntosPalabra('media', 30, c), 2);
  assert.equal(puntosPalabra('dificil', 30, c), 3);
  assert.equal(puntosPalabra('facil', 10, c), 2, 'seg == bonoSeg lleva bono');
  assert.equal(puntosPalabra('facil', 10.01, c), 1);
  assert.equal(puntosPalabra('dificil', 0, c), 4);
  assert.equal(puntosPalabra('media', 1, { bonoSeg: 0 }), 2, 'bonoSeg 0 = sin bono');
  assert.equal(puntosPalabra('rara', 99, c), 1);
});

test('acertar suma por dificultad y bono; el equipo recibe los puntos solo al cerrar el turno', () => {
  const g = partida();
  empezarTurno(g, P('a', 'dificil'));
  assert.ok(acertar(g, 'a', 8));                 // 3 + bono
  siguientePalabra(g, P('b', 'media'));
  assert.ok(acertar(g, 'b', 25));                // 2
  assert.equal(g.equipos[0].puntos, 0);
  tiempoAgotado(g); cerrarTurno(g);
  assert.equal(g.equipos[0].puntos, 6);
  assert.deepEqual(g.turno.palabras.map(p => [p.estado, p.puntos, p.bono]), [['acertada', 4, 1], ['acertada', 2, 0]]);
});

test('juicio idempotente: segundo acertar sobre el mismo id y ids viejos devuelven false', () => {
  const g = partida();
  empezarTurno(g, P('a'));
  assert.equal(acertar(g, 'a', 20), true);
  assert.equal(acertar(g, 'a', 20), false);
  assert.equal(saltar(g, 'a'), false);
  siguientePalabra(g, P('b'));
  assert.equal(acertar(g, 'a', 20), false, 'id viejo');
  assert.equal(saltar(g, 'zzz'), false);
  assert.equal(g.turno.palabras.length, 1);
  assert.equal(saltar(g, 'b'), true);
  assert.equal(acertar(g, 'b', 5), false, 'ya saltada');
});

test('saltar: 0 puntos por defecto, resta 1 con penalizaSalto y el turno nunca baja de 0', () => {
  let g = partida();
  empezarTurno(g, P('a')); saltar(g, 'a'); siguientePalabra(g, P('b')); acertar(g, 'b', 30);
  tiempoAgotado(g); cerrarTurno(g);
  assert.equal(g.equipos[0].puntos, 1);
  g = partida({ penalizaSalto: true });
  empezarTurno(g, P('a')); saltar(g, 'a'); siguientePalabra(g, P('b')); acertar(g, 'b', 30); siguientePalabra(g, P('c')); saltar(g, 'c');
  assert.deepEqual(g.turno.palabras.map(p => p.puntos), [-1, 1, -1]);
  tiempoAgotado(g); cerrarTurno(g);
  assert.equal(g.equipos[0].puntos, 0, 'mínimo 0 por turno');
  g = partida({ penalizaSalto: true });
  empezarTurno(g, P('a')); saltar(g, 'a'); siguientePalabra(g, P('b')); saltar(g, 'b');
  cerrarTurno(g);
  assert.equal(g.equipos[0].puntos, 0);
  assert.equal(resumenTurno(g).puntos, 0);
});

test('tiempoAgotado marca la palabra en curso como perdida (0 puntos) y no se repite', () => {
  const g = partida();
  empezarTurno(g, P('a'));
  assert.ok(tiempoAgotado(g));
  assert.deepEqual(g.turno.palabras.map(p => [p.id, p.estado, p.puntos]), [['a', 'perdida', 0]]);
  assert.equal(g.turno.actual, null); assert.equal(g.turno.restante, 0);
  assert.equal(tiempoAgotado(g), false);
  assert.equal(acertar(g, 'a', 1), false);
  assert.equal(siguientePalabra(g, P('b')), false, 'con el reloj en 0 ya no entran palabras');
});

test('fases del turno: listo -> actuando -> resumen y guardas de orden', () => {
  const g = partida();
  assert.equal(g.turno.fase, 'listo'); assert.equal(acertar(g, 'a', 1), false);
  assert.equal(siguienteTurno(g), false, 'no se avanza sin cerrar');
  assert.ok(empezarTurno(g, P('a'))); assert.equal(g.turno.fase, 'actuando'); assert.equal(g.turno.restante, 60);
  assert.equal(empezarTurno(g, P('x')), false);
  assert.ok(cerrarTurno(g)); assert.equal(g.turno.fase, 'resumen'); assert.equal(g.turno.palabras[0].estado, 'perdida');
  assert.equal(cerrarTurno(g), false, 'cerrar dos veces no suma dos veces');
  assert.equal(g.turno.actual, null);
});

test('ponerRestante acota el reloj', () => {
  const g = partida(); empezarTurno(g, P('a'));
  ponerRestante(g, 42); assert.equal(g.turno.restante, 42);
  ponerRestante(g, -3); assert.equal(g.turno.restante, 0);
  ponerRestante(g, 9999); assert.equal(g.turno.restante, 60);
});

test('fin de la última ronda -> final; empate -> ganador null; gana el de más puntos', () => {
  const g = partida({ rondas: 1 });
  turnoCon(g, 2, 40); assert.ok(!esUltimoTurno(g)); siguienteTurno(g);
  assert.ok(esUltimoTurno(g));
  turnoCon(g, 2, 40);
  assert.equal(g.fase, 'turno'); siguienteTurno(g);
  assert.equal(g.fase, 'final'); assert.equal(ganador(g), null);
  assert.equal(siguienteTurno(g), false);
  g.equipos[1].puntos += 1; assert.equal(ganador(g).nombre, 'Tigres');
});

test('resumenTurno cuenta aciertos, saltadas y perdidas', () => {
  const g = partida();
  empezarTurno(g, P('a')); acertar(g, 'a', 5); siguientePalabra(g, P('b')); saltar(g, 'b'); siguientePalabra(g, P('c'));
  tiempoAgotado(g); cerrarTurno(g);
  const r = resumenTurno(g);
  assert.deepEqual([r.equipo, r.equipoNombre, r.actor, r.aciertos, r.saltadas, r.perdidas, r.puntos], [0, 'Pumas', 'Beto', 1, 1, 1, 2]);
  assert.equal(r.palabras.length, 3);
  assert.equal(resumenTurno(nuevaPartida({ equipos: equipos() })), null);
});

test('pasoActual y queSigue', () => {
  const g = nuevaPartida({ equipos: equipos(), rondas: 1 });
  assert.equal(pasoActual(g), 'registro'); assert.match(queSigue(g), /Registren/);
  iniciarPartida(g);
  assert.equal(pasoActual(g), 'turno'); assert.match(queSigue(g), /Turno de Beto \(Pumas\)/);
  assert.equal(pasoActual(g, { registro: true }), 'registro');
  empezarTurno(g, P('a')); acertar(g, 'a', 3); siguientePalabra(g, P('b')); acertar(g, 'b', 3); siguientePalabra(g, P('c')); acertar(g, 'c', 3);
  ponerRestante(g, 42);
  assert.equal(queSigue(g), 'Turno de Beto (Pumas): le quedan 42 s · 3 aciertos');
  assert.equal(queSigue(g, { seg: 7 }), 'Turno de Beto (Pumas): le quedan 7 s · 3 aciertos');
  tiempoAgotado(g); cerrarTurno(g);
  assert.equal(pasoActual(g), 'resumen'); assert.match(queSigue(g), /Pumas.*siguiente turno en 5 s/);
  assert.match(queSigue(g, { seg: 2 }), /en 2 s/);
  g.config.entreTurnos = 'manual'; assert.match(queSigue(g), /pasa al siguiente turno/);
  siguienteTurno(g); turnoCon(g, 0);
  assert.match(queSigue(g), /la partida termina/);
  siguienteTurno(g);
  assert.equal(pasoActual(g), 'final'); assert.match(queSigue(g), /terminó/);
  assert.equal(pasoActual(g, { fin: true }), 'final');
});
