import assert from 'node:assert/strict';
import test from 'node:test';
import { codigoSala, limpiarSala, esSalaEnLinea, crearCanalRealtime, LARGO_LINEA } from '../js/channel.js';

test('codigoSala: largo, alfabeto legible y variedad', () => {
  const c = codigoSala(LARGO_LINEA);
  assert.equal(c.length, 6); assert.match(c, /^[A-HJ-NP-Z2-9]+$/);
  assert.ok(new Set(Array.from({ length: 50 }, () => codigoSala(6))).size > 45);
});
test('limpiarSala acepta códigos válidos y rechaza el resto', () => {
  assert.equal(limpiarSala(' ab-cd '), 'ABCD');
  assert.equal(limpiarSala('abc234'), 'ABC234');
  for (const malo of ['', 'ABC', 'ABCDE', 'ABCDEFG', 'AB0D', 'ABOD1I', null, undefined, '<script>', '../../x']) assert.equal(limpiarSala(malo), '');
  assert.ok(esSalaEnLinea('ABC234') && !esSalaEnLinea('ABCD'));
});

// Canal de Supabase Realtime falso para probar la lógica de presencia y envío.
function canalFalso() {
  const h = { broadcast: null, sync: null, sub: null }; const enviados = []; let presencias = {}; let tracked = null;
  const ch = {
    on(tipo, filtro, fn) { if (tipo === 'broadcast') h.broadcast = fn; else h.sync = fn; return ch; },
    subscribe(fn) { h.sub = fn; return ch; }, send: async m => { enviados.push(m); }, track: async p => { tracked = p; },
    presenceState: () => presencias, unsubscribe() {},
  };
  return { ch, h, enviados, setPres: p => { presencias = p; h.sync?.(); }, get tracked() { return tracked; }, db: { channel: () => ch, removeChannel() {} } };
}
test('canal Realtime: no envía antes de conectar, entrega mensajes y detecta la pantalla pública', async () => {
  const f = canalFalso(); const c = crearCanalRealtime(f.db, 'ABC234');
  c.enviar({ t: 'x' }); assert.equal(f.enviados.length, 0, 'antes de SUBSCRIBED no se envía');
  const estados = [], recibidos = [], pres = [];
  c.alEstado(e => estados.push(e)); c.alRecibir(m => recibidos.push(m)); c.alPresencia(v => pres.push(v));
  await f.h.sub('SUBSCRIBED'); assert.deepEqual(estados, ['conectado']);
  c.enviar({ t: 'estado' }); assert.deepEqual(f.enviados[0], { type: 'broadcast', event: 'm', payload: { t: 'estado' } });
  f.h.broadcast({ payload: { t: 'hola' } }); assert.deepEqual(recibidos, [{ t: 'hola' }]);
  f.setPres({ a: [{ rol: 'anfitrion' }] }); assert.equal(pres.at(-1), false);
  f.setPres({ a: [{ rol: 'anfitrion' }], b: [{ rol: 'publica' }] }); assert.equal(pres.at(-1), true);
  f.setPres({ a: [{ rol: 'anfitrion' }] }); assert.equal(pres.at(-1), false);
  await f.h.sub('CHANNEL_ERROR'); assert.equal(estados.at(-1), 'error');
  c.enviar({ t: 'y' }); assert.equal(f.enviados.length, 1, 'con error no se envía');
});
test('canal Realtime: la pantalla pública se registra al conectar', async () => {
  const f = canalFalso(); const c = crearCanalRealtime(f.db, 'ABC234');
  c.anunciarPublica(); assert.equal(f.tracked, null);
  await f.h.sub('SUBSCRIBED'); assert.deepEqual(f.tracked, { rol: 'publica' });
});
test('canal Realtime: el anfitrión también se registra (si no, Realtime no le avisa de quién entra)', async () => {
  const f = canalFalso(); crearCanalRealtime(f.db, 'ABC234');
  await f.h.sub('SUBSCRIBED'); assert.deepEqual(f.tracked, { rol: 'anfitrion' });
});

test('canal Realtime: la presencia entrega los roles (zumbadores de celular)', async () => {
  const f = canalFalso(); const c = crearCanalRealtime(f.db, 'ABC234');
  let ultimo = null; c.alPresencia((hay, roles) => { ultimo = { hay, roles }; });
  await f.h.sub('SUBSCRIBED');
  f.setPres({ a: [{ rol: 'anfitrion' }], b: [{ rol: 'zumbador-0' }], d: [{ rol: 'zumbador-1' }] });
  assert.equal(ultimo.hay, false); assert.deepEqual(ultimo.roles.sort(), ['anfitrion', 'zumbador-0', 'zumbador-1']);
  f.setPres({ a: [{ rol: 'anfitrion' }], b: [{ rol: 'zumbador-0' }], p: [{ rol: 'publica' }] });
  assert.equal(ultimo.hay, true);
  const z = canalFalso(); const cz = crearCanalRealtime(z.db, 'ABC234'); cz.anunciar('zumbador-1');
  await z.h.sub('SUBSCRIBED'); assert.deepEqual(z.tracked, { rol: 'zumbador-1' });
});

