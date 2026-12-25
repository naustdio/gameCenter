import assert from 'node:assert/strict';
import test from 'node:test';
import { codigoSala, limpiarSala, esSalaEnLinea, crearCanalLocal, crearCanalRealtime, crearCanalPrivado, idPrivado, esIdPrivado, LARGO_LINEA } from '../sala.js';
import { barajar, ColaPreguntas } from '../cola.js';

// Canal de Supabase Realtime falso: guarda el tema y los manejadores.
function canalFalso() {
  const h = { broadcast: null, sync: null, sub: null }; const enviados = []; let presencias = {}; let tracked = null; const temas = []; let quitado = false;
  const ch = {
    on(tipo, filtro, fn) { if (tipo === 'broadcast') h.broadcast = fn; else h.sync = fn; return ch; },
    subscribe(fn) { h.sub = fn; return ch; }, send: async m => { enviados.push(m); }, track: async p => { tracked = p; },
    presenceState: () => presencias, unsubscribe() {},
  };
  return { h, enviados, temas, setPres: p => { presencias = p; h.sync?.(); }, get tracked() { return tracked; }, get quitado() { return quitado; },
    db: { channel: (tema, cfg) => { temas.push({ tema, cfg }); return ch; }, removeChannel() { quitado = true; } } };
}

test('codigoSala y limpiarSala', () => {
  const c = codigoSala(LARGO_LINEA);
  assert.equal(c.length, 6); assert.match(c, /^[A-HJ-NP-Z2-9]+$/);
  assert.equal(limpiarSala(' ab-cd '), 'ABCD');
  for (const malo of ['', 'ABC', 'AB0D', null, '../../x']) assert.equal(limpiarSala(malo), '');
  assert.ok(esSalaEnLinea('ABC234') && !esSalaEnLinea('ABCD'));
});

test('Realtime: el tema lleva el prefijo del juego (mx por defecto, cg para Caras y Gestos)', () => {
  const a = canalFalso(); crearCanalRealtime(a.db, 'ABC234'); assert.equal(a.temas[0].tema, 'mx-sala-ABC234');
  const b = canalFalso(); crearCanalRealtime(b.db, 'ABC234', { prefijo: 'cg' }); assert.equal(b.temas[0].tema, 'cg-sala-ABC234');
});

test('Realtime: envío, recepción, presencia con roles', async () => {
  const f = canalFalso(); const c = crearCanalRealtime(f.db, 'ABC234', { prefijo: 'cg' });
  c.enviar({ t: 'x' }); assert.equal(f.enviados.length, 0);
  const recibidos = [], pres = []; c.alRecibir(m => recibidos.push(m)); c.alPresencia((hay, roles) => pres.push({ hay, roles }));
  await f.h.sub('SUBSCRIBED'); assert.deepEqual(f.tracked, { rol: 'anfitrion' });
  c.enviar({ t: 'y' }); assert.deepEqual(f.enviados[0], { type: 'broadcast', event: 'm', payload: { t: 'y' } });
  f.h.broadcast({ payload: { t: 'hola' } }); assert.deepEqual(recibidos, [{ t: 'hola' }]);
  f.setPres({ a: [{ rol: 'anfitrion' }], b: [{ rol: 'publica' }] }); assert.equal(pres.at(-1).hay, true);
});

test('canal local: el nombre usa el prefijo y los canales de distinto prefijo no se mezclan', async () => {
  const a = crearCanalLocal('PRFX', { prefijo: 'cg' }), b = crearCanalLocal('PRFX', { prefijo: 'cg' }), otro = crearCanalLocal('PRFX');
  const got = [], otros = []; b.alRecibir(m => got.push(m)); otro.alRecibir(m => otros.push(m));
  try { a.enviar({ t: 'hola' }); await new Promise(r => setTimeout(r, 100)); assert.deepEqual(got, [{ t: 'hola' }]); assert.deepEqual(otros, []); }
  finally { [a, b, otro].forEach(c => c.cerrar()); }
});

