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

// ---------- E2: integrantes, par del cara a cara, pasos y "qué sigue" ----------
import { ordenMiembros, agregarMiembro, quitarMiembro, ponerCapitan, siguientePar, tiempoAgotadoCara, reiniciarCara, darControlCara, resolverNulo, quienResponde, pasoActual, queSigue, MAX_MIEMBROS, MAX_NOMBRE } from '../js/engine.js';
const eq = (nombre, miembros = [], capitan = 0) => ({ nombre, miembros: miembros.map(n => ({ nombre: n })), capitan });
const conMiembros = (a = ['Ana', 'Beto', 'Caro'], b = ['Luis', 'Mara'], extra = {}) =>
  iniciarRonda(nuevaPartida({ familias: [eq('F1', a), eq('F2', b)], cara: 'cada', ...extra }), mk('q'));
const nulo = g => { zumbar(g, 0); responderCara(g, null); responderCara(g, null); };

test('sin integrantes todo queda como antes: miembros vacíos, capitán 0 y par [0,0]', () => {
  const g = conCara();
  assert.deepEqual(g.familias[0].miembros, []); assert.equal(g.familias[0].capitan, 0);
  assert.deepEqual(g.cara.par, [0, 0]); assert.equal(g.cara.agotado, false);
  assert.deepEqual(ordenMiembros(g.familias[0]), []);
  assert.equal(quienResponde(g), null);
  zumbar(g, 0); responderCara(g, null); responderCara(g, null);
  assert.equal(g.cara.fase, 'nulo'); assert.ok(repetirCara(g)); assert.equal(g.cara.fase, 'abierto');
});
test('nuevaPartida copia y limpia integrantes; el capitán queda en rango', () => {
  const g = nuevaPartida({ familias: [{ nombre: 'A', miembros: [{ nombre: '  Ana  ' }, { nombre: '' }, 'Beto'], capitan: 9 }, 'B'] });
  assert.deepEqual(g.familias[0].miembros, [{ nombre: 'Ana' }, { nombre: 'Beto' }]);
  assert.equal(g.familias[0].capitan, 0); assert.deepEqual(g.familias[1].miembros, []);
});
test('ordenMiembros: el capitán va primero y el resto en orden de registro', () => {
  const f = eq('F', ['Ana', 'Beto', 'Caro', 'Dani'], 2);
  assert.deepEqual(ordenMiembros(f).map(m => m.nombre), ['Caro', 'Ana', 'Beto', 'Dani']);
  assert.deepEqual(ordenMiembros(f).map(m => m.indice), [2, 0, 1, 3]);
});
test('agregarMiembro / quitarMiembro / ponerCapitan mantienen el capitán consistente', () => {
  const f = { nombre: 'F' };
  assert.ok(agregarMiembro(f, '  Ana  ')); assert.ok(agregarMiembro(f, 'Beto')); assert.ok(agregarMiembro(f, 'Caro'));
  assert.deepEqual(f.miembros.map(m => m.nombre), ['Ana', 'Beto', 'Caro']); assert.equal(f.capitan, 0);
  assert.ok(!agregarMiembro(f, '   ')); assert.ok(!agregarMiembro(f, null));
  assert.ok(ponerCapitan(f, 2)); assert.equal(f.capitan, 2); assert.ok(!ponerCapitan(f, 3)); assert.ok(!ponerCapitan(f, -1)); assert.equal(f.capitan, 2);
  assert.ok(quitarMiembro(f, 0)); assert.equal(f.capitan, 1, 'sigue siendo Caro');
  assert.equal(f.miembros[f.capitan].nombre, 'Caro');
  assert.ok(quitarMiembro(f, 1)); assert.equal(f.capitan, 0); assert.equal(f.miembros[0].nombre, 'Beto', 'si se quita al capitán, el primero lo releva');
  assert.ok(!quitarMiembro(f, 5)); assert.ok(quitarMiembro(f, 0)); assert.equal(f.capitan, 0); assert.deepEqual(f.miembros, []);
});
test('agregarMiembro recorta el nombre y respeta el máximo de integrantes', () => {
  const f = { nombre: 'F' };
  agregarMiembro(f, 'x'.repeat(100)); assert.equal(f.miembros[0].nombre.length, MAX_NOMBRE);
  for (let i = 0; i < 20; i++) agregarMiembro(f, 'n' + i);
  assert.equal(f.miembros.length, MAX_MIEMBROS); assert.ok(!agregarMiembro(f, 'más'));
});
test('cara a cara con integrantes: empieza con los capitanes y quienResponde lo refleja', () => {
  const g = conMiembros([ 'Ana', 'Beto' ], ['Luis', 'Mara']); g.familias[0].capitan = 1; g.familias[1].capitan = 0;
  iniciarRonda(g, mk('r'));
  assert.deepEqual(g.cara.par, [0, 0]);
  zumbar(g, 0);
  assert.deepEqual(quienResponde(g), { equipo: 0, familia: 'F1', jugador: 'Beto', posicion: 0 });
  responderCara(g, null);
  assert.deepEqual(quienResponde(g), { equipo: 1, familia: 'F2', jugador: 'Luis', posicion: 0 });
});
test('nulo con integrantes: siguientePar avanza ambos y conserva el banco', () => {
  const g = conMiembros(); revelar(g, 0); nulo(g); assert.equal(g.cara.fase, 'nulo');
  assert.equal(siguientePar(g), true);
  assert.deepEqual(g.cara.par, [1, 1]); assert.equal(g.cara.fase, 'abierto'); assert.equal(g.cara.buzz, null); assert.deepEqual(g.cara.intentos, []);
  assert.equal(g.banco, 50);
  nulo(g); assert.equal(siguientePar(g), true); assert.deepEqual(g.cara.par, [2, 0], 'la lista corta da la vuelta');
});
test('siguientePar solo vale tras nulo y con integrantes', () => {
  const g = conMiembros(); assert.equal(siguientePar(g), false);
  assert.equal(siguientePar(conCara()), false);
  assert.equal(siguientePar(nuevaPartida({ familias: ['A', 'B'] })), false);
});
test('agotado: cuando ambas listas ya pasaron completas el anfitrión decide', () => {
  const g = conMiembros(['Ana', 'Beto'], ['Luis', 'Mara']);
  nulo(g); assert.equal(siguientePar(g), true); assert.deepEqual(g.cara.par, [1, 1]);
  nulo(g); assert.equal(siguientePar(g), false); assert.equal(g.cara.fase, 'agotado'); assert.equal(g.cara.agotado, true);
  assert.ok(!zumbar(g, 0), 'no se puede zumbar en agotado'); assert.ok(!repetirCara(g), 'agotado se resuelve con reiniciarCara o dando el control');
});
test('agotado: dar el control a una familia cierra el cara a cara con ese turno', () => {
  const g = conMiembros(['Ana'], ['Luis']); nulo(g); assert.equal(siguientePar(g), false);
  assert.ok(darControlCara(g, 1)); assert.equal(g.turno, 1); assert.equal(g.cara, null);
  assert.ok(!darControlCara(g, 1));
});
test('agotado: reiniciarCara vuelve a empezar con los capitanes y conserva el banco', () => {
  const g = conMiembros(['Ana'], ['Luis']); revelar(g, 1); nulo(g); siguientePar(g);
  assert.ok(reiniciarCara(g)); assert.equal(g.cara.fase, 'abierto'); assert.deepEqual(g.cara.par, [0, 0]); assert.equal(g.cara.agotado, false); assert.equal(g.banco, 45);
  nulo(g); assert.equal(siguientePar(g), false, 'vuelve a agotarse al terminar de nuevo');
  assert.ok(!reiniciarCara(nuevaPartida({ familias: ['A', 'B'] })));
});
test('listas de distinto tamaño: se agota cuando la más larga terminó', () => {
  const g = conMiembros(['A1'], ['B1', 'B2', 'B3']);
  nulo(g); assert.equal(siguientePar(g), true); assert.deepEqual(g.cara.par, [0, 1]);
  nulo(g); assert.equal(siguientePar(g), true); assert.deepEqual(g.cara.par, [0, 2]);
  nulo(g); assert.equal(siguientePar(g), false);
});
test('repetir (caraNulo) conserva el par; resolverNulo aplica la regla configurada', () => {
  let g = conMiembros(['Ana', 'Beto'], ['Luis', 'Mara'], { caraNulo: 'repetir' }); nulo(g);
  assert.equal(resolverNulo(g), 'repetir'); assert.equal(g.cara.fase, 'abierto'); assert.deepEqual(g.cara.par, [0, 0]);
  g = conMiembros(['Ana', 'Beto'], ['Luis', 'Mara'], { caraNulo: 'siguiente' }); nulo(g);
  assert.equal(resolverNulo(g), 'siguiente'); assert.deepEqual(g.cara.par, [1, 1]);
  nulo(g); assert.equal(resolverNulo(g), 'agotado'); assert.equal(g.cara.fase, 'agotado');
  g = conCara(); nulo(g); assert.equal(resolverNulo(g), 'repetir', 'sin integrantes se repite como antes');
  assert.equal(resolverNulo(g), false, 'ya no está en nulo');
});
test('repetirCara con integrantes mantiene el mismo par', () => {
  const g = conMiembros(); nulo(g); siguientePar(g); nulo(g); assert.ok(repetirCara(g)); assert.deepEqual(g.cara.par, [1, 1]);
});
test('tiempoAgotadoCara equivale a "no está" del que responde', () => {
  const g = conMiembros(); assert.ok(!tiempoAgotadoCara(g), 'nadie ha zumbado');
  zumbar(g, 1); assert.ok(tiempoAgotadoCara(g));
  assert.equal(g.cara.intentos[0].rango, null); assert.equal(g.cara.fase, 'responde2');
  assert.ok(tiempoAgotadoCara(g)); assert.equal(g.cara.fase, 'nulo');
});
test('pasoActual: registro, cara, juego, robo, cierre, ronda final y final', () => {
  const g = nuevaPartida({ familias: ['A', 'B'], cara: 'cada' });
  assert.equal(pasoActual(g, { registro: true }), 'registro');
  iniciarRonda(g, mk('q')); assert.equal(pasoActual(g, {}), 'cara'); assert.equal(pasoActual(g), 'cara');
  assert.equal(pasoActual(g, { registro: true }), 'registro');
  saltarCara(g); assert.equal(pasoActual(g, {}), 'juego');
  strike(g); strike(g); strike(g); assert.equal(pasoActual(g, {}), 'robo');
  resolverRobo(g, 0); assert.equal(pasoActual(g, {}), 'cierre');
  assert.equal(pasoActual(g, { fin: true }), 'final');
  iniciarFinal(g, [mk('f')], {}); assert.equal(pasoActual(g, { fin: true }), 'ronda-final');
  assert.equal(pasoActual(nuevaPartida({ familias: ['A', 'B'] }), {}), 'juego', 'antes de la primera pregunta');
});
test('queSigue: texto corto por fase del cara a cara', () => {
  const g = conMiembros(['Ana', 'Beto'], ['Luis', 'Mara']);
  assert.match(queSigue(g), /zumbido/i);
  zumbar(g, 0);
  assert.equal(queSigue(g, { seg: 5 }), 'Responde Ana (F1): le quedan 5 s');
  assert.equal(queSigue(g), 'Responde Ana (F1)');
  responderCara(g, null); assert.match(queSigue(g, { seg: 3 }), /Responde Luis \(F2\): le quedan 3 s/);
  responderCara(g, null); assert.match(queSigue(g), /nadie acertó/i); assert.match(queSigue(g), /Beto/); assert.match(queSigue(g), /Mara/);
  siguientePar(g); nulo(g); siguientePar(g); assert.match(queSigue(g), /agotado|todos pasaron/i);
});
test('queSigue: sin integrantes habla de la familia; decide, juego, robo, cierre, final', () => {
  const g = conCara(); zumbar(g, 1);
  assert.equal(queSigue(g, { seg: 4 }), 'Responde B: le quedan 4 s');
  responderCara(g, 0); assert.match(queSigue(g), /B/); assert.match(queSigue(g), /jugar o pasar/i);
  decidirCara(g, true); assert.match(queSigue(g), /revela|respuesta/i);
  strike(g); strike(g); strike(g); assert.match(queSigue(g), /robo/i);
  resolverRobo(g, 0); assert.match(queSigue(g), /siguiente ronda|ronda/i);
  assert.match(queSigue(g, { fin: true }), /terminó|ganador|final/i);
  assert.match(queSigue(nuevaPartida({ familias: ['A', 'B'] }), { registro: true }), /registr/i);
});
test('normalizar: campos nuevos con límites y valores por defecto', async () => {
  const { normalizar } = await import('../js/config.js');
  const d = normalizar();
  assert.equal(d.registro, true); assert.equal(d.caraSeg, 5); assert.equal(d.caraNulo, 'siguiente'); assert.equal(d.entreRondas, 'auto'); assert.equal(d.entreSeg, 5);
  assert.equal(normalizar({ registro: false }).registro, false);
  assert.equal(normalizar({ caraSeg: 99 }).caraSeg, 30); assert.equal(normalizar({ caraSeg: -3 }).caraSeg, 0); assert.equal(normalizar({ caraSeg: 'x' }).caraSeg, 5); assert.equal(normalizar({ caraSeg: 0 }).caraSeg, 0);
  assert.equal(normalizar({ entreSeg: 99 }).entreSeg, 30); assert.equal(normalizar({ entreSeg: -1 }).entreSeg, 0);
  assert.equal(normalizar({ caraNulo: 'repetir' }).caraNulo, 'repetir'); assert.equal(normalizar({ caraNulo: 'x' }).caraNulo, 'siguiente');
  assert.equal(normalizar({ entreRondas: 'manual' }).entreRondas, 'manual'); assert.equal(normalizar({ entreRondas: 'x' }).entreRondas, 'auto');
});
test('normalizar: integrantes y capitán de cada familia se limpian', async () => {
  const { normalizar } = await import('../js/config.js');
  assert.deepEqual(normalizar().equipos.map(e => [e.miembros, e.capitan]), [[[], 0], [[], 0]]);
  const c = normalizar({ equipos: [
    { nombre: 'A', miembros: [{ nombre: '  Ana ' }, { nombre: '' }, { nombre: 'y'.repeat(60) }, 'Caro', null, 7], capitan: 1 },
    { nombre: 'B', miembros: Array.from({ length: 30 }, (_, i) => ({ nombre: 'n' + i })), capitan: 99 },
    { nombre: 'C', miembros: 'no', capitan: 'x' },
  ] });
  assert.deepEqual(c.equipos[0].miembros.map(m => m.nombre), ['Ana', 'y'.repeat(MAX_NOMBRE), 'Caro']); assert.equal(c.equipos[0].capitan, 1);
  assert.equal(c.equipos[1].miembros.length, MAX_MIEMBROS); assert.equal(c.equipos[1].capitan, 0);
  assert.deepEqual(c.equipos[2].miembros, []); assert.equal(c.equipos[2].capitan, 0);
  assert.deepEqual(normalizar(JSON.parse(JSON.stringify(c))), c, 'idempotente');
});
test('la instantánea pública expone integrantes, capitán y par sin filtrar nada oculto', () => {
  const g = conMiembros(); g.familias[0].capitan = 2; zumbar(g, 0);
  const s = instantaneaPublica(g, { verPregunta: false }); const j = JSON.stringify(s);
  assert.deepEqual(s.g.familias[0].miembros, [{ nombre: 'Ana' }, { nombre: 'Beto' }, { nombre: 'Caro' }]); assert.equal(s.g.familias[0].capitan, 2);
  assert.deepEqual(s.g.cara.par, [0, 0]); assert.equal(s.g.cara.agotado, false);
  assert.ok(!j.includes('r0') && !j.includes('r4'));
});

