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

// ---------- Cara a cara ----------
import { zumbar, responderCara, decidirCara, repetirCara, saltarCara } from '../js/engine.js';
const conCara = (modo = 'cada', familias = ['A', 'B']) => iniciarRonda(nuevaPartida({ familias, cara: modo }), mk('q'));

test('cara a cara: arranca según la configuración y solo con 2 familias', () => {
  assert.equal(conCara('cada').cara.fase, 'abierto');
  assert.equal(conCara('no').cara, null);
  assert.equal(conCara('cada', ['A', 'B', 'C']).cara, null);
  const g = nuevaPartida({ familias: ['A', 'B'], cara: 'primera' });
  iniciarRonda(g, mk('1')); assert.ok(g.cara); g.cara = null;
  iniciarRonda(g, mk('2')); assert.equal(g.cara, null);
});
test('cara a cara: solo el primer zumbido cuenta', () => {
  const g = conCara();
  assert.ok(zumbar(g, 1)); assert.ok(!zumbar(g, 0)); assert.equal(g.cara.buzz, 1); assert.equal(g.cara.fase, 'responde1');
  assert.ok(!zumbar(conCara(), 5), 'equipo inválido');
});
test('cara a cara: la respuesta #1 gana el control al instante y suma al banco', () => {
  const g = conCara(); zumbar(g, 0); responderCara(g, 0);
  assert.equal(g.cara.fase, 'decide'); assert.equal(g.cara.ganador, 0); assert.equal(g.banco, 50);
});
test('cara a cara: si el primero no da la #1 responde el otro y gana la más popular', () => {
  const g = conCara(); zumbar(g, 0); responderCara(g, 3);          // 4ª respuesta
  assert.equal(g.cara.fase, 'responde2');
  responderCara(g, 1);                                              // la otra familia da la 2ª
  assert.equal(g.cara.ganador, 1); assert.equal(g.cara.fase, 'decide'); assert.equal(g.banco, 45 + 35);
});
test('cara a cara: si el segundo da una respuesta menos popular gana el primero', () => {
  const g = conCara(); zumbar(g, 1); responderCara(g, 1); responderCara(g, 4);
  assert.equal(g.cara.ganador, 1);
});
test('cara a cara: uno acierta y el otro no, gana quien acertó', () => {
  const g = conCara(); zumbar(g, 0); responderCara(g, null); responderCara(g, 2);
  assert.equal(g.cara.ganador, 1);
  const h = conCara(); zumbar(h, 0); responderCara(h, 2); responderCara(h, null);
  assert.equal(h.cara.ganador, 0);
});
test('cara a cara: nadie acierta → nulo, y se puede repetir conservando el banco', () => {
  const g = conCara(); zumbar(g, 0); responderCara(g, null); responderCara(g, null);
  assert.equal(g.cara.fase, 'nulo'); assert.ok(!decidirCara(g, true));
  assert.ok(repetirCara(g)); assert.equal(g.cara.fase, 'abierto'); assert.equal(g.cara.buzz, null);
});
test('cara a cara: repetir una respuesta ya revelada cuenta como "no está"', () => {
  const g = conCara(); zumbar(g, 0); responderCara(g, 2);
  responderCara(g, 2);                                              // el otro dice la misma
  assert.equal(g.cara.intentos[1].rango, null); assert.equal(g.cara.ganador, 0);
  assert.equal(g.banco, 40);                                        // no se suma dos veces
});
test('cara a cara: índices inválidos y fases equivocadas se rechazan', () => {
  const g = conCara(); assert.ok(!responderCara(g, 0), 'antes de zumbar');
  zumbar(g, 0); responderCara(g, 99); assert.equal(g.cara.intentos[0].rango, null); assert.equal(g.banco, 0);
  assert.ok(!decidirCara(g, true), 'antes de decidir');
});
test('cara a cara: decidir jugar o pasar fija el turno y cierra el cara a cara', () => {
  let g = conCara(); zumbar(g, 1); responderCara(g, 0);
  assert.ok(decidirCara(g, true)); assert.equal(g.turno, 1); assert.equal(g.cara, null);
  g = conCara(); zumbar(g, 1); responderCara(g, 0);
  assert.ok(decidirCara(g, false)); assert.equal(g.turno, 0);
});
test('cara a cara: bloquea strikes mientras dura y saltarlo lo cancela', () => {
  const g = conCara(); assert.ok(!strike(g));
  assert.ok(saltarCara(g)); assert.ok(strike(g)); assert.ok(!saltarCara(g));
});

