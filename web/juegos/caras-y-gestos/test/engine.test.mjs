import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_MIEMBROS, MAX_NOMBRE, limpiarMiembros, ordenMiembros, agregarMiembro, quitarMiembro, ponerCapitan,
  nuevaPartida, iniciarPartida, empezarTurno, siguientePalabra, acertar, saltar, tiempoAgotado, cerrarTurno, siguienteTurno,
  resumenTurno, ganador, puntosPalabra, pasoActual, queSigue, jugadorDeTurno, quienActua, ponerRestante, esUltimoTurno, turnosTotales,
  MODALIDADES, abrirRebote, cierreAutomatico, limpiarModalidades,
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

// ---------------------------------------------------------------------------------------------
// E3: modo palabra, fin por puntos, rebote, modalidades
// ---------------------------------------------------------------------------------------------
test('E3 config por defecto: compatible con E2 (modo tiempo, fin por rondas, solo gestos, sin rebote)', () => {
  const c = nuevaPartida({ equipos: equipos() }).config;
  assert.deepEqual([c.modo, c.finPor, c.meta, c.rebote, c.reboteSeg, c.modalidades, c.modalidad], ['tiempo', 'rondas', 20, false, 10, ['gestos'], 'azar']);
});

test('E3 config: límites y valores inválidos (meta 5..200, reboteSeg 3..30, enumerados)', () => {
  const g = nuevaPartida({ equipos: equipos(), modo: 'rara', finPor: 'x', meta: 1, reboteSeg: 1, rebote: 1 }).config;
  assert.deepEqual([g.modo, g.finPor, g.meta, g.reboteSeg, g.rebote], ['tiempo', 'rondas', 5, 3, true]);
  const h = nuevaPartida({ equipos: equipos(), modo: 'palabra', finPor: 'puntos', meta: 9999, reboteSeg: 99 }).config;
  assert.deepEqual([h.modo, h.finPor, h.meta, h.reboteSeg], ['palabra', 'puntos', 200, 30]);
  assert.equal(nuevaPartida({ equipos: equipos(), meta: 'abc' }).config.meta, 20);
});

test('E3 modalidades: se filtran a las válidas sin repetidos; vacío = gestos; la fija debe estar habilitada', () => {
  assert.deepEqual(limpiarModalidades(['caras', 'xx', 'gestos', 'caras']), ['gestos', 'caras']);
  assert.deepEqual(limpiarModalidades([]), ['gestos']);
  assert.deepEqual(limpiarModalidades('sonidos'), ['gestos']);
  assert.deepEqual(Object.keys(MODALIDADES), ['gestos', 'sonidos', 'palabra', 'caras']);
  assert.ok(Object.values(MODALIDADES).every(m => m.nombre && m.regla));
  const c = nuevaPartida({ equipos: equipos(), modalidades: ['sonidos', 'caras'], modalidad: 'caras' }).config;
  assert.deepEqual([c.modalidades, c.modalidad], [['sonidos', 'caras'], 'caras']);
  assert.equal(nuevaPartida({ equipos: equipos(), modalidades: ['sonidos'], modalidad: 'caras' }).config.modalidad, 'azar');
});

test('E3 modalidad por turno: al azar entre las habilitadas (rnd inyectable) o fija', () => {
  const g = nuevaPartida({ equipos: equipos(), modalidades: ['gestos', 'sonidos', 'caras'], rondas: 3 });
  iniciarPartida(g, () => 0); assert.equal(g.turno.modalidad, 'gestos');
  turnoCon(g, 0); siguienteTurno(g, () => 0.5); assert.equal(g.turno.modalidad, 'sonidos');
  turnoCon(g, 0); siguienteTurno(g, () => 0.99); assert.equal(g.turno.modalidad, 'caras');
  const f = nuevaPartida({ equipos: equipos(), modalidades: ['gestos', 'palabra'], modalidad: 'palabra' });
  iniciarPartida(f, () => 0); assert.equal(f.turno.modalidad, 'palabra');
  const d = partida(); assert.equal(d.turno.modalidad, 'gestos');
});

test('E3 la palabra de un turno lleva su emoji (caras) y queda en la lista al resolverse', () => {
  const g = partida({ modalidades: ['caras'] });
  empezarTurno(g, { ...P('a'), emoji: '😮' });
  assert.equal(g.turno.actual.emoji, '😮');
  acertar(g, 'a', 3); assert.equal(g.turno.palabras[0].emoji, '😮');
});

