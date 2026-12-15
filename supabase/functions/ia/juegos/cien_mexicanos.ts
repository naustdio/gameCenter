import { extraerJson } from '../util.ts';
import type { Resultado } from '../buscadores.ts';

export const esquema = 'cien_mexicanos';
export const maxN = 10;   // preguntas por petición

export type PreguntaIA = {
  id?: string; titulo: string; tematica: string; confianza: 'alta' | 'media' | 'baja'; nota: string;
  fuentes: string[]; respuestas: { texto: string; puntos: number }[];
};

export function consultas(tematicas: string[], _opciones?: unknown): string[] {
  const t = tematicas.length ? tematicas.join(' ') : 'costumbres y vida cotidiana';
  return [`encuesta México ${t} respuestas más comunes`, `qué hacen los mexicanos ${t} estadísticas`];
}

const FORMA = `{"preguntas":[{"titulo":"...","tematica":"slug","confianza":"alta|media|baja","nota":"...","fuentes":["https://..."],"respuestas":[{"texto":"...","puntos":40},{"texto":"...","puntos":25},{"texto":"...","puntos":15},{"texto":"...","puntos":10},{"texto":"...","puntos":5}]}]}`;

export function prompt(o: { n: number; tematicas: string[]; fuentes: Resultado[]; existentes: string[]; slugs: string[] }): string {
  const fuentes = o.fuentes.length
    ? o.fuentes.map((f, i) => `[${i + 1}] ${f.titulo}\n${f.url}\n${f.texto.slice(0, 500)}`).join('\n\n')
    : '(sin fuentes: no se pudo buscar en la web)';
  return `Genera ${o.n} preguntas nuevas.
TEMÁTICAS: ${o.tematicas.length ? o.tematicas.join(', ') : 'variadas'}.
Valores permitidos para "tematica": ${o.slugs.join(', ')}.

FUENTES:
${fuentes}

EVITAR (ya existen):
${o.existentes.slice(0, 150).join('\n')}

Forma exacta de la respuesta:
${FORMA}`;
}

// Sin búsqueda web no hay fuentes que pedir: el verificador no puede descartar por "falta de fuentes".
export function systemVerificador(hayFuentes: boolean): string {
  const contexto = hayFuentes
    ? 'Recibes preguntas generadas y las FUENTES usadas.'
    : 'Recibes preguntas generadas. NO hubo búsqueda web, así que NO descartes por falta de fuentes ni exijas respaldo para los puntajes: son estimaciones y el administrador las revisará.';
  const apoyo = hayFuentes ? 'tengan datos que no se apoyen en las fuentes, ' : '';
  return `Eres un VERIFICADOR del juego "100 Mexicanos Dijeron". ${contexto}
Marca para descartar solo las que: sean ambiguas o admitan más de una interpretación, ${apoyo}tengan respuestas repetidas o casi sinónimas, contengan datos que reconozcas como objetivamente falsos, o no sean apropiadas para toda la familia.
Responde SOLO con JSON: {"descartar":[{"indice":0,"motivo":"..."}]} (lista vacía si todas están bien). El índice empieza en 0.`;
}

export function promptVerificacion(preguntas: PreguntaIA[], fuentes: Resultado[]): string {
  return `PREGUNTAS:\n${JSON.stringify(preguntas.map(p => ({ titulo: p.titulo, respuestas: p.respuestas, fuentes: p.fuentes })), null, 1)}\n\nFUENTES:\n${
    fuentes.map(f => `${f.url}\n${f.texto.slice(0, 400)}`).join('\n\n') || '(ninguna)'}`;
}

export function parsear(texto: string): unknown[] {
  const d = extraerJson(texto);
  if (!Array.isArray(d.preguntas)) throw new Error('La IA no devolvió la lista de preguntas');
  return d.preguntas;
}

