// Pruebas de la lógica pura de la función `ia` (Node ejecuta los .ts directamente).
import assert from 'node:assert/strict';
import test from 'node:test';
import { urlPermitida, extraerJson } from '../supabase/functions/ia/util.ts';
import { validar, parsear } from '../supabase/functions/ia/juegos/cien_mexicanos.ts';

const slugs = new Set(['comida', 'cultura-general']);
const ok = (extra = {}) => ({
  titulo: 'Nombra algo que se come en una posada', tematica: 'comida', confianza: 'alta', nota: '', fuentes: ['https://a.mx/x'],
  respuestas: [{ texto: 'Tamales', puntos: 40 }, { texto: 'Ponche', puntos: 25 }, { texto: 'Buñuelos', puntos: 15 }, { texto: 'Pozole', puntos: 10 }, { texto: 'Tacos', puntos: 5 }], ...extra,
});
const permitidas = new Set(['https://a.mx/x']);

test('urlPermitida', () => {
  assert.ok(urlPermitida('https://api.openai.com/v1'));
  assert.ok(urlPermitida('https://opencode.ai/zen/go/v1'));
  assert.ok(urlPermitida('http://host.docker.internal:55999/v1'));
  assert.ok(!urlPermitida('http://api.openai.com/v1'));
  assert.ok(!urlPermitida('https://169.254.169.254/latest'));
  assert.ok(!urlPermitida('https://10.0.0.5/v1'));
  assert.ok(!urlPermitida('https://usuario:clave@api.openai.com'));
  assert.ok(!urlPermitida('file:///etc/passwd'));
});
test('extraerJson tolera cercas y texto', () => {
  assert.deepEqual(extraerJson('Claro:\n```json\n{"a":1}\n```\nlisto'), { a: 1 });
  assert.throws(() => extraerJson('sin json'));
  assert.equal(parsear('{"preguntas":[1,2]}').length, 2);
});
test('validar acepta una pregunta correcta con fuentes entregadas', () => {
  const r = validar(ok(), permitidas, slugs); assert.ok(r.ok); assert.equal(r.q.confianza, 'alta');
});
test('validar rechaza fuentes inventadas y exige citar', () => {
  assert.equal(validar(ok({ fuentes: ['https://inventada.mx'] }), permitidas, slugs).ok, false);
  assert.equal(validar(ok({ fuentes: [] }), permitidas, slugs).ok, false);
});
test('sin búsqueda: no cita fuentes y la confianza baja a "baja"', () => {
  assert.equal(validar(ok(), null, slugs).ok, false);
  const r = validar(ok({ fuentes: [] }), null, slugs); assert.ok(r.ok); assert.equal(r.q.confianza, 'baja');
});
test('validar rechaza formato malo', () => {
  const casos = [
    ok({ respuestas: ok().respuestas.slice(0, 4) }),
    ok({ respuestas: ok().respuestas.map((r, i) => i === 1 ? { ...r, texto: 'tamales' } : r) }),          // repetida
    ok({ respuestas: ok().respuestas.map((r, i) => i === 4 ? { ...r, puntos: 30 } : r) }),                // desordenada
    ok({ respuestas: ok().respuestas.map((r, i) => i === 0 ? { ...r, puntos: 80 } : r) }),                // suma >100 y >60
    ok({ respuestas: ok().respuestas.map((r, i) => i === 0 ? { ...r, texto: 'x'.repeat(41) } : r) }),
    ok({ titulo: 'hey' }),
  ];
  for (const c of casos) assert.equal(validar(c, permitidas, slugs).ok, false);
});
test('temática desconocida cae en cultura-general', () => {
  const r = validar(ok({ tematica: 'inventada' }), permitidas, slugs); assert.ok(r.ok); assert.equal(r.q.tematica, 'cultura-general');
});
import { systemVerificador } from '../supabase/functions/ia/juegos/cien_mexicanos.ts';
test('el verificador sin fuentes no descarta por falta de fuentes', () => {
  assert.match(systemVerificador(false), /NO descartes por falta de fuentes/);
  assert.doesNotMatch(systemVerificador(false), /no se apoyen en las fuentes/);
  assert.match(systemVerificador(true), /no se apoyen en las fuentes/);
});

// --- Caras y Gestos (módulo nuevo) ---
import * as cg from '../supabase/functions/ia/juegos/caras_y_gestos.ts';
import { juegos } from '../supabase/functions/ia/juegos/mod.ts';

const slugsCg = new Set(['animales', 'acciones', 'caras-y-emociones']);
const palabra = (extra = {}) => ({ texto: 'Pulpo', categoria: 'animales', dificultad: 'media', tipo: 'general', emoji: null, confianza: 'alta', nota: '', fuentes: [], ...extra });
const cara = (extra = {}) => ({ texto: 'Sorprendido', categoria: 'caras-y-emociones', dificultad: 'facil', tipo: 'cara', emoji: '😮', confianza: 'alta', nota: '', fuentes: [], ...extra });

