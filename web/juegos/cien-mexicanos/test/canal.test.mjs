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
