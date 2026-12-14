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
