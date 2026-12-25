import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { cargarBanco, crearCola, estadoBanco, normalizarPalabra } from '../js/sources.js';

const memoria = () => { const m = new Map(); return { get: k => (m.has(k) ? m.get(k) : null), set: (k, v) => void m.set(k, v), m }; };
const ENV = { url: 'http://x', key: 'k', esquema: 'caras_y_gestos', timeoutMs: 500 };
const filaSb = (id, texto, dificultad, slug, tipo = 'general') => ({ id, texto, dificultad, tipo, emoji: null, categorias: { slug, nombre: slug.toUpperCase() } });
const respuesta = body => ({ ok: true, json: async () => body });
const fetchSb = filas => async url => (String(url).includes('categorias?') ? respuesta([{ slug: 'animales', nombre: 'Animales' }]) : respuesta(filas));
const LOCAL = { categorias: [{ slug: 'animales', nombre: 'Animales' }], palabras: [{ texto: 'Perro', categoria: 'animales', dificultad: 'facil', tipo: 'general', emoji: null }] };
const leerLocal = async () => LOCAL;

test('cargarBanco: usa Supabase (esquema caras_y_gestos), normaliza y guarda la caché', async () => {
  const almacen = memoria(); const llamadas = [];
  const f = async (url, o) => { llamadas.push([String(url), o.headers['Accept-Profile']]); return fetchSb([filaSb('1', 'Gato', 'facil', 'animales'), filaSb('2', 'Ola', 'media', 'lugares')])(url); };
  const b = await cargarBanco({ fetch: f, env: ENV, almacen, leerLocal });
  assert.deepEqual(b.map(p => [p.id, p.texto, p.categoria, p.dificultad, p.tipo]), [['1', 'Gato', 'animales', 'facil', 'general'], ['2', 'Ola', 'lugares', 'media', 'general']]);
  assert.equal(estadoBanco.origen, 'supabase');
  assert.ok(llamadas.every(([, perfil]) => perfil === 'caras_y_gestos'));
  assert.ok(llamadas.some(([u]) => u.includes('palabras?') && u.includes('estado=eq.aprobada')));
  assert.ok(almacen.m.has('cg_banco_cache'));
  assert.equal(estadoBanco.categorias.animales, 'Animales');
});

test('cargarBanco: si falla la red usa la caché y luego el JSON incluido', async () => {
  const almacen = memoria();
  const bueno = await cargarBanco({ fetch: fetchSb([filaSb('1', 'Gato', 'facil', 'animales')]), env: ENV, almacen, leerLocal });
  assert.equal(bueno.length, 1);
  const caido = async () => { throw new Error('sin red'); };
  const c = await cargarBanco({ fetch: caido, env: ENV, almacen, leerLocal });
  assert.equal(estadoBanco.origen, 'cache'); assert.equal(c[0].texto, 'Gato');
  const l = await cargarBanco({ fetch: caido, env: ENV, almacen: memoria(), leerLocal });
  assert.equal(estadoBanco.origen, 'local'); assert.equal(l[0].texto, 'Perro'); assert.ok(l[0].id);
  const vacio = await cargarBanco({ fetch: fetchSb([]), env: ENV, almacen: memoria(), leerLocal });
  assert.equal(estadoBanco.origen, 'local'); assert.equal(vacio.length, 1, 'Supabase vacío -> respaldo local');
  const sinLlave = await cargarBanco({ fetch: caido, env: { ...ENV, key: '' }, almacen: memoria(), leerLocal });
  assert.equal(estadoBanco.origen, 'local'); assert.equal(sinLlave.length, 1);
});

test('cargarBanco: caché dañada no rompe y descarta filas inválidas', async () => {
  const almacen = memoria(); almacen.set('cg_banco_cache', '{roto');
  const caido = async () => { throw new Error('x'); };
  const b = await cargarBanco({ fetch: caido, env: ENV, almacen, leerLocal: async () => ({ categorias: [], palabras: [{ texto: 'Al', categoria: 'x', dificultad: 'facil', tipo: 'general' }, { texto: '', categoria: 'x', dificultad: 'facil' }, { texto: 'Raro', categoria: 'x', dificultad: 'imposible' }, null] }) });
  assert.deepEqual(b.map(p => p.texto), ['Al']);
  assert.equal(normalizarPalabra({ texto: 'x'.repeat(61), dificultad: 'facil' }), null);
});