// Devuelve la pregunta normalizada o el motivo del rechazo. `permitidas` = URLs de las fuentes entregadas (null = no hubo búsqueda).
export function validar(x: any, permitidas: Set<string> | null, slugs: Set<string>, _opciones?: unknown): { ok: true; q: PreguntaIA } | { ok: false; motivo: string } {
  const titulo = typeof x?.titulo === 'string' ? x.titulo.trim() : '';
  if (titulo.length < 5 || titulo.length > 300) return { ok: false, motivo: 'título inválido' };
  const rs = Array.isArray(x.respuestas) ? x.respuestas : [];
  if (rs.length !== 5) return { ok: false, motivo: 'no tiene 5 respuestas' };
  const respuestas = rs.map((r: any) => ({ texto: String(r?.texto ?? '').trim(), puntos: Number(r?.puntos) }));
  if (respuestas.some((r: any) => !r.texto || r.texto.length > 40)) return { ok: false, motivo: 'respuesta vacía o de más de 40 caracteres' };
  if (respuestas.some((r: any) => !Number.isInteger(r.puntos) || r.puntos <= 0)) return { ok: false, motivo: 'puntos inválidos' };
  if (new Set(respuestas.map((r: any) => r.texto.toLowerCase())).size !== 5) return { ok: false, motivo: 'respuestas repetidas' };
  for (let i = 1; i < 5; i++) if (respuestas[i].puntos > respuestas[i - 1].puntos) return { ok: false, motivo: 'puntos no van de mayor a menor' };
  const suma = respuestas.reduce((a: number, r: any) => a + r.puntos, 0);
  if (suma < 85 || suma > 100) return { ok: false, motivo: `los puntos suman ${suma} (deben sumar 85 a 100)` };
  if (respuestas[0].puntos > 60) return { ok: false, motivo: 'la primera respuesta pasa de 60 puntos' };

  const fuentes: string[] = (Array.isArray(x.fuentes) ? x.fuentes : []).map(String);
  if (permitidas) {
    if (fuentes.some(f => !permitidas.has(f))) return { ok: false, motivo: 'cita una fuente que no se le entregó' };
    if (permitidas.size && fuentes.length === 0) return { ok: false, motivo: 'no cita ninguna fuente' };
  } else if (fuentes.length) {
    return { ok: false, motivo: 'cita fuentes aunque no se hizo búsqueda' };
  }
  const confianza = permitidas && permitidas.size ? (['alta', 'media', 'baja'].includes(x.confianza) ? x.confianza : 'media') : 'baja';
  return {
    ok: true,
    q: { titulo, tematica: slugs.has(x.tematica) ? x.tematica : 'cultura-general', confianza, nota: String(x.nota ?? '').slice(0, 500), fuentes, respuestas },
  };
}

// Guarda como PENDIENTE (nunca aprobada). Omite duplicados. Devuelve las que sí se crearon.
export async function guardar(db: any, preguntas: PreguntaIA[], userId: string): Promise<PreguntaIA[]> {
  const g = db.schema(esquema);
  const { data: tem } = await g.from('tematicas').select('id,slug');
  const porSlug = new Map<string, string>((tem ?? []).map((t: any) => [t.slug, t.id]));
  const creadas: PreguntaIA[] = [];
  for (const q of preguntas) {
    const { data: p, error } = await g.from('preguntas')
      .insert({ titulo: q.titulo, estado: 'pendiente', origen: 'ia', fuentes: q.fuentes, confianza: q.confianza, nota: q.nota || null, creada_por: userId })
      .select('id').single();
    if (error) continue;   // 23505 = duplicado
    const { error: e2 } = await g.from('respuestas').insert(q.respuestas.map((r, i) => ({ pregunta_id: p.id, orden: i + 1, texto: r.texto, puntos: r.puntos })));
    if (e2) { await g.from('preguntas').delete().eq('id', p.id); continue; }
    const tid = porSlug.get(q.tematica);
    if (tid) await g.from('pregunta_tematica').insert({ pregunta_id: p.id, tematica_id: tid });
    creadas.push({ ...q, id: p.id });
  }
  return creadas;
}

export async function contexto(db: any): Promise<{ existentes: string[]; slugs: string[] }> {
  const g = db.schema(esquema);
  const [{ data: ps }, { data: ts }] = await Promise.all([
    g.from('preguntas').select('titulo').order('created_at', { ascending: false }).limit(200),
    g.from('tematicas').select('slug'),
  ]);
  return { existentes: (ps ?? []).map((p: any) => p.titulo), slugs: (ts ?? []).map((t: any) => t.slug) };
}

// Lo que `generar` devuelve al navegador por cada elemento creado.
export const resumen = (q: PreguntaIA) => ({ id: q.id, titulo: q.titulo, tematica: q.tematica, respuestas: q.respuestas });
// Nombre corto para la lista de descartadas.
export const etiqueta = (x: any): string => String(x?.titulo ?? '?');