test('idPrivado: largo, alfabeto url-safe y variedad; sin randomUUID', () => {
  const ids = Array.from({ length: 50 }, () => idPrivado());
  for (const id of ids) { assert.ok(id.length >= 32); assert.match(id, /^[A-Za-z0-9_-]+$/); assert.ok(esIdPrivado(id)); }
  assert.equal(new Set(ids).size, 50);
  const ru = crypto.randomUUID; Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
  try { assert.ok(esIdPrivado(idPrivado())); } finally { Object.defineProperty(crypto, 'randomUUID', { value: ru, configurable: true }); }
});

test('esIdPrivado rechaza ids cortos o con caracteres raros', () => {
  for (const malo of ['', 'abc', 'a'.repeat(19), 'a'.repeat(20) + '/', 'a'.repeat(20) + ' ', null, undefined, 42, '../'.repeat(10)]) assert.equal(esIdPrivado(malo), false);
  assert.equal(esIdPrivado('a'.repeat(20)), true);
});

test('crearCanalPrivado: valida el jugadorId', () => {
  const f = canalFalso();
  assert.throws(() => crearCanalPrivado(f.db, 'ABC234', 'corto'), /jugadorId/);
  assert.equal(f.temas.length, 0);
});

test('crearCanalPrivado (Realtime): tema aparte por jugador, no envía antes de conectar, entrega y cierra', async () => {
  const f = canalFalso(), id = idPrivado();
  const c = crearCanalPrivado(f.db, 'ABC234', id, { prefijo: 'cg' });
  assert.equal(f.temas[0].tema, `cg-priv-ABC234-${id}`); assert.equal(f.temas[0].cfg.config.broadcast.self, false);
  c.enviar({ palabra: 'x' }); assert.equal(f.enviados.length, 0);
  const rec = [], est = []; c.alRecibir(m => rec.push(m)); c.alEstado(e => est.push(e));
  await f.h.sub('SUBSCRIBED'); assert.deepEqual(est, ['conectado']);
  c.enviar({ palabra: 'x' }); assert.deepEqual(f.enviados[0], { type: 'broadcast', event: 'm', payload: { palabra: 'x' } });
  f.h.broadcast({ payload: { ok: 1 } }); assert.deepEqual(rec, [{ ok: 1 }]);
  await f.h.sub('CHANNEL_ERROR'); assert.equal(est.at(-1), 'error');
  c.cerrar(); assert.ok(f.quitado);
});

test('crearCanalPrivado (local): solo lo recibe quien tiene el mismo id', async () => {
  const id1 = idPrivado(), id2 = idPrivado();
  const a = crearCanalPrivado(null, 'PRIV', id1), b = crearCanalPrivado(null, 'PRIV', id1), otro = crearCanalPrivado(null, 'PRIV', id2);
  const got = [], otros = []; b.alRecibir(m => got.push(m)); otro.alRecibir(m => otros.push(m));
  try { a.enviar({ s: 1 }); await new Promise(r => setTimeout(r, 100)); assert.deepEqual(got, [{ s: 1 }]); assert.deepEqual(otros, []); }
  finally { [a, b, otro].forEach(c => c.cerrar()); }
});

test('cola genérica: campo clave configurable y validación opcional', async () => {
  const pool = [{ id: 'a' }, { id: 'b' }, { id: 'a' }, { id: 'c', mal: true }];
  const cola = new ColaPreguntas(pool, { campoClave: 'id', validar: q => q.mal ? ['x'] : [], rnd: () => 0 });
  assert.deepEqual(cola.pool.map(q => q.id), ['a', 'b']);
  const v = new Set(); for (let i = 0; i < 2; i++) v.add((await cola.siguiente()).id);
  assert.equal(v.size, 2);
  assert.deepEqual(barajar([1, 2, 3, 4]).sort(), [1, 2, 3, 4]);
});
