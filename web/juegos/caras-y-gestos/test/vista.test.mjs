import assert from 'node:assert/strict';
import test from 'node:test';
import { nuevaPartida, iniciarPartida, empezarTurno, siguientePalabra, acertar, saltar, cerrarTurno, pasoActual, queSigue, resumenTurno, abrirRebote, siguienteTurno } from '../js/engine.js';
import { instantaneaPublica } from '../js/canal.js';
import { motorPublico, claseLargo, PASOS } from '../js/vista.js';

const P = (id, texto, dificultad = 'media') => ({ id, texto, dificultad, categoria: 'animales' });
const nueva = ({ entreTurnos = 'auto', rondas = 1 } = {}) => nuevaPartida({ equipos: [{ nombre: 'Pumas', miembros: [{ nombre: 'Ana' }, { nombre: 'Beto' }] }, { nombre: 'Tigres' }], rondas, entreTurnos, entreSeg: 5 });

// La TV y los celulares arman su "qué sigue" con la instantánea pública: debe decir lo mismo que el anfitrión con el motor completo.
function igual(g, extra = {}) {
  const gp = motorPublico(instantaneaPublica(g).g);
  assert.equal(pasoActual(gp, extra), pasoActual(g, extra), 'paso');
  assert.equal(queSigue(gp, extra), queSigue(g, extra), 'qué sigue');
}

test('motorPublico: pasos y "qué sigue" iguales a los del anfitrión en cada momento de la partida', () => {
  const g = nueva();
  igual(g, { registro: true }); igual(g);
  iniciarPartida(g); igual(g);
  empezarTurno(g, P('a', 'Gato')); igual(g, { seg: 42 }); igual(g);
  acertar(g, 'a', 3); siguientePalabra(g, P('b', 'Perro')); saltar(g, 'b'); siguientePalabra(g, P('c', 'Pez')); igual(g, { seg: 10 });
  cerrarTurno(g); igual(g); igual(g, { seg: 3 });
  const m = nueva({ entreTurnos: 'manual' }); iniciarPartida(m); empezarTurno(m, P('a', 'Gato')); cerrarTurno(m); igual(m);
});

test('motorPublico: el último turno avisa que la partida termina y el final marca el paso Final', () => {
  const g = nueva(); iniciarPartida(g);
  g.turnoNum = 2; empezarTurno(g, P('a', 'Gato')); cerrarTurno(g);
  assert.ok(queSigue(motorPublico(instantaneaPublica(g).g)).includes('la partida termina'));
  g.fase = 'final';
  assert.equal(pasoActual(motorPublico(instantaneaPublica(g).g)), 'final');
  assert.ok(PASOS.some(p => p[0] === 'final'));
});

test('motorPublico no trae la palabra en juego ni identificadores de jugadores', () => {
  const g = nueva(); iniciarPartida(g); empezarTurno(g, P('a', 'Secreto-xyz'));
  const s = JSON.stringify(motorPublico(instantaneaPublica(g).g));
  assert.ok(!s.includes('Secreto-xyz') && !s.includes('jugadorId'));
  assert.equal(resumenTurno(g).palabras.length, 0);
});

test('claseLargo reparte las palabras en tres tamaños', () => {
  assert.equal(claseLargo('Gato'), '');
  assert.equal(claseLargo('Pintar una pared blanca'), 'largo');
  assert.equal(claseLargo('Del plato a la boca se cae la sopa y el caldo'), 'muy-largo');
});

test('E3 motorPublico: "qué sigue" igual en modo palabra, rebote, puntos y desempate', () => {
  const g = nuevaPartida({ equipos: [{ nombre: 'Pumas', miembros: [{ nombre: 'Ana' }] }, { nombre: 'Tigres' }], modo: 'palabra', rebote: true, finPor: 'puntos', meta: 2 });
  iniciarPartida(g); igual(g);
  empezarTurno(g, P('a', 'Gato')); igual(g, { seg: 30 });
  abrirRebote(g); igual(g, { seg: 7 }); igual(g);
  acertar(g, 'a', 1); cerrarTurno(g); igual(g);
  siguienteTurno(g); empezarTurno(g, P('b', 'Perro')); acertar(g, 'b', 1); cerrarTurno(g); igual(g);
  g.desempate = true; igual(g);
});

test('E3 motorPublico no revela la palabra en rebote', () => {
  const g = nuevaPartida({ equipos: [{ nombre: 'Pumas' }, { nombre: 'Tigres' }], rebote: true });
  iniciarPartida(g); empezarTurno(g, P('a', 'Secreto-rebote')); abrirRebote(g);
  assert.ok(!JSON.stringify(motorPublico(instantaneaPublica(g).g)).includes('Secreto-rebote'));
});

test('E3 detalleResumen y textoPalabra', async () => {
  const { detalleResumen, textoPalabra } = await import('../js/vista.js');
  assert.equal(detalleResumen({ aciertos: 2, saltadas: 1, perdidas: 0, robo: 0 }), '2 aciertos · 1 saltada · 0 perdidas');
  assert.equal(detalleResumen({ aciertos: 0, saltadas: 0, perdidas: 0, robo: 1, roboEquipoNombre: 'Tigres' }), '0 aciertos · 0 saltadas · 0 perdidas · Tigres robó 1 punto');
  assert.equal(textoPalabra({ texto: 'Feliz', emoji: '😀' }), '😀 Feliz');
  assert.equal(textoPalabra({ texto: 'Gato', emoji: null }), 'Gato');
});

test('E3 textoRonda: por rondas, por puntos y desempate', async () => {
  const { textoRonda } = await import('../js/vista.js');
  const g = nueva({ rondas: 2 }); iniciarPartida(g);
  assert.equal(textoRonda(g), 'Ronda 1 de 2 · Turno 1 de 4');
  assert.equal(textoRonda(motorPublico(instantaneaPublica(g).g)), 'Ronda 1 de 2 · Turno 1 de 4');
  const p = nuevaPartida({ equipos: ['A', 'B'], finPor: 'puntos', meta: 25 }); iniciarPartida(p);
  assert.equal(textoRonda(p), 'Ronda 1 · Meta 25 puntos · Turno 1');
  p.desempate = true; assert.equal(textoRonda(motorPublico(instantaneaPublica(p).g)), 'Desempate · Ronda 1 · Meta 25 puntos · Turno 1');
});