test('canal local: roles y un anfitrión nuevo descubre a los ya conectados', async () => {
  const { crearCanalLocal } = await import('../js/channel.js');
  const tv = crearCanalLocal('TEST'), cel = crearCanalLocal('TEST'), host = crearCanalLocal('TEST');
  try {
    tv.anunciar('publica'); cel.anunciar('zumbador-0');
    const vistas = []; host.alPresencia((hay, roles) => vistas.push({ hay, roles: roles.sort() }));
    await new Promise(r => setTimeout(r, 150));
    const fin = vistas.at(-1);
    assert.equal(fin.hay, true); assert.deepEqual(fin.roles, ['publica', 'zumbador-0']);
  } finally { [tv, cel, host].forEach(c => c.cerrar()); }
});

// E3: la instantánea pública del juego guiado
import { nuevaPartida as nuevaE3, iniciarRonda as rondaE3, acertar as acertarE3, fallar as fallarE3 } from '../js/engine.js';
import { instantaneaPublica as snapE3 } from '../js/channel.js';
const partidaE3 = () => rondaE3(nuevaE3({ familias: [{ nombre: 'Los Reyes', miembros: [{ nombre: 'Ana' }, { nombre: 'Beto' }] }, { nombre: 'Los Pumas', miembros: [{ nombre: 'Luis' }] }] }),
  { titulo: 'q', categoria: 'x', respuestas: [0, 1, 2].map(i => ({ texto: 'secreta' + i, puntos: 30 - i * 10 })) });

test('instantánea pública: jugador en turno, siguiente y turnoJ, sin revelar respuestas ocultas', () => {
  const g = partidaE3(); acertarE3(g, 0);
  const s = snapE3(g, { verPregunta: true }).g, j = JSON.stringify(s);
  assert.deepEqual(s.turnoJ, { equipo: 0, pos: 1 });
  assert.deepEqual([s.jugador.equipo, s.jugador.familia, s.jugador.jugador, s.jugador.robo, s.jugador.siguiente?.jugador], [0, 'Los Reyes', 'Beto', false, 'Ana']);
  assert.equal(s.roboJ, null); assert.equal(s.resumen, null);
  assert.ok(j.includes('secreta0') && !j.includes('secreta1') && !j.includes('secreta2'));
});
test('instantánea pública: en el robo muestra a quien roba y al cerrar trae el resumen', () => {
  const g = partidaE3(); fallarE3(g); fallarE3(g); fallarE3(g);
  let s = snapE3(g, {}).g;
  assert.deepEqual(s.roboJ, { equipo: 1, pos: 0 }); assert.deepEqual([s.jugador.jugador, s.jugador.robo, s.jugador.equipo], ['Luis', true, 1]);
  acertarE3(g, 1);
  s = snapE3(g, {}).g;
  assert.equal(s.jugador, null); assert.equal(s.resumen.texto, 'Los Pumas suman 20 puntos'); assert.equal(s.resumen.motivo, 'robo');
  assert.deepEqual(s.resumen.marcador.map(m => m.puntos), [0, 20]);
});
test('instantánea pública: sin pregunta o sin integrantes no rompe', () => {
  const s = snapE3(nuevaE3({ familias: ['A', 'B'] }), {}).g;
  assert.equal(s.jugador, null); assert.equal(s.resumen, null); assert.equal(s.turnoJ, null);
});

// ---------- E4: la TV ve nombres y preguntas pasadas, nunca respuestas ocultas ----------
import { nuevaPartida as np4, iniciarFinal as if4, empezarTurnoFinal as et4, responderFinal as rf4, pasarFinal as pf4 } from '../js/engine.js';
import { instantaneaPublica as snap4 } from '../js/channel.js';
import { queSigue as qs4 } from '../js/engine.js';

test('E4 instantánea: nombres de los jugadores y preguntas pendientes del que juega', () => {
  const q = i => ({ titulo: 't' + i, categoria: 'x', respuestas: [0, 1, 2, 3, 4].map(k => ({ texto: 'r' + k, puntos: 50 - k * 5 })) });
  const g = np4({ familias: [{ nombre: 'A', miembros: ['Ana', 'Beto'] }, 'B'] });
  if4(g, [1, 2, 3, 4, 5].map(q), { familia: 0 });
  assert.deepEqual(snap4(g, {}).g.final.nombres, ['Ana', 'Beto']); assert.deepEqual(snap4(g, {}).g.final.pendientes, []);
  et4(g); pf4(g); rf4(g, 0); pf4(g);
  const f = snap4(g, {}).g.final;
  assert.deepEqual(f.pendientes, [0, 2]); assert.equal(f.idx, 3); assert.equal(f.fase, 'j1');
  assert.equal(f.columnas[0][0], null, 'una pasada no muestra respuesta');
  assert.match(qs4(snap4(g, {}).g, { seg: 7 }), /Responde Ana: le quedan 7 s/, 'la TV arma "qué sigue" con los nombres de la instantánea');
  const nom = nuevaSin(); assert.deepEqual(nom.nombres, [null, null]);
  function nuevaSin() { const h = np4({ familias: ['A', 'B'] }); if4(h, [q(1)], {}); return snap4(h, {}).g.final; }
});
