// Función Edge `ia` del Game Center: configura proveedores de IA y genera contenido para cualquier juego.
// Todas las acciones exigen un usuario con app_metadata.role = 'admin'. Las llaves viven en Vault y jamás se devuelven.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { llamar, type Proveedor } from './proveedores.ts';
import { buscar, type Resultado, type TipoBuscador } from './buscadores.ts';
import { juegos } from './juegos/mod.ts';
import { cors, extraerJson, json, recortar, urlPermitida } from './util.ts';

const LIMITE_DIARIO = Number(Deno.env.get('IA_LIMITE_DIARIO') ?? '50');   // preguntas pedidas por día y juego
const URL_API = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const db = createClient(URL_API, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const gc = db.schema('game_center');

class Falla extends Error { constructor(m: string, public status = 400) { super(m); } }
const TIPOS = new Set(['openai_compat', 'anthropic']);

async function secreto(id: string | null): Promise<string> {
  if (!id) throw new Falla('Falta la llave de API');
  const { data, error } = await gc.rpc('leer_secreto', { p_id: id });
  if (error || !data) throw new Falla('No se pudo leer la llave de API');
  return data as string;
}

async function proveedor(id?: string) {
  const q = gc.from('ia_proveedores').select('*').eq('activo', true);
  const { data } = id ? await q.eq('id', id).maybeSingle() : await q.eq('predeterminado', true).maybeSingle();
  if (!data) throw new Falla(id ? 'Proveedor no encontrado o inactivo' : 'No hay un proveedor de IA predeterminado configurado');
  return data;
}

const acciones: Record<string, (b: any, userId: string) => Promise<unknown>> = {
  async guardar_proveedor(b) {
    const nombre = String(b.nombre ?? '').trim(), modelo = String(b.modelo ?? '').trim(), base_url = String(b.base_url ?? '').trim();
    if (!nombre || nombre.length > 40) throw new Falla('Nombre inválido');
    if (!TIPOS.has(b.tipo)) throw new Falla('Tipo de proveedor inválido');
    if (!modelo || modelo.length > 100) throw new Falla('Falta el modelo');
    if (!urlPermitida(base_url)) throw new Falla('La URL base no es válida (usa https)');
    const id: string = b.id ?? crypto.randomUUID();
    const { data: previo } = await gc.from('ia_proveedores').select('secret_id').eq('id', id).maybeSingle();
    let secret_id: string | null = previo?.secret_id ?? null;
    if (b.api_key) {
      const { data, error } = await gc.rpc('guardar_secreto', { p_nombre: `ia_proveedor_${id}`, p_valor: String(b.api_key), p_descripcion: `Llave de ${nombre}` });
      if (error) throw new Falla('No se pudo guardar la llave');
      secret_id = data as string;
    }
    if (!secret_id) throw new Falla('Falta la llave de API');
    const predeterminado = !!b.predeterminado;
    if (predeterminado) await gc.from('ia_proveedores').update({ predeterminado: false }).neq('id', id);
    const { error } = await gc.from('ia_proveedores').upsert({
      id, nombre, tipo: b.tipo, base_url, modelo, secret_id, activo: b.activo !== false, predeterminado, updated_at: new Date().toISOString(),
    });
    if (error) throw new Falla(error.code === '23505' ? 'Ya existe un proveedor con ese nombre' : 'No se pudo guardar el proveedor');
    return { ok: true, id };
  },

  async borrar_proveedor(b) {
    const { data } = await gc.from('ia_proveedores').select('secret_id').eq('id', b.id).maybeSingle();
    if (data?.secret_id) await gc.rpc('borrar_secreto', { p_id: data.secret_id });
    await gc.from('ia_proveedores').delete().eq('id', b.id);
    return { ok: true };
  },

  async guardar_buscador(b) {
    if (b.tipo !== 'tavily' && b.tipo !== 'brave') throw new Falla('Tipo de buscador inválido');
    const { data: previo } = await gc.from('ia_buscadores').select('secret_id').eq('tipo', b.tipo).maybeSingle();
    let secret_id: string | null = previo?.secret_id ?? null;
    if (b.api_key) {
      const { data, error } = await gc.rpc('guardar_secreto', { p_nombre: `ia_buscador_${b.tipo}`, p_valor: String(b.api_key), p_descripcion: `Llave de ${b.tipo}` });
      if (error) throw new Falla('No se pudo guardar la llave');
      secret_id = data as string;
    }
    if (!secret_id) throw new Falla('Falta la llave de API');
    const { error } = await gc.from('ia_buscadores').upsert({ tipo: b.tipo, secret_id, activo: b.activo !== false }, { onConflict: 'tipo' });
    if (error) throw new Falla('No se pudo guardar el buscador');
    return { ok: true };
  },

  async borrar_buscador(b) {
    const { data } = await gc.from('ia_buscadores').select('secret_id').eq('tipo', b.tipo).maybeSingle();
    if (data?.secret_id) await gc.rpc('borrar_secreto', { p_id: data.secret_id });
    await gc.from('ia_buscadores').delete().eq('tipo', b.tipo);
    return { ok: true };
  },

  async probar_proveedor(b) {
    const p = await proveedor(b.id);
    const t0 = Date.now();
    try {
      const txt = await llamar(p as Proveedor, await secreto(p.secret_id), 'Responde únicamente con la palabra OK.', 'ping', 30_000, crypto.randomUUID());
      return { ok: true, ms: Date.now() - t0, muestra: recortar(txt, 40) };
    } catch (e) { return { ok: false, error: recortar(e instanceof Error ? e.message : 'Error', 200) }; }
  },

  async guardar_reglas(b) {
    if (!juegos[b.juego]) throw new Falla('Juego desconocido');
    const contenido = String(b.contenido ?? '');
    if (contenido.length < 50 || contenido.length > 8000) throw new Falla('Las reglas deben tener entre 50 y 8000 caracteres');
    const { data: ult } = await gc.from('ia_reglas').select('version').eq('juego', b.juego).order('version', { ascending: false }).limit(1).maybeSingle();
    await gc.from('ia_reglas').update({ activa: false }).eq('juego', b.juego);
    const { error } = await gc.from('ia_reglas').insert({ juego: b.juego, version: (ult?.version ?? 0) + 1, contenido, activa: true });
    if (error) throw new Falla('No se pudieron guardar las reglas');
    return { ok: true, version: (ult?.version ?? 0) + 1 };
  },

  async generar(b, userId) {
    const juego = juegos[b.juego];
    if (!juego) throw new Falla('Juego desconocido');
    const n = Math.min(Math.max(parseInt(b.n, 10) || 5, 1), juego.maxN);
    const tematicas: string[] = Array.isArray(b.tematicas) ? b.tematicas.slice(0, 5).map(String) : [];
    const opciones = b.opciones && typeof b.opciones === 'object' ? b.opciones : {};   // filtros propios de cada juego (p. ej. dificultad)
    const desde = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data: previas } = await gc.from('ia_generaciones').select('pedidas').eq('juego', b.juego).gte('created_at', desde);
    if ((previas ?? []).reduce((a: number, r: any) => a + r.pedidas, 0) + n > LIMITE_DIARIO) throw new Falla(`Límite diario alcanzado (${LIMITE_DIARIO} preguntas por día)`, 429);

    const prov = await proveedor(b.proveedor_id);
    const llave = await secreto(prov.secret_id);
    const { data: reglas } = await gc.from('ia_reglas').select('contenido').eq('juego', b.juego).eq('activa', true).maybeSingle();
    if (!reglas) throw new Falla('No hay reglas de generación activas para este juego');
    const { data: bus } = await gc.from('ia_buscadores').select('tipo,secret_id').eq('activo', true).limit(1).maybeSingle();

    const log = { juego: b.juego, proveedor: prov.nombre, modelo: prov.modelo, buscador: bus?.tipo ?? null, pedidas: n, user_id: userId };
    const sesion = crypto.randomUUID();   // una conversación = generación + verificación
    try {
      let fuentes: Resultado[] = [];
      if (bus) {
        const kb = await secreto(bus.secret_id);
        const lotes = await Promise.allSettled(juego.consultas(tematicas, opciones).map(c => buscar(bus.tipo as TipoBuscador, kb, c)));
        const vistas = new Set<string>();
        for (const l of lotes) if (l.status === 'fulfilled') for (const r of l.value) if (/^https?:\/\//.test(r.url) && !vistas.has(r.url)) { vistas.add(r.url); fuentes.push(r); }
        fuentes = fuentes.slice(0, 12);
      }
      const ctx = await juego.contexto(db);
      const texto = await llamar(prov as Proveedor, llave, reglas.contenido, juego.prompt({ n, tematicas, fuentes, opciones, ...ctx }), 90_000, sesion);
      const items = juego.parsear(texto);
      const permitidas = bus ? new Set(fuentes.map(f => f.url)) : null;
      const slugs = new Set(ctx.slugs);
      const descartadas: { titulo: string; motivo: string }[] = [];   // `titulo` = juego.etiqueta(elemento)
      let validas: any[] = [];
      for (const it of items) {
        const r = juego.validar(it, permitidas, slugs, opciones);
        if (r.ok) validas.push(r.q); else descartadas.push({ titulo: juego.etiqueta(it), motivo: r.motivo });
      }
      if (b.verificar !== false && validas.length) {
        try {
          const v = extraerJson(await llamar(prov as Proveedor, llave, juego.systemVerificador(fuentes.length > 0), juego.promptVerificacion(validas, fuentes), 90_000, sesion));
          const fuera = new Map<number, string>((v.descartar ?? []).map((d: any) => [Number(d.indice), String(d.motivo ?? 'verificador')]));
          validas = validas.filter((q, i) => { if (fuera.has(i)) { descartadas.push({ titulo: juego.etiqueta(q), motivo: 'verificador: ' + fuera.get(i) }); return false; } return true; });
        } catch { /* si el verificador falla se conservan las válidas: igual entran como pendientes */ }
      }
      const guardadas = await juego.guardar(db, validas, userId);
      const creadas = guardadas.length;
      await gc.from('ia_generaciones').insert({ ...log, creadas });
      return { ok: true, pedidas: n, recibidas: items.length, creadas, preguntas: guardadas.map(q => juego.resumen(q)), descartadas, con_busqueda: !!bus, fuentes: fuentes.length };
    } catch (e) {
      await gc.from('ia_generaciones').insert({ ...log, creadas: 0, error: recortar(e instanceof Error ? e.message : 'Error', 300) });
      throw e;
    }
  },
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await createClient(URL_API, ANON, { auth: { persistSession: false } }).auth.getUser(token);
  if (!user || user.app_metadata?.role !== 'admin') return json({ error: 'No autorizado' }, 403);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'JSON inválido' }, 400); }
  const accion = acciones[body?.accion as string];
  if (!accion) return json({ error: 'Acción desconocida' }, 400);
  try { return json(await accion(body, user.id)); }
  catch (e) {
    if (e instanceof Falla) return json({ error: e.message }, e.status);
    console.error('ia: error inesperado', e instanceof Error ? e.message : e);
    return json({ error: 'Error interno' }, 500);
  }
});
