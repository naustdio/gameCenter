import assert from 'node:assert/strict';
import test from 'node:test';
import { nuevaPartida, iniciarPartida, empezarTurno, siguientePalabra, acertar, saltar, tiempoAgotado, cerrarTurno, siguienteTurno, ponerRestante } from '../js/engine.js';
import { instantaneaPublica, mensajesPrivados, validarJuicio, validarListo } from '../js/canal.js';

const P = (id, texto, dificultad = 'media') => ({ id, texto, dificultad, categoria: 'animales' });
const nueva = () => iniciarPartida(nuevaPartida({
  equipos: [{ nombre: 'Pumas', miembros: [{ nombre: 'Ana' }, { nombre: 'Beto' }] }, { nombre: 'Tigres' }], rondas: 1,
}));

test('la instantánea pública NUNCA contiene el texto de la palabra en juego', () => {
  const g = nueva();
  empezarTurno(g, P('a', 'Hipopótamo-secreto'));
  const sinHacer = JSON.stringify(instantaneaPublica(g, { sala: 'ABC' }));
  assert.ok(!sinHacer.includes('Hipopótamo-secreto'), 'palabra actual filtrada');
  assert.ok(!sinHacer.includes('"actual"'));
  acertar(g, 'a', 20); siguientePalabra(g, P('b', 'Camaleón-secreto'));
  const s = JSON.stringify(instantaneaPublica(g, {}));
  assert.ok(s.includes('Hipopótamo-secreto'), 'las ya acertadas sí salen');
  assert.ok(!s.includes('Camaleón-secreto'), 'la nueva en juego no');
  assert.equal(instantaneaPublica(g, {}).g.turno.hayPalabra, true);
});

test('saltadas y perdidas se muestran con texto; la palabra en juego sigue oculta hasta resolverse', () => {
  const g = nueva();
  empezarTurno(g, P('a', 'Uno-x')); saltar(g, 'a'); siguientePalabra(g, P('b', 'Dos-x')); acertar(g, 'b', 5); siguientePalabra(g, P('c', 'Tres-x'));
  assert.ok(!JSON.stringify(instantaneaPublica(g, {})).includes('Tres-x'));
  tiempoAgotado(g);
  const t = instantaneaPublica(g, {}).g.turno;
  assert.deepEqual(t.palabras.map(p => [p.texto, p.estado]), [['Uno-x', 'saltada'], ['Dos-x', 'acertada'], ['Tres-x', 'perdida']]);
  assert.equal(t.hayPalabra, false);
});

test('expone equipos con miembros y capitán, sin jugadorId, y el resumen del turno', () => {
  const g = nueva();
  g.equipos[0].miembros[0].jugadorId = 'secreto-123';   // si el anfitrión lo pegara por error, no debe salir
  const s = instantaneaPublica(g, { x: 1 });
  assert.ok(!JSON.stringify(s).includes('secreto-123'));
  assert.ok(!JSON.stringify(s).includes('jugadorId'));
  assert.deepEqual(s.g.equipos[0], { nombre: 'Pumas', color: g.equipos[0].color, puntos: 0, miembros: [{ nombre: 'Ana' }, { nombre: 'Beto' }], capitan: 0 });
  assert.deepEqual([s.g.fase, s.g.ronda, s.g.rondasMax, s.g.turnoNum, s.g.turnosTotal], ['turno', 1, 1, 1, 2]);
  assert.deepEqual(s.ui, { x: 1 });
  assert.deepEqual([s.g.turno.equipo, s.g.turno.equipoNombre, s.g.turno.actor, s.g.turno.fase, s.g.turno.segundos, s.g.turno.restante], [0, 'Pumas', 'Ana', 'listo', 60, 60]);
  empezarTurno(g, P('a', 'x1')); acertar(g, 'a', 5); ponerRestante(g, 33);
  const t = instantaneaPublica(g, {}).g.turno;
  assert.deepEqual([t.aciertos, t.saltadas, t.perdidas, t.restante, t.puntosTurno], [1, 0, 0, 33, 3]);
  tiempoAgotado(g); cerrarTurno(g);
  const r = instantaneaPublica(g, {}).g;
  assert.equal(r.resumen.puntos, 3); assert.equal(r.equipos[0].puntos, 3); assert.equal(r.ganador, null);
  siguienteTurno(g); cerrarTurno(g); siguienteTurno(g); // empieza y cierra el turno 2 sin palabras
  const f = instantaneaPublica(g, {}).g;
  assert.equal(f.fase, 'final'); assert.equal(f.ganador, 0);
});

test('mensajes privados: formas exactas', () => {
  const g = nueva();
  assert.deepEqual(mensajesPrivados.turno(g), { t: 'turno', turnoId: g.turno.id, equipo: 0, equipoNombre: 'Pumas', color: g.equipos[0].color, actor: 'Ana', modalidad: 'gestos', segundos: 60 });
  assert.equal(mensajesPrivados.palabra(g), null, 'sin palabra aún');
  empezarTurno(g, P('a', 'Elefante', 'dificil'));
  const m = mensajesPrivados.palabra(g);
  assert.deepEqual(m, { t: 'palabra', turnoId: g.turno.id, palabra: { id: 'a', texto: 'Elefante', dificultad: 'dificil' }, desde: g.turno.actual.desde });
  assert.deepEqual(mensajesPrivados.reloj(41), { t: 'reloj', seg: 41 });
  assert.deepEqual(mensajesPrivados.listo('t1'), { t: 'listo', turnoId: 't1' });
  assert.deepEqual(mensajesPrivados.juicio('t1', 'a', 'acertada'), { t: 'juicio', turnoId: 't1', palabraId: 'a', accion: 'acertada' });
  tiempoAgotado(g); cerrarTurno(g);
  const fin = mensajesPrivados.fin(g);
  assert.equal(fin.t, 'fin'); assert.equal(fin.resumen.perdidas, 1);
});

test('validarJuicio acepta solo el turno y la palabra vigentes y acciones conocidas', () => {
  const ok = { t: 'juicio', turnoId: 't1', palabraId: 'a', accion: 'saltada' };
  assert.equal(validarJuicio(ok, 't1', 'a'), 'saltada');
  assert.equal(validarJuicio({ ...ok, accion: 'acertada' }, 't1', 'a'), 'acertada');
  for (const malo of [null, undefined, 5, 'x', {}, { ...ok, t: 'listo' }, { ...ok, turnoId: 't0' }, { ...ok, palabraId: 'b' }, { ...ok, accion: 'ganar' }, { ...ok, accion: undefined }])
    assert.equal(validarJuicio(malo, 't1', 'a'), null);
  assert.equal(validarJuicio(ok, 't1', null), null, 'sin palabra en juego');
  assert.equal(validarListo({ t: 'listo', turnoId: 't1' }, 't1'), true);
  assert.equal(validarListo({ t: 'listo', turnoId: 't2' }, 't1'), false);
  assert.equal(validarListo(null, 't1'), false);
});
