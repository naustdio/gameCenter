import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULTS, normalizar, cargarConfig, guardarConfig, TEMAS } from '../js/config.js';

function fakeStorage(t) {
  const m = new Map();
  globalThis.localStorage = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)) };
  t.after(() => { delete globalThis.localStorage; });
  return m;
}

test('valores por defecto', () => {
  const c = normalizar();
  assert.deepEqual([c.segundos, c.rondas, c.bonoSeg, c.penalizaSalto, c.entreTurnos, c.entreSeg, c.modoGuiado], [60, 3, 10, false, 'auto', 5, true]);
  assert.deepEqual([c.pantalla, c.volumen, c.silencio, c.tema, c.fuente], ['local', 80, false, 'azul', 100]);
  assert.deepEqual(c.niveles, ['facil', 'media', 'dificil']); assert.deepEqual(c.categorias, []);
  assert.equal(c.equipos.length, 2); assert.deepEqual(c.equipos[0].miembros, []);
  assert.equal(DEFAULTS.segundos, 60);
});

test('límites: segundos 5..180, rondas 1..10, bonoSeg 0..60, entreSeg, volumen, fuente', () => {
  const lo = normalizar({ segundos: 1, rondas: 0, bonoSeg: -1, entreSeg: -5, volumen: -9, fuente: 10 });
  assert.deepEqual([lo.segundos, lo.rondas, lo.bonoSeg, lo.entreSeg, lo.volumen, lo.fuente], [5, 1, 0, 0, 0, 80]);
  const hi = normalizar({ segundos: 5000, rondas: 99, bonoSeg: 99, entreSeg: 999, volumen: 500, fuente: 999 });
  assert.deepEqual([hi.segundos, hi.rondas, hi.bonoSeg, hi.entreSeg, hi.volumen, hi.fuente], [180, 10, 60, 30, 100, 160]);
  const mal = normalizar({ segundos: 'abc', rondas: null });
  assert.deepEqual([mal.segundos, mal.rondas], [60, 3]);
  assert.equal(normalizar({ segundos: '45' }).segundos, 45);
});

test('enumerados y banderas inválidos vuelven al valor seguro', () => {
  const c = normalizar({ entreTurnos: 'x', pantalla: 'rara', tema: 'neón', modoGuiado: false, penalizaSalto: 1, silencio: 1 });
  assert.deepEqual([c.entreTurnos, c.pantalla, c.tema, c.modoGuiado, c.penalizaSalto, c.silencio], ['auto', 'local', 'azul', false, true, true]);
  assert.equal(normalizar({ entreTurnos: 'manual', pantalla: 'linea', tema: 'noche' }).tema, 'noche');
  assert.ok('noche' in TEMAS);
});

test('equipos: siempre 2, nombres recortados, miembros y capitán saneados', () => {
  const c = normalizar({ equipos: [{ nombre: 'x'.repeat(40), miembros: ['Ana', '', { nombre: 'Beto' }, null], capitan: 7, color: '#fff' }, { nombre: '' }, { nombre: 'sobra' }] });
  assert.equal(c.equipos.length, 2);
  assert.equal(c.equipos[0].nombre.length, 20);
  assert.deepEqual(c.equipos[0].miembros, [{ nombre: 'Ana' }, { nombre: 'Beto' }]);
  assert.equal(c.equipos[0].capitan, 0);
  assert.equal(c.equipos[1].nombre, 'Equipo 2');
  assert.equal(normalizar({ equipos: [{ miembros: ['a', 'b', 'c'], capitan: 2 }] }).equipos[0].capitan, 2);
  assert.equal(normalizar({ equipos: [] }).equipos.length, 2);
  const grande = normalizar({ equipos: [{ miembros: Array.from({ length: 30 }, (_, i) => 'j' + i) }] });
  assert.equal(grande.equipos[0].miembros.length, 12);
});

test('filtros: categorias (slugs) y niveles (subconjunto sin repetidos; vacío = todos)', () => {
  assert.deepEqual(normalizar({ categorias: ['animales', 5, ''] }).categorias, ['animales', '5']);
  assert.deepEqual(normalizar({ niveles: ['dificil', 'facil', 'facil', 'xxx'] }).niveles, ['facil', 'dificil']);
  assert.deepEqual(normalizar({ niveles: [] }).niveles, ['facil', 'media', 'dificil']);
  assert.deepEqual(normalizar({ niveles: 'media' }).niveles, ['facil', 'media', 'dificil']);
});

test('guardar y cargar usan la clave cg_config; un JSON dañado o sin storage da los valores por defecto', t => {
  const m = fakeStorage(t);
  guardarConfig(normalizar({ segundos: 90, niveles: ['facil'] }));
  assert.ok(m.has('cg_config'));
  assert.equal(cargarConfig().segundos, 90); assert.deepEqual(cargarConfig().niveles, ['facil']);
  m.set('cg_config', '{no es json');
  assert.equal(cargarConfig().segundos, 60);
});
test('sin localStorage (modo privado) no lanza', () => {
  assert.doesNotThrow(() => guardarConfig(normalizar()));
  assert.equal(cargarConfig().rondas, 3);
});