test('registro: cada juego cumple el contrato común del módulo', () => {
  assert.deepEqual(Object.keys(juegos).sort(), ['caras_y_gestos', 'cien_mexicanos']);
  for (const [nombre, m] of Object.entries(juegos))
    for (const f of ['consultas', 'contexto', 'prompt', 'parsear', 'validar', 'systemVerificador', 'promptVerificacion', 'guardar', 'resumen', 'etiqueta'])
      assert.equal(typeof m[f], 'function', `${nombre}.${f}`);
  assert.equal(juegos.caras_y_gestos.esquema, 'caras_y_gestos');
  assert.equal(juegos.cien_mexicanos.esquema, 'cien_mexicanos');
});
test('cien_mexicanos: resumen y etiqueta conservan lo que ya devolvía `generar`', () => {
  const q = { id: 'x', titulo: 'Nombra algo', tematica: 'comida', respuestas: [{ texto: 'a', puntos: 1 }], fuentes: ['u'], confianza: 'alta', nota: '' };
  assert.deepEqual(juegos.cien_mexicanos.resumen(q), { id: 'x', titulo: 'Nombra algo', tematica: 'comida', respuestas: q.respuestas });
  assert.equal(juegos.cien_mexicanos.etiqueta(q), 'Nombra algo');
});
test('caras_y_gestos: parsear exige la lista de palabras', () => {
  assert.equal(cg.parsear('```json\n{"palabras":[{},{}]}\n```').length, 2);
  assert.throws(() => cg.parsear('{"preguntas":[]}'));
});
test('caras_y_gestos: validar acepta una palabra y una cara correctas', () => {
  const a = cg.validar(palabra(), null, slugsCg); assert.ok(a.ok); assert.equal(a.q.tipo, 'general'); assert.equal(a.q.emoji, null); assert.equal(a.q.confianza, 'baja');
  const b = cg.validar(cara(), null, slugsCg); assert.ok(b.ok); assert.equal(b.q.emoji, '😮'); assert.equal(b.q.categoria, 'caras-y-emociones');
});
test('caras_y_gestos: validar rechaza formato malo', () => {
  const casos = [
    palabra({ texto: 'a' }), palabra({ texto: 'x'.repeat(61) }), palabra({ texto: '' }), palabra({ texto: 'Dos\nlíneas' }),
    palabra({ dificultad: 'imposible' }), palabra({ tipo: 'sonido' }), palabra({ categoria: 'inventada' }),
    cara({ emoji: null }), cara({ emoji: 'feliz' }), cara({ emoji: '😀'.repeat(9) }),
  ];
  for (const c of casos) assert.equal(cg.validar(c, null, slugsCg).ok, false, JSON.stringify(c));
});
test('caras_y_gestos: una palabra general no conserva el emoji y una cara cae en su categoría', () => {
  assert.equal(cg.validar(palabra({ emoji: '😀' }), null, slugsCg).q.emoji, null);
  assert.equal(cg.validar(cara({ categoria: 'animales' }), null, slugsCg).q.categoria, 'caras-y-emociones');
});
test('caras_y_gestos: las fuentes se tratan igual que en 100 Mexicanos', () => {
  const permitidas = new Set(['https://a.mx/x']);
  assert.equal(cg.validar(palabra({ fuentes: ['https://inventada.mx'] }), permitidas, slugsCg).ok, false);
  assert.equal(cg.validar(palabra({ fuentes: [] }), permitidas, slugsCg).ok, false);
  const r = cg.validar(palabra({ fuentes: ['https://a.mx/x'] }), permitidas, slugsCg); assert.ok(r.ok); assert.equal(r.q.confianza, 'alta');
  assert.equal(cg.validar(palabra({ fuentes: ['https://a.mx/x'] }), null, slugsCg).ok, false);
});
test('caras_y_gestos: prompt y verificador mencionan lo esencial', () => {
  const p = cg.prompt({ n: 4, tematicas: ['animales'], fuentes: [], existentes: ['Pulpo'], slugs: ['animales'], opciones: { dificultad: 'dificil', tipo: 'cara' } });
  assert.match(p, /Genera 4/); assert.match(p, /animales/); assert.match(p, /Pulpo/); assert.match(p, /dificil/); assert.match(p, /cara/);
  assert.match(cg.systemVerificador(false), /NO descartes por falta de fuentes/);
  assert.match(cg.systemVerificador(true), /no se apoyen en las fuentes/);
  assert.match(cg.promptVerificacion([cg.validar(cara(), null, slugsCg).q], []), /Sorprendido/);
});
test('caras_y_gestos: resumen y etiqueta', () => {
  const q = { ...cg.validar(cara(), null, slugsCg).q, id: 'z' };
  assert.deepEqual(cg.resumen(q), { id: 'z', texto: 'Sorprendido', categoria: 'caras-y-emociones', dificultad: 'facil', tipo: 'cara', emoji: '😮' });
  assert.equal(cg.etiqueta(q), 'Sorprendido'); assert.equal(cg.etiqueta({}), '?');
});