test('el JSON real de data/caras_y_gestos tiene la forma esperada', async () => {
  const real = JSON.parse(readFileSync(new URL('../../../../data/caras_y_gestos/palabras.json', import.meta.url), 'utf8'));
  const b = await cargarBanco({ fetch: async () => { throw new Error('x'); }, env: ENV, almacen: memoria(), leerLocal: async () => real });
  assert.ok(b.length > 100);
  assert.ok(b.some(p => p.tipo === 'cara') && b.some(p => p.tipo === 'general'));
  assert.ok(b.every(p => p.id && p.texto && p.categoria));
});

const BANCO = [
  ...['a', 'b', 'c'].map(t => ({ id: t, texto: t, dificultad: 'facil', categoria: 'animales', tipo: 'general' })),
  ...['d', 'e'].map(t => ({ id: t, texto: t, dificultad: 'media', categoria: 'lugares', tipo: 'general' })),
  { id: 'f', texto: 'f', dificultad: 'dificil', categoria: 'animales', tipo: 'general' },
  { id: 'g', texto: 'g', dificultad: 'facil', categoria: 'caras-y-emociones', tipo: 'cara', emoji: '😮' },
];
const todas = async cola => { const v = []; for (let p = await cola.siguiente(); p && v.length < 50; p = await cola.siguiente()) { v.push(p); if (v.length >= cola.total) break; } return v; };

test('crearCola: solo tipo general, sin repetir y con {id,texto,dificultad,categoria}', async () => {
  const cola = crearCola(BANCO, { niveles: ['facil', 'media', 'dificil'], categorias: [] }, { storage: null });
  assert.equal(cola.total, 6);
  const v = await todas(cola);
  assert.equal(new Set(v.map(p => p.texto)).size, 6, 'sin repetidos en un ciclo');
  assert.ok(!v.some(p => p.id === 'g'), 'las caras no entran');
  assert.deepEqual(Object.keys(v[0]).sort(), ['categoria', 'dificultad', 'id', 'texto']);
});

test('crearCola: filtra por niveles y categorías (vacío = todas)', async () => {
  const faciles = await todas(crearCola(BANCO, { niveles: ['facil'], categorias: [] }, { storage: null }));
  assert.deepEqual(faciles.map(p => p.texto).sort(), ['a', 'b', 'c']);
  const lugares = await todas(crearCola(BANCO, { niveles: ['facil', 'media', 'dificil'], categorias: ['lugares'] }, { storage: null }));
  assert.deepEqual(lugares.map(p => p.texto).sort(), ['d', 'e']);
  const mezcla = crearCola(BANCO, { niveles: ['facil', 'dificil'], categorias: ['animales'] }, { storage: null });
  assert.equal(mezcla.total, 4);
  const vacia = crearCola(BANCO, { niveles: ['media'], categorias: ['animales'] }, { storage: null });
  assert.equal(vacia.total, 0); assert.equal(await vacia.siguiente(), null);
});

test('crearCola: al agotarse reinicia sin repetir la última y persiste lo jugado', async () => {
  const cola = crearCola(BANCO, { niveles: ['media'], categorias: [] }, { storage: null });
  const [x, y, z] = [await cola.siguiente(), await cola.siguiente(), await cola.siguiente()];
  assert.notEqual(x.texto, y.texto); assert.notEqual(y.texto, z.texto);
  const st = memoria();
  const c1 = crearCola(BANCO, { niveles: ['facil'], categorias: [] }, { storage: st });
  const p1 = await c1.siguiente();
  assert.ok(st.m.has('cg_jugadas'));
  const c2 = crearCola(BANCO, { niveles: ['facil'], categorias: [] }, { storage: st });
  assert.equal(c2.pendientes(), 2);
  const p2 = await c2.siguiente(); assert.notEqual(p2.texto, p1.texto);
});

test('E3 crearCola de caras: solo tipo cara con su emoji, ignora categorías y recuerda lo jugado aparte', async () => {
  const st = memoria();
  const cola = crearCola(BANCO, { niveles: ['facil', 'media', 'dificil'], categorias: ['lugares'] }, { storage: st, tipo: 'cara' });
  assert.equal(cola.total, 1);
  assert.deepEqual(await cola.siguiente(), { id: 'g', texto: 'g', dificultad: 'facil', categoria: 'caras-y-emociones', emoji: '😮' });
  assert.ok(st.m.has('cg_jugadas_cara') && !st.m.has('cg_jugadas'));
  assert.equal(crearCola(BANCO, { niveles: ['media'], categorias: [] }, { storage: null, tipo: 'cara' }).total, 0);
});