// ---------------------------------------------------------------------------------------------
// E3: juego guiado (turnos por integrante, strikes automáticos, robo, cierre y resumen)
// ---------------------------------------------------------------------------------------------
import { jugadorActual, jugadorSiguiente, avanzarJugador, acertar, fallar, tiempoAgotado, cerrarRondaAuto, resumenRonda, pasoDetalle, revelarTodas } from '../js/engine.js';

// Ronda ya en juego (sin cara a cara): juega la familia 0. A = Ana, Beto, Caro (capitán Ana); B = Luis, Mara.
const guiada = (extra = {}, a = ['Ana', 'Beto', 'Caro'], b = ['Luis', 'Mara']) =>
  iniciarRonda(nuevaPartida({ familias: [eq('Los Reyes', a), eq('Los Pumas', b)], ...extra }), mk('q'));
const quien = g => jugadorActual(g)?.jugador;

test('E3 turnos: el orden da la vuelta por los integrantes de la familia que juega', () => {
  const g = guiada();
  assert.deepEqual([quien(g), jugadorActual(g).posicion, jugadorActual(g).equipo, jugadorActual(g).familia], ['Ana', 0, 0, 'Los Reyes']);
  assert.equal(jugadorSiguiente(g).jugador, 'Beto');
  assert.ok(avanzarJugador(g)); assert.equal(quien(g), 'Beto');
  avanzarJugador(g); assert.equal(quien(g), 'Caro'); assert.equal(jugadorSiguiente(g).jugador, 'Ana');
  avanzarJugador(g); assert.equal(quien(g), 'Ana', 'da la vuelta');
});
test('E3 turnos: respeta el orden con capitán distinto (capitán primero)', () => {
  const g = guiada(); g.familias[0].capitan = 2; setTurno(g, 0);
  assert.equal(quien(g), 'Caro'); avanzarJugador(g); assert.equal(quien(g), 'Ana');
});
test('E3 turnos: respuesta correcta revela, suma al banco y pasa al siguiente', () => {
  const g = guiada();
  const r = acertar(g, 0);
  assert.equal(r.cierre, null); assert.equal(g.banco, 50); assert.ok(g.reveladas[0]); assert.equal(quien(g), 'Beto');
  assert.equal(acertar(g, 0), false, 'ya revelada: no cuenta ni avanza'); assert.equal(quien(g), 'Beto');
  assert.equal(acertar(g, 99), false);
});
test('E3 turnos: incorrecta = strike y pasa al siguiente', () => {
  const g = guiada();
  const r = fallar(g);
  assert.deepEqual([r.strike, r.robo, r.cierre], [true, false, null]); assert.equal(g.strikes, 1); assert.equal(quien(g), 'Beto');
});
test('E3 turnos: sin integrantes funciona a nivel familia (jugador null, no se mueve)', () => {
  const g = guiada({}, [], []);
  const j = jugadorActual(g);
  assert.deepEqual([j.jugador, j.posicion, j.familia], [null, 0, 'Los Reyes']); assert.equal(jugadorSiguiente(g), null);
  assert.ok(avanzarJugador(g)); assert.equal(jugadorActual(g).posicion, 0);
  acertar(g, 0); fallar(g); assert.equal(g.strikes, 1); assert.equal(g.banco, 50);
});
test('E3 turnos: no hay jugador en turno sin pregunta, en el cara a cara ni con la ronda cerrada', () => {
  assert.equal(jugadorActual(nuevaPartida({ familias: ['A', 'B'] })), null);
  assert.equal(jugadorActual(conMiembros()), null, 'cara a cara');
  const g = guiada(); asignar(g, 0); assert.equal(jugadorActual(g), null);
  assert.equal(avanzarJugador(g), false); assert.equal(acertar(g, 1), false); assert.equal(fallar(g), false);
});
test('E3 turnos: tras decidirCara empieza quien estuvo en el podio de la familia que juega', () => {
  for (const [jugar, esperado, turno] of [[true, 'Mara', 1], [false, 'Beto', 0]]) {
    const g = conMiembros();
    nulo(g); assert.equal(resolverNulo(g), 'siguiente');            // pasa el par [1,1]: Beto contra Mara
    zumbar(g, 1); responderCara(g, 0); assert.equal(g.cara.ganador, 1);
    assert.ok(decidirCara(g, jugar));
    assert.equal(g.turno, turno); assert.equal(quien(g), esperado);
  }
});
test('E3 turnos: tras decidirCara con los capitanes en el podio juega el capitán; sin integrantes, la familia', () => {
  const g = conMiembros(); zumbar(g, 0); responderCara(g, 0); decidirCara(g, true);
  assert.equal(quien(g), 'Ana');
  const h = conCara(); zumbar(h, 1); responderCara(h, 0); decidirCara(h, true);
  assert.deepEqual([jugadorActual(h).equipo, jugadorActual(h).jugador, jugadorActual(h).posicion], [1, null, 0]);
});
test('E3 turnos: darControlCara y setTurno reinician al capitán de la familia elegida', () => {
  const g = conMiembros(['Ana', 'Beto'], ['Luis', 'Mara']); nulo(g); resolverNulo(g); nulo(g); assert.equal(resolverNulo(g), 'agotado');
  assert.ok(darControlCara(g, 1)); assert.equal(quien(g), 'Luis');
  avanzarJugador(g); setTurno(g, 0); assert.equal(quien(g), 'Ana');
});

