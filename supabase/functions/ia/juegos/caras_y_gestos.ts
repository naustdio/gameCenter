import { extraerJson } from '../util.ts';
import type { Resultado } from '../buscadores.ts';

export const esquema = 'caras_y_gestos';
export const maxN = 20;   // palabras por petición (son cortas: caben más que las preguntas de 100 Mexicanos)

export type PalabraIA = {
  id?: string; texto: string; categoria: string; dificultad: 'facil' | 'media' | 'dificil'; tipo: 'general' | 'cara'; emoji: string | null;
  confianza: 'alta' | 'media' | 'baja'; nota: string; fuentes: string[];
};
type Opciones = { dificultad?: string; tipo?: string };

const DIFICULTADES = ['facil', 'media', 'dificil'];
const CATEGORIA_CARAS = 'caras-y-emociones';

// Solo se aceptan valores conocidos: lo demás se ignora (las opciones llegan del navegador).
function opcionesLimpias(o: unknown): Opciones {
  const x = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  return {
    dificultad: DIFICULTADES.includes(x.dificultad as string) ? (x.dificultad as string) : undefined,
    tipo: x.tipo === 'general' || x.tipo === 'cara' ? (x.tipo as string) : undefined,
  };
}

export function consultas(tematicas: string[], _opciones?: unknown): string[] {
  const t = tematicas.length ? tematicas.join(' ') : 'juegos de mímica y adivinanzas';
  return [`palabras para jugar a la mímica ${t} México`, `ideas de ${t} para adivinar con mímica en familia`];
}

const FORMA = `{"palabras":[{"texto":"Pulpo","categoria":"slug","dificultad":"facil|media|dificil","tipo":"general|cara","emoji":null,"confianza":"alta|media|baja","nota":"...","fuentes":["https://..."]},{"texto":"Sorprendido","categoria":"caras-y-emociones","dificultad":"facil","tipo":"cara","emoji":"😮","confianza":"baja","nota":"","fuentes":[]}]}`;

export function prompt(o: { n: number; tematicas: string[]; fuentes: Resultado[]; existentes: string[]; slugs: string[]; opciones?: unknown }): string {
  const op = opcionesLimpias(o.opciones);
  const fuentes = o.fuentes.length
    ? o.fuentes.map((f, i) => `[${i + 1}] ${f.titulo}\n${f.url}\n${f.texto.slice(0, 500)}`).join('\n\n')
    : '(sin fuentes: no se pudo buscar en la web)';
  return `Genera ${o.n} palabras nuevas.
CATEGORÍAS: ${o.tematicas.length ? o.tematicas.join(', ') : 'variadas'}.
Valores permitidos para "categoria": ${o.slugs.join(', ')}.
DIFICULTAD: ${op.dificultad ?? 'repartida entre facil, media y dificil'}.
TIPO: ${op.tipo ?? 'general, y alguna "cara" si encaja'}.

FUENTES:
${fuentes}

EVITAR (ya existen):
${o.existentes.slice(0, 200).join('\n')}

Forma exacta de la respuesta:
${FORMA}`;
}

// Sin búsqueda web no hay fuentes que pedir: el verificador no puede descartar por "falta de fuentes".
export function systemVerificador(hayFuentes: boolean): string {
  const contexto = hayFuentes
    ? 'Recibes palabras generadas y las FUENTES usadas.'
    : 'Recibes palabras generadas. NO hubo búsqueda web, así que NO descartes por falta de fuentes: el administrador las revisará.';
  const apoyo = hayFuentes ? 'tengan datos que no se apoyen en las fuentes, ' : '';
  return `Eres un VERIFICADOR del juego de mímica "Caras y Gestos". ${contexto}
Marca para descartar solo las que: no se puedan actuar sin hablar, sean ambiguas, ${apoyo}sean repetidas o casi sinónimas de otra de la lista, tengan un nivel de dificultad claramente equivocado, sean una cara cuyo emoji no corresponde a la emoción, o no sean apropiadas para toda la familia.
Responde SOLO con JSON: {"descartar":[{"indice":0,"motivo":"..."}]} (lista vacía si todas están bien). El índice empieza en 0.`;
}

export function promptVerificacion(palabras: PalabraIA[], fuentes: Resultado[]): string {
  return `PALABRAS:\n${JSON.stringify(palabras.map(p => ({ texto: p.texto, categoria: p.categoria, dificultad: p.dificultad, tipo: p.tipo, emoji: p.emoji, fuentes: p.fuentes })), null, 1)}\n\nFUENTES:\n${
    fuentes.map(f => `${f.url}\n${f.texto.slice(0, 400)}`).join('\n\n') || '(ninguna)'}`;
}