test('E3 modo palabra: una sola palabra por turno; acertar o saltar la cierra', () => {
  const g = partida({ modo: 'palabra' });
  assert.equal(g.turno.modo, 'palabra');
  empezarTurno(g, P('a', 'media'));
  assert.equal(cierreAutomatico(g), false, 'con la palabra en juego aún no');
  assert.ok(acertar(g, 'a', 4));
  assert.equal(siguientePalabra(g, P('b')), false, 'no hay segunda palabra');
  assert.equal(cierreAutomatico(g), true);
  cerrarTurno(g);
  assert.equal(g.equipos[0].puntos, 3);   // 2 + bono
  siguienteTurno(g);
  empezarTurno(g, P('c')); assert.ok(saltar(g, 'c')); assert.equal(cierreAutomatico(g), true);
  cerrarTurno(g); assert.equal(g.equipos[1].puntos, 0);
});

test('E3 modo palabra: se acaba el tiempo = perdida y el turno cierra sin puntos', () => {
  const g = partida({ modo: 'palabra' });
  empezarTurno(g, P('a')); tiempoAgotado(g); cerrarTurno(g);
  assert.deepEqual(g.turno.palabras.map(p => p.estado), ['perdida']);
  assert.equal(g.equipos[0].puntos, 0);
  assert.equal(cierreAutomatico(partida()), false, 'modo tiempo no cierra solo');
});

test('E3 fin por puntos: se juega por rondas completas y termina al llegar a la meta con ganador único', () => {
  const g = partida({ finPor: 'puntos', meta: 5, rondas: 1 });
  assert.equal(esUltimoTurno(g), false);
  turnoCon(g, 5, 40);                      // Pumas 5, a media ronda: no termina
  assert.equal(esUltimoTurno(g), false);
  siguienteTurno(g); assert.equal(g.fase, 'turno'); assert.equal(g.turnoNum, 2);
  turnoCon(g, 1, 40);                      // Tigres 1: ronda completa, Pumas ≥ meta y único primero
  assert.equal(esUltimoTurno(g), true);
  siguienteTurno(g);
  assert.equal(g.fase, 'final'); assert.equal(ganador(g).nombre, 'Pumas'); assert.equal(g.desempate, false);
});

test('E3 fin por puntos: sin llegar a la meta sigue jugando rondas sin límite de rondas configuradas', () => {
  const g = partida({ finPor: 'puntos', meta: 5, rondas: 1 });
  for (let i = 0; i < 4; i++) { turnoCon(g, 1, 40); assert.equal(esUltimoTurno(g), false); siguienteTurno(g); assert.equal(g.fase, 'turno'); }
  assert.equal(g.ronda, 3);
});

test('E3 fin por puntos: empate en la meta = ronda de desempate de una palabra por equipo hasta desempatar', () => {
  const g = partida({ finPor: 'puntos', meta: 5, modo: 'tiempo' });
  turnoCon(g, 5, 40); siguienteTurno(g); turnoCon(g, 5, 40);      // 5 a 5 al cerrar la ronda
  assert.equal(esUltimoTurno(g), false, 'empatados: no termina');
  siguienteTurno(g);
  assert.equal(g.fase, 'turno'); assert.equal(g.desempate, true); assert.equal(g.turno.modo, 'palabra', 'el desempate es de una palabra');
  turnoCon(g, 1, 40); siguienteTurno(g);                      // Pumas 6
  assert.equal(g.turno.modo, 'palabra');
  turnoCon(g, 1, 40);                                         // Tigres 6: otra vez empatados
  assert.equal(esUltimoTurno(g), false); siguienteTurno(g);
  assert.equal(g.fase, 'turno'); assert.equal(g.desempate, true);
  turnoCon(g, 1, 40); siguienteTurno(g);                      // Pumas 7
  turnoCon(g, 0, 40);                                         // Tigres se queda en 6
  assert.equal(esUltimoTurno(g), true); siguienteTurno(g);
  assert.equal(g.fase, 'final'); assert.equal(ganador(g).nombre, 'Pumas');
});

test('E3 fin por puntos tiene tope de rondas (nadie anota nunca) y termina empatado', () => {
  const g = partida({ finPor: 'puntos', meta: 5 });
  let n = 0;
  while (g.fase === 'turno' && n++ < 500) { turnoCon(g, 0); siguienteTurno(g); }
  assert.equal(g.fase, 'final'); assert.equal(ganador(g), null); assert.ok(g.ronda <= 31);
});

test('E3 fin por rondas con empate sigue dando empate (compatibilidad E2)', () => {
  const g = partida({ rondas: 1 });
  turnoCon(g, 1, 40); siguienteTurno(g); turnoCon(g, 1, 40); siguienteTurno(g);
  assert.equal(g.fase, 'final'); assert.equal(ganador(g), null);
});