test('E3 tiempo: agotado cuenta como strike solo si tiempoCuentaStrike', () => {
  const g = guiada();
  assert.deepEqual([tiempoAgotado(g, true).strike, g.strikes, quien(g)], [true, 1, 'Beto']);
  const r = tiempoAgotado(g, false);
  assert.deepEqual([r.strike, r.robo, r.cierre, g.strikes, quien(g)], [false, false, null, 1, 'Caro'], 'solo avisa y pasa al siguiente');
  assert.equal(tiempoAgotado(guiada()).strike, true, 'por defecto cuenta');
});
test('E3 tiempo: agotado en el robo es un fallo del robo aunque no cuente strike', () => {
  const g = guiada(); fallar(g); fallar(g); fallar(g);
  assert.ok(g.enRobo);
  const r = tiempoAgotado(g, false);
  assert.equal(r.strike, false); assert.deepEqual([r.cierre.equipo, g.cerrada], [0, true]);
});

test('E3 robo: el tercer strike abre el robo con un integrante de la otra familia (capitán la primera vez)', () => {
  const g = guiada(); acertar(g, 0);                 // Ana acierta (50)
  fallar(g); fallar(g);
  const r = fallar(g);
  assert.deepEqual([r.strike, r.robo, r.cierre, g.enRobo, g.cerrada], [true, true, null, true, false]);
  assert.deepEqual(g.roboJ, { equipo: 1, pos: 0 });
  const j = jugadorActual(g);
  assert.deepEqual([j.equipo, j.jugador, j.robo, pasoActual(g)], [1, 'Luis', true, 'robo']);
  assert.equal(jugadorSiguiente(g), null, 'en el robo solo juega uno');
  assert.equal(avanzarJugador(g), false);
});
test('E3 robo: acierto = el banco por el multiplicador es del que roba', () => {
  const g = guiada({ mult: 2 }); acertar(g, 0); fallar(g); fallar(g); fallar(g);
  const r = acertar(g, 1);                                    // Luis acierta la #2 (45): banco 95
  assert.deepEqual(r.cierre, { equipo: 1, puntos: 190 });
  assert.equal(g.familias[1].puntos, 190); assert.equal(g.familias[0].puntos, 0); assert.ok(g.cerrada && !g.enRobo);
  assert.equal(resumenRonda(g).motivo, 'robo');
});
test('E3 robo: fallo o tiempo agotado = el banco se queda con la familia original', () => {
  const g = guiada(); acertar(g, 0); fallar(g); fallar(g); fallar(g);
  const r = fallar(g);
  assert.deepEqual(r.cierre, { equipo: 0, puntos: 50 }); assert.equal(g.familias[0].puntos, 50); assert.equal(g.familias[1].puntos, 0);
  assert.equal(resumenRonda(g).motivo, 'robo-fallido');
  const h = guiada(); acertar(h, 0); fallar(h); fallar(h); fallar(h);
  assert.deepEqual(tiempoAgotado(h, true).cierre, { equipo: 0, puntos: 50 });
});
test('E3 robo: la siguiente vez roba el siguiente integrante de esa familia', () => {
  const g = guiada(); fallar(g); fallar(g); fallar(g); assert.equal(quien(g), 'Luis'); fallar(g);
  iniciarRonda(g, mk('q2')); setTurno(g, 0); fallar(g); fallar(g); fallar(g);
  assert.equal(quien(g), 'Mara'); assert.deepEqual(g.roboJ, { equipo: 1, pos: 1 });
});
test('E3 robo: se reinicia en cada ronda', () => {
  const g = guiada(); fallar(g); fallar(g); fallar(g); fallar(g);
  iniciarRonda(g, mk('q2')); assert.equal(g.roboJ, null); assert.equal(g.cierre, null); assert.equal(quien(g), 'Ana');
});
test('E3 robo desactivado: el tercer strike cierra la ronda y el banco va a la familia que jugaba', () => {
  const g = guiada({ robo: false }); acertar(g, 0); fallar(g); fallar(g);
  const r = fallar(g);
  assert.deepEqual([r.strike, r.robo, r.cierre, g.enRobo, g.cerrada], [true, false, { equipo: 0, puntos: 50 }, false, true]);
  assert.equal(g.familias[0].puntos, 50); assert.equal(resumenRonda(g).motivo, 'strikes');
});
test('E3 robo: respeta maxStrikes distinto de 3', () => {
  const g = guiada({ maxStrikes: 2 }); fallar(g); assert.ok(!g.enRobo); fallar(g); assert.ok(g.enRobo);
});

