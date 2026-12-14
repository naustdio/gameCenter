export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const LOCALES = new Set(['localhost', '127.0.0.1', 'host.docker.internal']);

// https siempre; http solo hacia la propia máquina (pruebas / modelos locales). Bloquea rangos privados y metadatos de nube.
export function urlPermitida(valor: string): boolean {
  let u: URL;
  try { u = new URL(valor); } catch { return false; }
  if (u.username || u.password) return false;
  if (u.protocol === 'http:') return LOCALES.has(u.hostname);
  if (u.protocol !== 'https:') return false;
  const h = u.hostname;
  if (h === 'metadata.google.internal') return false;
  if (LOCALES.has(h)) return true;
  return !/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|127\.)/.test(h);
}

// Extrae el primer objeto JSON de la respuesta de un modelo (tolera ```json y texto alrededor).
export function extraerJson(texto: string): any {
  const limpio = texto.replace(/```(?:json)?/gi, '');
  const i = limpio.indexOf('{'), j = limpio.lastIndexOf('}');
  if (i < 0 || j <= i) throw new Error('La IA no devolvió JSON');
  return JSON.parse(limpio.slice(i, j + 1));
}

export const recortar = (t: string, n = 200) => (t.length > n ? t.slice(0, n) + '…' : t);