test('E3 rebote: solo si está activo, hay palabra en juego y el turno está actuando', () => {
  const sin = partida(); empezarTurno(sin, P('a'));
  assert.equal(abrirRebote(sin), false);
  const g = partida({ rebote: true, reboteSeg: 8 });
  assert.equal(abrirRebote(g), false, 'turno aún en listo');
  empezarTurno(g, P('a', 'dificil'));
  assert.ok(abrirRebote(g, 5000));
  assert.deepEqual([g.turno.fase, g.turno.restante, g.turno.rebote.equipo, g.turno.rebote.seg, g.turno.actual.id, g.turno.actual.desde], ['rebote', 8, 1, 8, 'a', 5000]);
  assert.equal(abrirRebote(g), false, 'ya está en rebote');
  assert.equal(siguientePalabra(g, P('z')), false);
  const entre = partida({ rebote: true }); empezarTurno(entre, P('a')); acertar(entre, 'a', 3);
  assert.equal(abrirRebote(entre), false, 'sin palabra en curso no hay qué robar');
});

test('E3 rebote: robar vale la mitad (redondeo arriba), sin bono, y los puntos son del otro equipo', () => {
  const casos = [['facil', 1], ['media', 1], ['dificil', 2]];
  for (const [dif, esperado] of casos) {
    const g = partida({ rebote: true });
    empezarTurno(g, P('a', dif)); abrirRebote(g);
    assert.ok(acertar(g, 'a', 0.5));               // muy rápido: sin bono en el rebote
    assert.equal(g.turno.palabras[0].estado, 'robada');
    assert.equal(g.turno.palabras[0].puntos, esperado);
    assert.equal(cierreAutomatico(g), true);
    cerrarTurno(g);
    assert.equal(g.equipos[0].puntos, 0); assert.equal(g.equipos[1].puntos, esperado);
    const r = resumenTurno(g);
    assert.deepEqual([r.puntos, r.robadas, r.robo, r.roboEquipo], [0, 1, esperado, 1]);
  }
});

test('E3 rebote: resolución idempotente (actor o anfitrión, el primero cuenta) y tiempo agotado = perdida', () => {
  const g = partida({ rebote: true });
  empezarTurno(g, P('a', 'media')); abrirRebote(g);
  assert.ok(acertar(g, 'a', 2)); assert.equal(acertar(g, 'a', 2), false); assert.equal(saltar(g, 'a'), false);
  cerrarTurno(g); assert.equal(g.equipos[1].puntos, 1); assert.equal(g.turno.palabras.length, 1);
  siguienteTurno(g);
  empezarTurno(g, P('b')); abrirRebote(g);
  assert.ok(tiempoAgotado(g)); assert.equal(g.turno.palabras[0].estado, 'perdida'); assert.equal(tiempoAgotado(g), false);
  cerrarTurno(g); assert.equal(g.equipos[0].puntos, 0);
  siguienteTurno(g);
  empezarTurno(g, P('c')); abrirRebote(g); assert.ok(saltar(g, 'c')); assert.equal(g.turno.palabras[0].estado, 'saltada');
});

test('E3 rebote: el reloj de rebote se acota a reboteSeg y el equipo del turno conserva sus puntos', () => {
  const g = partida({ rebote: true, reboteSeg: 12 });
  empezarTurno(g, P('a')); acertar(g, 'a', 40); siguientePalabra(g, P('b')); abrirRebote(g);
  ponerRestante(g, 99); assert.equal(g.turno.restante, 12);
  ponerRestante(g, 4); assert.equal(g.turno.restante, 4);
  acertar(g, 'b', 1); cerrarTurno(g);
  assert.deepEqual([g.equipos[0].puntos, g.equipos[1].puntos], [1, 1]);
});

test('E3 rebote en modo palabra y su "qué sigue"', () => {
  const g = partida({ modo: 'palabra', rebote: true });
  empezarTurno(g, P('a')); assert.match(queSigue(g), /Turno de Beto \(Pumas\): le quedan 60 s$/);
  abrirRebote(g); ponerRestante(g, 7);
  assert.match(queSigue(g), /Rebote: Tigres puede robar la palabra · le quedan 7 s/);
  assert.equal(pasoActual(g), 'turno');
});

test('E3 queSigue: partida por puntos y desempate', () => {
  const g = partida({ finPor: 'puntos', meta: 5 });
  turnoCon(g, 5, 40); siguienteTurno(g); turnoCon(g, 5, 40);
  assert.match(queSigue(g), /siguiente turno en 5 s/);
  siguienteTurno(g); assert.match(queSigue(g), /desempate/i);
});

test('E3 modo tiempo y fin por rondas siguen igual: turnosTotales y esUltimoTurno', () => {
  const g = partida({ rondas: 2 });
  assert.equal(turnosTotales(g), 4);
  assert.equal(turnosTotales(partida({ finPor: 'puntos' })), null);
});