test('E3 cierre: al revelar todas se asigna sola a la familia que jugaba (banco × multiplicador)', () => {
  const g = guiada({ mult: 3 }, ['Ana', 'Beto'], ['Luis']); setTurno(g, 1);
  for (let i = 0; i < 4; i++) assert.equal(acertar(g, i).cierre, null);
  assert.equal(g.cerrada, false);
  const r = acertar(g, 4);
  assert.deepEqual(r.cierre, { equipo: 1, puntos: (50 + 45 + 40 + 35 + 30) * 3 });
  assert.equal(g.familias[1].puntos, 600); assert.equal(g.familias[0].puntos, 0); assert.equal(g.banco, 0);
});
test('E3 cierre: cerrarRondaAuto devuelve null si no corresponde y es idempotente', () => {
  const g = guiada(); assert.equal(cerrarRondaAuto(g), null); acertar(g, 0);
  assert.equal(cerrarRondaAuto(g), null);
  fallar(g); fallar(g); fallar(g); assert.equal(cerrarRondaAuto(g), null, 'en robo espera al que roba');
  revelarTodas(g); resolverRobo(g, null); assert.equal(cerrarRondaAuto(g), null, 'ya cerrada');
  assert.equal(cerrarRondaAuto(nuevaPartida({ familias: ['A', 'B'] })), null);
});
test('E3 cierre: cerrarRondaAuto cierra si ya estaban todas reveladas a mano', () => {
  const g = guiada(); g.pregunta.respuestas.forEach((_, i) => revelar(g, i));
  assert.deepEqual(cerrarRondaAuto(g), { equipo: 0, puntos: 200 });
});