export function parsear(texto: string): unknown[] {
  const d = extraerJson(texto);
  if (!Array.isArray(d.palabras)) throw new Error('La IA no devolvió la lista de palabras');
  return d.palabras;
}

// Devuelve la palabra normalizada o el motivo del rechazo. `permitidas` = URLs de las fuentes entregadas (null = no hubo búsqueda).
// `slugs` = categorías que existen en la base.
export function validar(x: any, permitidas: Set<string> | null, slugs: Set<string>, _opciones?: unknown): { ok: true; q: PalabraIA } | { ok: false; motivo: string } {
  const texto = typeof x?.texto === 'string' ? x.texto.trim() : '';
  if (texto.length < 2 || texto.length > 60) return { ok: false, motivo: 'texto inválido (2 a 60 caracteres)' };
  if (/[\r\n]/.test(texto)) return { ok: false, motivo: 'el texto tiene saltos de línea' };
  if (!DIFICULTADES.includes(x.dificultad)) return { ok: false, motivo: 'dificultad inválida' };
  const tipo = x.tipo ?? 'general';
  if (tipo !== 'general' && tipo !== 'cara') return { ok: false, motivo: 'tipo inválido' };
  let emoji: string | null = null;
  if (tipo === 'cara') {
    emoji = typeof x.emoji === 'string' ? x.emoji.trim() : '';
    if (!emoji || emoji.length > 16 || !/\p{Extended_Pictographic}/u.test(emoji)) return { ok: false, motivo: 'una cara necesita un emoji válido' };
  }
  const categoria = tipo === 'cara' && slugs.has(CATEGORIA_CARAS) ? CATEGORIA_CARAS : x.categoria;
  if (typeof categoria !== 'string' || !slugs.has(categoria)) return { ok: false, motivo: 'categoría desconocida' };

  const fuentes: string[] = (Array.isArray(x.fuentes) ? x.fuentes : []).map(String);
  if (permitidas) {
    if (fuentes.some(f => !permitidas.has(f))) return { ok: false, motivo: 'cita una fuente que no se le entregó' };
    if (permitidas.size && fuentes.length === 0) return { ok: false, motivo: 'no cita ninguna fuente' };
  } else if (fuentes.length) {
    return { ok: false, motivo: 'cita fuentes aunque no se hizo búsqueda' };
  }
  const confianza = permitidas && permitidas.size ? (['alta', 'media', 'baja'].includes(x.confianza) ? x.confianza : 'media') : 'baja';
  return { ok: true, q: { texto, categoria, dificultad: x.dificultad, tipo, emoji, confianza, nota: String(x.nota ?? '').slice(0, 500), fuentes } };
}

// Guarda como PENDIENTE (nunca aprobada). Omite duplicados (23505). Devuelve las que sí se crearon.
export async function guardar(db: any, palabras: PalabraIA[], userId: string): Promise<PalabraIA[]> {
  const g = db.schema(esquema);
  const { data: cats } = await g.from('categorias').select('id,slug');
  const porSlug = new Map<string, string>((cats ?? []).map((c: any) => [c.slug, c.id]));
  const creadas: PalabraIA[] = [];
  for (const p of palabras) {
    const { data, error } = await g.from('palabras')
      .insert({ texto: p.texto, categoria_id: porSlug.get(p.categoria) ?? null, dificultad: p.dificultad, tipo: p.tipo, emoji: p.emoji,
        estado: 'pendiente', origen: 'ia', fuentes: p.fuentes, confianza: p.confianza, nota: p.nota || null, creada_por: userId })
      .select('id').single();
    if (error) continue;   // 23505 = duplicado
    creadas.push({ ...p, id: data.id });
  }
  return creadas;
}

export async function contexto(db: any): Promise<{ existentes: string[]; slugs: string[] }> {
  const g = db.schema(esquema);
  const [{ data: ps }, { data: cs }] = await Promise.all([
    g.from('palabras').select('texto').order('created_at', { ascending: false }).limit(300),
    g.from('categorias').select('slug'),
  ]);
  return { existentes: (ps ?? []).map((p: any) => p.texto), slugs: (cs ?? []).map((c: any) => c.slug) };
}

// Lo que `generar` devuelve al navegador por cada elemento creado.
export const resumen = (p: PalabraIA & { id?: string }) => ({ id: p.id, texto: p.texto, categoria: p.categoria, dificultad: p.dificultad, tipo: p.tipo, emoji: p.emoji });
// Nombre corto para la lista de descartadas.
export const etiqueta = (x: any): string => String(x?.texto ?? '?');
