import assert from 'node:assert/strict';
import test from 'node:test';
import { nuevaPartida, iniciarRonda, revelar, strike, asignar, ganador, setMultiplicador, objetivoAlcanzado, setTurno, resolverRobo } from '../js/engine.js';
import { instantaneaPublica } from '../js/channel.js';
import { ColaPreguntas, validarPregunta, barajar } from '../js/questions.js';

const mk = (t, base = 50) => ({ titulo: t, categoria: 'x', respuestas: [0, 1, 2, 3, 4].map(i => ({ texto: 'r' + i, puntos: base - i * 5 })) });

test('revelar suma al banco una sola vez', () => {
  const g = iniciarRonda(nuevaPartida({ familias: ['A', 'B'] }), mk('q'));
  assert.ok(revelar(g, 0)); assert.ok(!revelar(g, 0));
  assert.equal(g.banco, 50);
});
test('strikes se limitan a 3', () => {
  const g = iniciarRonda(nuevaPartida({ familias: ['A', 'B'] }), mk('q'));
  assert.ok(strike(g) && strike(g) && strike(g)); assert.ok(!strike(g));
  assert.equal(g.strikes, 3);
});
test('asignar aplica multiplicador y cierra la ronda', () => {
  const g = iniciarRonda(nuevaPartida({ familias: ['A', 'B'], mult: 2 }), mk('q'));
  revelar(g, 0); revelar(g, 1);
  assert.equal(asignar(g, 1), 190);
  assert.equal(g.familias[1].puntos, 190);
  assert.equal(asignar(g, 1), 0);
  assert.equal(ganador(g).nombre, 'B');
  setMultiplicador(g, 3); assert.equal(g.mult, 3);
});
test('validarPregunta detecta datos malos', () => {
  assert.equal(validarPregunta(mk('ok')).length, 0);
  assert.ok(validarPregunta({ titulo: '', respuestas: [] }).length > 0);
  const mala = mk('mala'); mala.respuestas[4].puntos = 99;
  assert.ok(validarPregunta(mala).includes('Los puntos deben ir de mayor a menor'));
});
test('la cola no repite hasta agotar y luego reinicia', async () => {
  const pool = ['a', 'b', 'c', 'd'].map(t => mk(t));
  const cola = new ColaPreguntas(pool);
  const vistas = [];
  for (let i = 0; i < 4; i++) vistas.push((await cola.siguiente()).titulo);
  assert.equal(new Set(vistas).size, 4);
  let prev = vistas[3];
  for (let i = 0; i < 20; i++) { const t = (await cola.siguiente()).titulo; assert.notEqual(t, prev); prev = t; }
});
test('la cola persiste lo jugado y pide más cuando se agota', async () => {
  const mem = {}; const storage = { get: k => mem[k] ?? null, set: (k, v) => { mem[k] = v; } };
  let llamadas = 0;
  const rellenar = async () => { llamadas++; return [mk('nueva')]; };
  const c1 = new ColaPreguntas([mk('a')], { storage, rellenar });
  await c1.siguiente();
  const c2 = new ColaPreguntas([mk('a')], { storage, rellenar });
  assert.equal((await c2.siguiente()).titulo, 'nueva'); assert.equal(llamadas, 1);
});
test('barajar conserva elementos', () => { assert.deepEqual(barajar([1, 2, 3, 4]).sort(), [1, 2, 3, 4]); });
test('asignar con banco vacío cierra la ronda igualmente', () => {
  const g = iniciarRonda(nuevaPartida({ familias: ['A', 'B'] }), mk('q'));
  assert.equal(asignar(g, 0), 0);
  assert.equal(g.cerrada, true);
});

test('robo se activa al llegar al máximo de strikes configurado', () => {
  const g = iniciarRonda(nuevaPartida({ familias: ['A', 'B'], maxStrikes: 2 }), mk('q'));
  strike(g); assert.equal(g.enRobo, false);
  strike(g); assert.equal(g.enRobo, true); assert.ok(!strike(g));
  asignar(g, 1); assert.equal(g.enRobo, false);
});
test('sin robo no se activa', () => {
  const g = iniciarRonda(nuevaPartida({ familias: ['A', 'B'], robo: false }), mk('q'));
  strike(g); strike(g); strike(g); assert.equal(g.enRobo, false);
});
test('multiplicador final aplica solo en la última ronda', () => {
  const g = nuevaPartida({ familias: ['A', 'B'], rondas: 2, multFinal: 3 });
  iniciarRonda(g, mk('a')); assert.equal(g.mult, 1);
  iniciarRonda(g, mk('b')); assert.equal(g.mult, 3);
});
test('tres equipos: ganador, empate y objetivo', () => {
  const g = iniciarRonda(nuevaPartida({ familias: ['A', 'B', 'C'], objetivo: 100 }), mk('q'));
  revelar(g, 0); asignar(g, 2);
  assert.equal(ganador(g).nombre, 'C'); assert.equal(objetivoAlcanzado(g), false);
  iniciarRonda(g, mk('r')); revelar(g, 0); revelar(g, 1); asignar(g, 2);
  assert.equal(objetivoAlcanzado(g), true);
  const t = nuevaPartida({ familias: ['A', 'B', 'C'] }); assert.equal(ganador(t), null);
  setTurno(t, 2); assert.equal(t.turno, 2); setTurno(t, 9); assert.equal(t.turno, 2);
});
test('la instantánea pública no filtra respuestas ocultas', () => {
  const g = iniciarRonda(nuevaPartida({ familias: ['A', 'B'] }), mk('q'));
  revelar(g, 1);
  const s = JSON.stringify(instantaneaPublica(g, { verPregunta: false }));
  assert.ok(s.includes('r1')); assert.ok(!s.includes('r0')); assert.ok(!s.includes('r4')); assert.ok(!s.includes('"titulo":"q"'));
});
test('normalizar: avisos con límites y valores por defecto', async () => {
  const { normalizar } = await import('../js/config.js');
  const d = normalizar();
  assert.equal(d.avisoSeg, 2.5); assert.equal(d.tiempoCuentaStrike, true);
  assert.equal(normalizar({ avisoSeg: 99 }).avisoSeg, 5);
  assert.equal(normalizar({ avisoSeg: 0 }).avisoSeg, 2);
  assert.equal(normalizar({ avisoSeg: 'x' }).avisoSeg, 2.5);
  assert.equal(normalizar({ avisoSeg: 3.5, tiempoCuentaStrike: true }).avisoSeg, 3.5);
  assert.equal(normalizar({ tiempoCuentaStrike: false }).tiempoCuentaStrike, false);
});

test('robo guiado: el banco va al ladrón o, si falla, al equipo en turno', () => {
  const nueva = () => { const g = iniciarRonda(nuevaPartida({ familias: ['A', 'B', 'C'], maxStrikes: 1 }), mk('q')); setTurno(g, 1); revelar(g, 0); strike(g); return g; };
  let g = nueva(); assert.equal(g.enRobo, true);
  assert.equal(resolverRobo(g, 2), 50); assert.equal(g.familias[2].puntos, 50); assert.equal(g.cerrada, true);
  g = nueva(); resolverRobo(g, null); assert.equal(g.familias[1].puntos, 50);
  g = iniciarRonda(nuevaPartida({ familias: ['A', 'B'] }), mk('r')); assert.equal(resolverRobo(g, 1), 0); assert.equal(g.cerrada, false);
});