test('E3 resumen: datos de texto con la familia, los puntos y el marcador', () => {
  const g = guiada({ mult: 2 }); g.familias[1].puntos = 10;
  assert.equal(resumenRonda(g), null, 'ronda abierta');
  acertar(g, 0); acertar(g, 1); asignar(g, 0);
  const r = resumenRonda(g);
  assert.deepEqual([r.equipo, r.familia, r.puntos, r.banco, r.mult, r.motivo], [0, 'Los Reyes', 190, 95, 2, 'manual']);
  assert.equal(r.texto, 'Los Reyes suman 190 puntos');
  assert.deepEqual(r.marcador.map(m => [m.nombre, m.puntos]), [['Los Reyes', 190], ['Los Pumas', 10]]);
  assert.equal(r.detalle, '');
});
test('E3 resumen: detalle por motivo y singular de "punto"', () => {
  const g = guiada(); acertar(g, 0); fallar(g); fallar(g); fallar(g); acertar(g, 1);
  let r = resumenRonda(g); assert.equal(r.texto, 'Los Pumas suman 95 puntos'); assert.match(r.detalle, /robo exitoso.*Los Pumas/i);
  const h = guiada(); acertar(h, 0); fallar(h); fallar(h); fallar(h); fallar(h);
  r = resumenRonda(h); assert.match(r.detalle, /Los Pumas no logr.* robar/i); assert.match(r.detalle, /Los Reyes/);
  const k = guiada({}, [], []); k.pregunta.respuestas[0].puntos = 1; acertar(k, 0); asignar(k, 0);
  assert.equal(resumenRonda(k).texto, 'Los Reyes suman 1 punto');
  const d = guiada(); d.pregunta.respuestas.forEach((_, i) => acertar(d, i)); assert.equal(resumenRonda(d).motivo, 'completa');
});

