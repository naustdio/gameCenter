// Banco de palabras: Supabase (aprobadas) -> última copia guardada -> JSON incluido. Más la cola sin repetición.
import { ENV as ENV_BASE } from './env.js';
import { store } from '../../../shared/almacen.js';
import { ColaPreguntas } from '../../../shared/cola.js';
import { NIVELES } from './engine.js';

export { store };

const CLAVE_CACHE = 'cg_banco_cache', CLAVE_JUGADAS = 'cg_jugadas';
// JSON de respaldo servido junto al sitio (el original vive en data/caras_y_gestos/palabras.json, fuera de web/).
export const URL_RESPALDO = new URL('../data/palabras.json', import.meta.url);
export const estadoBanco = { origen: 'local', categorias: {} };   // origen: 'supabase' | 'cache' | 'local'

// Palabra válida con la forma {id,texto,dificultad,categoria(slug),tipo,emoji}; null si no sirve.
export function normalizarPalabra(p, i = 0) {
  const texto = typeof p?.texto === 'string' ? p.texto.trim() : '';
  if (texto.length < 2 || texto.length > 60 || !NIVELES.includes(p.dificultad)) return null;
  return {
    id: String(p.id ?? `local-${i}`), texto, dificultad: p.dificultad, categoria: String(p.categoria ?? p.categorias?.slug ?? ''),
    tipo: p.tipo === 'cara' ? 'cara' : 'general', emoji: p.emoji ?? null,
  };
}
const limpiar = lista => (Array.isArray(lista) ? lista : []).map(normalizarPalabra).filter(Boolean);

async function rest(ruta, { fetch: f, env }) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), env.timeoutMs ?? 4000);
  try {
    const res = await f(`${env.url}/rest/v1/${ruta}`, {
      signal: ctl.signal,
      headers: { apikey: env.key, Authorization: `Bearer ${env.key}`, 'Accept-Profile': env.esquema },
    });
    if (!res.ok) throw new Error('Supabase ' + res.status);
    return await res.json();
  } finally { clearTimeout(t); }
}

async function bancoSupabase(deps) {
  const [filas, categorias] = await Promise.all([
    rest('palabras?select=id,texto,dificultad,tipo,emoji,categorias(slug,nombre)&estado=eq.aprobada&limit=2000', deps),
    rest('categorias?select=slug,nombre&order=nombre', deps),
  ]);
  return { palabras: limpiar(filas), categorias: Object.fromEntries(categorias.map(c => [c.slug, c.nombre])) };
}

async function leerRespaldo() {
  const res = await fetch(URL_RESPALDO);
  if (!res.ok) throw new Error('No se pudo cargar el banco');
  return await res.json();
}

/**
 * Orden: Supabase -> última copia guardada -> JSON incluido en la app.
 * Las dependencias se pueden inyectar (pruebas): { fetch, env, almacen, leerLocal }.
 * Devuelve la lista de palabras {id,texto,dificultad,categoria,tipo,emoji}; `estadoBanco` dice el origen y los nombres de categorías.
 */
export async function cargarBanco({ fetch: f = globalThis.fetch, env = ENV_BASE, almacen = store, leerLocal = leerRespaldo } = {}) {
  if (env.key) {
    try {
      const b = await bancoSupabase({ fetch: f, env });
      if (b.palabras.length) {
        estadoBanco.origen = 'supabase'; estadoBanco.categorias = b.categorias;
        almacen.set(CLAVE_CACHE, JSON.stringify(b));
        return b.palabras;
      }
    } catch {
      try {
        const c = JSON.parse(almacen.get(CLAVE_CACHE) || 'null');
        const palabras = limpiar(c?.palabras);
        if (palabras.length) { estadoBanco.origen = 'cache'; estadoBanco.categorias = c.categorias ?? {}; return palabras; }
      } catch { /* caché dañada */ }
    }
  }
  const l = await leerLocal();
  estadoBanco.origen = 'local';
  estadoBanco.categorias = Object.fromEntries((l.categorias ?? []).map(c => [c.slug, c.nombre]));
  return limpiar(l.palabras);
}

/**
 * Cola sin repetición de palabras del `tipo` pedido ('general' o 'cara'), filtrada por niveles y categorías (vacío = todas;
 * las caras ignoran las categorías). `siguiente()` es asíncrona y devuelve {id,texto,dificultad,categoria} (más `emoji` en las caras)
 * o null si el filtro no deja palabras. Lo ya jugado se recuerda en `storage` (cg_jugadas / cg_jugadas_cara) para no repetir entre partidas.
 */
export function crearCola(banco, config = {}, { storage = store, rnd = Math.random, tipo = 'general' } = {}) {
  const niveles = Array.isArray(config.niveles) && config.niveles.length ? config.niveles : NIVELES;
  const cats = tipo === 'cara' || !Array.isArray(config.categorias) ? [] : config.categorias;
  const pool = (banco ?? []).filter(p => p.tipo === tipo && niveles.includes(p.dificultad) && (!cats.length || cats.includes(p.categoria)))
    .map(p => ({ id: p.id, texto: p.texto, dificultad: p.dificultad, categoria: p.categoria, ...(tipo === 'cara' ? { emoji: p.emoji } : {}) }));
  const cola = new ColaPreguntas(pool, { storage, clave: tipo === 'cara' ? `${CLAVE_JUGADAS}_cara` : CLAVE_JUGADAS, rnd, campoClave: 'texto' });
  return {
    get total() { return cola.pool.length; },
    pendientes: () => cola.pendientes().length,
    siguiente: () => cola.siguiente(),
  };
}