// ---------- Ronda final ----------
import { iniciarFinal, empezarTurnoFinal, responderFinal, terminarTurnoFinal, revelarFinal, totalesFinal, saltarFinal } from '../js/engine.js';
const mkq = t => mk(t);                       // respuestas: 50, 45, 40, 35, 30 puntos
const nuevaFinal = (meta = 200) => iniciarFinal(nuevaPartida({ familias: ['A', 'B'] }), [1, 2, 3, 4, 5].map(i => mkq('q' + i)), { meta, premio: 'Pizza' });

test('ronda final: el jugador 1 contesta y pasa solo a la siguiente pregunta', () => {
  const g = nuevaFinal();
  assert.equal(g.final.fase, 'listo'); assert.ok(empezarTurnoFinal(g)); assert.equal(g.final.fase, 'j1');
  assert.equal(responderFinal(g, 0), 'ok'); assert.equal(g.final.idx, 1);
  assert.equal(g.final.resp[0][0].puntos, 50);
  assert.ok(!empezarTurnoFinal(g), 'no se puede empezar otro turno a la mitad');
});
test('ronda final: contestar las 5 termina el turno y deja pasar al jugador 2', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g);
  const r = [0, 1, 2, 3, 4].map(i => responderFinal(g, i));
  assert.deepEqual(r, ['ok', 'ok', 'ok', 'ok', 'fin']); assert.equal(g.final.fase, 'entre');
  assert.ok(!responderFinal(g, 0), 'fuera de turno no se captura');
  assert.ok(empezarTurnoFinal(g)); assert.equal(g.final.fase, 'j2'); assert.equal(g.final.jugador, 1); assert.equal(g.final.idx, 0);
});
test('ronda final: el jugador 2 no puede repetir la respuesta del 1 (no cuenta y sigue en la misma pregunta)', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g);
  [0, 1, 2, 3, 4].forEach(i => responderFinal(g, i)); empezarTurnoFinal(g);
  assert.equal(responderFinal(g, 0), 'repetida'); assert.equal(g.final.idx, 0); assert.equal(g.final.resp[1][0], null);
  assert.equal(responderFinal(g, 1), 'ok'); assert.equal(g.final.idx, 1);      // otra respuesta sí
  assert.equal(responderFinal(g, 1), 'repetida', 'en la pregunta 2 el jugador 1 dijo la respuesta 1');
});
test('ronda final: "no sabe" vale 0 y avanza; índices inválidos se rechazan', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g);
  assert.equal(responderFinal(g, null), 'ok'); assert.equal(g.final.resp[0][0].puntos, 0);
  assert.ok(!responderFinal(g, 9)); assert.ok(!responderFinal(g, -1)); assert.ok(!responderFinal(g, 1.5)); assert.equal(g.final.idx, 1);
});
test('ronda final: al acabarse el tiempo lo que falta vale 0 y se cierra el turno', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g); responderFinal(g, 0); responderFinal(g, 1);
  assert.ok(terminarTurnoFinal(g)); assert.equal(g.final.fase, 'entre');
  assert.deepEqual(g.final.resp[0].map(r => r.puntos), [50, 45, 0, 0, 0]);
  assert.ok(!terminarTurnoFinal(g), 'ya no hay turno activo');
});
test('ronda final: totales, meta y revelar solo al cierre', () => {
  const g = nuevaFinal(200); empezarTurnoFinal(g);
  [0, 0, 0, 0, 0].forEach(i => responderFinal(g, i));                 // J1: 5 × 50 = 250
  assert.ok(!revelarFinal(g), 'todavía no ha jugado el 2');
  empezarTurnoFinal(g); terminarTurnoFinal(g);                         // J2 sin responder: 0
  assert.equal(g.final.fase, 'cierre'); assert.ok(revelarFinal(g)); assert.equal(g.final.fase, 'resultado');
  const t = totalesFinal(g.final); assert.deepEqual(t.jugador, [250, 0]); assert.equal(t.total, 250); assert.ok(t.gano);
  const h = nuevaFinal(300); empezarTurnoFinal(h); [1, 1, 1, 1, 1].forEach(i => responderFinal(h, i)); empezarTurnoFinal(h); terminarTurnoFinal(h);
  assert.equal(totalesFinal(h.final).total, 225); assert.ok(!totalesFinal(h.final).gano);
});
test('ronda final: saltarla la cancela', () => { const g = nuevaFinal(); assert.ok(saltarFinal(g)); assert.equal(g.final, null); assert.ok(!saltarFinal(g)); });