test('E3 pasos: pasoActual no cambia y pasoDetalle agrega jugador, segundos y resumen', () => {
  const g = guiada();
  assert.equal(pasoActual(g), 'juego');
  let d = pasoDetalle(g, { seg: 12 });
  assert.deepEqual([d.paso, d.jugador.jugador, d.siguiente.jugador, d.seg, d.resumen], ['juego', 'Ana', 'Beto', 12, null]);
  fallar(g); fallar(g); fallar(g);
  d = pasoDetalle(g, {}); assert.deepEqual([d.paso, d.jugador.jugador, d.jugador.equipo, d.siguiente, d.seg], ['robo', 'Luis', 1, null, null]);
  fallar(g);
  d = pasoDetalle(g, {}); assert.equal(d.paso, 'cierre'); assert.equal(d.jugador, null); assert.equal(d.resumen.puntos, 0);
});
test('E3 pasos: queSigue guiado habla del jugador, el robo y el resumen; sin guiado no cambia', () => {
  const g = guiada();
  assert.match(queSigue(g), /Revela las respuestas; juega Los Reyes/);
  assert.equal(queSigue(g, { guiado: true, seg: 9 }), 'Turno de Ana (Los Reyes): le quedan 9 s; sigue Beto');
  assert.equal(queSigue(g, { guiado: true }), 'Turno de Ana (Los Reyes); sigue Beto');
  assert.equal(queSigue(guiada({}, [], []), { guiado: true }), 'Turno de Los Reyes');
  fallar(g); fallar(g); fallar(g);
  assert.match(queSigue(g), /Hay robo/);
  assert.equal(queSigue(g, { guiado: true, seg: 7 }), 'Robo: Luis (Los Pumas) puede robar el banco: le quedan 7 s');
  acertar(g, 1);
  assert.equal(queSigue(g, { guiado: true, entreRondas: 'auto', seg: 4 }), 'Los Pumas suman 45 puntos: siguiente ronda en 4 s');
  assert.equal(queSigue(g, { guiado: true, entreRondas: 'manual' }), 'Los Pumas suman 45 puntos: pasa a la siguiente ronda');
  assert.equal(queSigue(g), 'Ronda cerrada: pasa a la siguiente ronda');
  assert.match(queSigue(g, { guiado: true, entreRondas: 'auto', seg: 4, ultima: true }), /^Los Pumas suman 45 puntos: la partida termina/);
});
test('E3 compatibilidad: strike, asignar y resolverRobo del anfitrión siguen igual (no avanzan turno)', () => {
  const g = guiada(); strike(g); assert.equal(quien(g), 'Ana'); strike(g); strike(g);
  assert.ok(g.enRobo); assert.equal(g.roboJ ?? null, null);
  assert.equal(jugadorActual(g).jugador, 'Luis', 'aun así propone al que roba');
  revelar(g, 0); resolverRobo(g, 1); assert.equal(g.familias[1].puntos, 50); assert.equal(g.cierre.equipo, 1);
});

