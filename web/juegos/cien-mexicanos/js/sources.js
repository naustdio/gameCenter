import { validarPregunta } from './questions.js';
import { ENV } from './env.js';

const CLAVE_CUSTOM = 'mx_preguntas_custom';

export const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado */ } },
};

const CLAVE_CACHE = 'mx_banco_cache';
export const estadoBanco = { origen: 'local', tematicas: {} };   // origen: 'supabase' | 'cache' | 'local'

async function rest(ruta) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ENV.timeoutMs);
  try {
    const res = await fetch(`${ENV.url}/rest/v1/${ruta}`, {
      signal: ctl.signal,
      headers: { apikey: ENV.key, Authorization: `Bearer ${ENV.key}`, 'Accept-Profile': ENV.esquema },
    });
    if (!res.ok) throw new Error('Supabase ' + res.status);
    return await res.json();
  } finally { clearTimeout(t); }
}

// Banco aprobado desde Supabase, con sus temáticas.
async function bancoSupabase() {
  const [filas, tematicas] = await Promise.all([
    rest('preguntas?select=titulo,respuestas(orden,texto,puntos),pregunta_tematica(tematicas(slug))&estado=eq.aprobada&limit=1000'),
    rest('tematicas?select=slug,nombre&order=nombre'),
  ]);
  const preguntas = filas.map(f => {
    const slugs = f.pregunta_tematica.map(t => t.tematicas.slug);
    return {
      titulo: f.titulo, categoria: slugs[0] || 'cultura-general', tematicas: slugs,
      respuestas: [...f.respuestas].sort((a, b) => a.orden - b.orden).map(r => ({ texto: r.texto, puntos: r.puntos })),
    };
  });
  return { preguntas, tematicas: Object.fromEntries(tematicas.map(t => [t.slug, t.nombre])) };
}

async function bancoLocal() {
  const res = await fetch('data/preguntas.json');
  if (!res.ok) throw new Error('No se pudo cargar el banco');
  return await res.json();
}

// Orden: Supabase → última copia guardada → JSON incluido en la app.
export async function cargarBanco() {
  let preguntas = null;
  if (ENV.key) {
    try {
      const b = await bancoSupabase();
      if (b.preguntas.length) {
        preguntas = b.preguntas; estadoBanco.origen = 'supabase'; estadoBanco.tematicas = b.tematicas;
        store.set(CLAVE_CACHE, JSON.stringify(b));
      }
    } catch {
      try {
        const c = JSON.parse(store.get(CLAVE_CACHE) || 'null');
        if (c?.preguntas?.length) { preguntas = c.preguntas; estadoBanco.origen = 'cache'; estadoBanco.tematicas = c.tematicas; }
      } catch { /* cache dañada */ }
    }
  }
  if (!preguntas) { preguntas = await bancoLocal(); estadoBanco.origen = 'local'; estadoBanco.tematicas = {}; }
  return preguntas.filter(q => validarPregunta(q).length === 0);
}

export function cargarCustom() {
  try { return JSON.parse(store.get(CLAVE_CUSTOM) || '[]').filter(q => validarPregunta(q).length === 0); }
  catch { return []; }
}
export function guardarCustom(qs) { store.set(CLAVE_CUSTOM, JSON.stringify(qs)); }