test('E3 config: modoGuiado por defecto true, se sanea y conserva entreRondas/entreSeg', async () => {
  const { normalizar, DEFAULTS } = await import('../js/config.js');
  assert.equal(DEFAULTS.modoGuiado, true); assert.equal(normalizar().modoGuiado, true);
  assert.equal(normalizar({ modoGuiado: false }).modoGuiado, false);
  assert.equal(normalizar({ modoGuiado: 'no' }).modoGuiado, true); assert.equal(normalizar({ modoGuiado: 0 }).modoGuiado, true);
  const c = normalizar({ modoGuiado: false, entreRondas: 'manual', entreSeg: 9 });
  assert.deepEqual([c.entreRondas, c.entreSeg], ['manual', 9]);
  assert.deepEqual(normalizar(JSON.parse(JSON.stringify(c))), c);
});

// ---------- E4: ronda final "pasar y volver" y jugadores elegidos ----------
import { pasarFinal, elegirJugadoresFinal, elegirFamiliaFinal, nombreJugadorFinal } from '../js/engine.js';

const finalConFam = (miembros = ['Ana', 'Beto', 'Chuy'], meta = 200) => {
  const g = nuevaPartida({ familias: [{ nombre: 'A', miembros: miembros.map(n => ({ nombre: n })), capitan: 0 }, 'B'] });
  return iniciarFinal(g, [1, 2, 3, 4, 5].map(i => mkq('q' + i)), { familia: 0, meta });
};
const pendientesDe = f => f.preguntas.map((_, i) => i).filter(i => f.pasadas[f.jugador][i] && !f.resp[f.jugador][i]);

test('E4 pasar: la pregunta queda pendiente (sin respuesta) y el turno sigue con la siguiente', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g);
  assert.equal(pasarFinal(g), 'ok'); assert.equal(g.final.idx, 1); assert.equal(g.final.resp[0][0], null);
  assert.deepEqual(pendientesDe(g.final), [0]); assert.equal(g.final.fase, 'j1');
});
test('E4 pasar y volver: contesta 2..5 y regresa a la 1; al contestarla el turno termina solo', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g); pasarFinal(g);
  assert.deepEqual([0, 1, 2].map(i => responderFinal(g, i)), ['ok', 'ok', 'ok']);   // q2, q3, q4
  assert.equal(responderFinal(g, 3), 'ok'); assert.equal(g.final.idx, 0, 'tras la última se vuelve a la primera pendiente');
  assert.equal(g.final.fase, 'j1');
  assert.equal(responderFinal(g, 0), 'fin'); assert.equal(g.final.fase, 'entre');
  assert.deepEqual(g.final.resp[0].map(r => r.puntos), [50, 50, 45, 40, 35]);
  assert.equal(totalesFinal(g.final).jugador[0], 220);
});
test('E4 varias pasadas mantienen el orden y vuelven en orden', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g);
  pasarFinal(g); responderFinal(g, 0); pasarFinal(g);               // pasa q1 y q3; contesta q2
  assert.equal(g.final.idx, 3); responderFinal(g, 0); responderFinal(g, 0);   // q4 y q5
  assert.equal(g.final.idx, 0, 'primero la q1'); assert.deepEqual(pendientesDe(g.final), [0, 2]);
  responderFinal(g, 1); assert.equal(g.final.idx, 2, 'luego la q3'); assert.equal(responderFinal(g, 1), 'fin');
});
test('E4 pasar la última pregunta y volver a la primera pendiente', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g);
  pasarFinal(g); [0, 0, 0].forEach(i => responderFinal(g, i)); assert.equal(g.final.idx, 4);   // pendiente: q1; ahora en q5
  assert.equal(pasarFinal(g), 'ok'); assert.equal(g.final.idx, 0); assert.deepEqual(pendientesDe(g.final), [0, 4]);
  responderFinal(g, 0); assert.equal(g.final.idx, 4); assert.equal(responderFinal(g, 0), 'fin');
});
test('E4 pasar sin otra pregunta a la que ir no hace nada; fuera de turno tampoco', () => {
  const g = nuevaFinal(); assert.ok(!pasarFinal(g), 'antes de empezar');
  empezarTurnoFinal(g); [0, 0, 0, 0].forEach(i => responderFinal(g, i));
  assert.equal(g.final.idx, 4); assert.ok(!pasarFinal(g), 'es la única pregunta que falta'); assert.equal(g.final.idx, 4);
  responderFinal(g, 0); assert.ok(!pasarFinal(g));
});
test('E4 "no sabe" sigue siendo definitivo (0 puntos) y no queda pendiente', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g);
  assert.equal(responderFinal(g, null), 'ok'); assert.equal(g.final.resp[0][0].puntos, 0);
  [0, 0, 0].forEach(i => responderFinal(g, i)); assert.equal(responderFinal(g, 0), 'fin', 'no vuelve a la q1');
});
test('E4 tiempo agotado con pendientes: lo pendiente y lo que falta valen 0', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g);
  pasarFinal(g); responderFinal(g, 0); pasarFinal(g);                  // pendientes q1 y q3; contestó q2
  assert.ok(terminarTurnoFinal(g)); assert.equal(g.final.fase, 'entre');
  assert.deepEqual(g.final.resp[0].map(r => r.puntos), [0, 50, 0, 0, 0]); assert.ok(g.final.resp[0].every(Boolean));
});
test('E4 jugador 2: la respuesta repetida no cuenta, ni al volver a una pregunta pasada', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g);
  [0, 1, 2, 3, 4].forEach(i => responderFinal(g, i)); empezarTurnoFinal(g);
  pasarFinal(g);                                                       // q1 pendiente (el 1 dijo la respuesta 0)
  [4, 4, 4, 0].forEach(i => responderFinal(g, i));                     // q2..q5 (el 1 dijo 1,2,3,4: ninguna se repite)
  assert.equal(g.final.idx, 0);
  assert.equal(responderFinal(g, 0), 'repetida'); assert.equal(g.final.idx, 0); assert.equal(g.final.resp[1][0], null);
  assert.equal(responderFinal(g, 2), 'fin'); assert.equal(g.final.resp[1][0].indice, 2);
});
test('E4 el turno 2 empieza limpio: sin pendientes del jugador 1', () => {
  const g = nuevaFinal(); empezarTurnoFinal(g); pasarFinal(g); terminarTurnoFinal(g); empezarTurnoFinal(g);
  assert.equal(g.final.idx, 0); assert.deepEqual(pendientesDe(g.final), []);
});

test('E4 jugadores: por defecto los dos primeros del orden (capitán primero)', () => {
  const g = nuevaPartida({ familias: [{ nombre: 'A', miembros: ['Ana', 'Beto', 'Chuy'], capitan: 2 }, 'B'] });
  iniciarFinal(g, [mkq('q')], { familia: 0 });
  assert.deepEqual(g.final.jugadores, ['Chuy', 'Ana']);
  assert.equal(nombreJugadorFinal(g.final, 0), 'Chuy');
});
test('E4 jugadores: elegir dos distintos del orden; valida posiciones y fase', () => {
  const g = finalConFam();
  assert.ok(elegirJugadoresFinal(g, [2, 1])); assert.deepEqual(g.final.jugadores, ['Chuy', 'Beto']);
  for (const mal of [[1, 1], [0, 3], [-1, 0], [0.5, 1], ['a', 1], [0], null, undefined, 'xy']) assert.ok(!elegirJugadoresFinal(g, mal), JSON.stringify(mal));
  assert.deepEqual(g.final.jugadores, ['Chuy', 'Beto'], 'una elección inválida no cambia nada');
  empezarTurnoFinal(g); assert.ok(!elegirJugadoresFinal(g, [0, 1]), 'ya empezó');
});
test('E4 jugadores: cambiar de familia reinicia a los dos primeros de la nueva', () => {
  const g = nuevaPartida({ familias: [{ nombre: 'A', miembros: ['Ana', 'Beto'] }, { nombre: 'B', miembros: ['Dani', 'Eva', 'Fer'], capitan: 1 }] });
  iniciarFinal(g, [mkq('q')], { familia: 0 }); assert.ok(elegirFamiliaFinal(g, 1));
  assert.equal(g.final.familia, 1); assert.deepEqual(g.final.jugadores, ['Eva', 'Dani']);
  assert.ok(!elegirFamiliaFinal(g, 5)); empezarTurnoFinal(g); assert.ok(!elegirFamiliaFinal(g, 0));
});
test('E4 jugadores: sin integrantes se queda "jugador 1/2"; con uno solo, el 2 es genérico', () => {
  const g = nuevaFinal(); assert.deepEqual(g.final.jugadores, [null, null]);
  assert.equal(nombreJugadorFinal(g.final, 0), 'jugador 1'); assert.equal(nombreJugadorFinal(g.final, 1), 'jugador 2');
  assert.ok(!elegirJugadoresFinal(g, [0, 1]), 'no hay a quién elegir');
  const h = finalConFam(['Solo']); assert.deepEqual(h.final.jugadores, ['Solo', null]);
  assert.equal(nombreJugadorFinal(h.final, 1), 'jugador 2'); assert.ok(!elegirJugadoresFinal(h, [0, 0]));
});
test('E4 queSigue de la ronda final usa los nombres elegidos', () => {
  const g = finalConFam(); empezarTurnoFinal(g);
  assert.match(queSigue(g, { seg: 12 }), /Ana.*12 s/); const h = nuevaFinal(); empezarTurnoFinal(h);
  assert.match(queSigue(h, {}), /jugador 1/);
});
