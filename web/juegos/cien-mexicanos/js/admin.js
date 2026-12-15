import { $, conIcono, crearDb, msg, pantalla, boton, slug, accion, llamarIA, montarAcceso } from '../../../shared/gc.js';
import { ENV } from './env.js';
import { validarPregunta } from './questions.js';

const db = await crearDb(ENV.esquema);
const ia = body => llamarIA(db, body);
let tematicas = [];
let tab = 'pendiente';
let preguntas = [];

// --- Datos ---
async function cargarTematicas() {
  const { data, error } = await db.from('tematicas').select('id,slug,nombre').order('nombre');
  if (error) return msg('No se pudieron cargar las temáticas: ' + error.message, 'error');
  tematicas = data;
  $('#f-tematica').replaceChildren(new Option('Todas las temáticas', ''), ...tematicas.map(t => new Option(t.nombre, t.slug)));
  $('#chk-tematicas').replaceChildren(...tematicas.map(t => {
    const l = document.createElement('label'); l.className = 'check';
    const i = Object.assign(document.createElement('input'), { type: 'checkbox', value: t.id });
    l.append(i, Object.assign(document.createElement('span'), { textContent: t.nombre })); return l;
  }));
}

async function cargarPreguntas() {
  const { data, error } = await db.from('preguntas')
    .select('id,titulo,estado,origen,confianza,fuentes,respuestas(orden,texto,puntos),pregunta_tematica(tematicas(slug,nombre))')
    .eq('estado', tab).order('created_at', { ascending: false }).limit(500);
  if (error) { msg('No se pudieron cargar las preguntas: ' + error.message, 'error'); return []; }
  return data;
}

async function abrirTab(nombre) {
  tab = nombre;
  document.querySelectorAll('#tabs .btn').forEach(b => b.classList.toggle('activa', b.dataset.tab === nombre));
  msg('');
  const nueva = nombre === 'nueva', ia = nombre === 'ia';
  $('#form-nueva').hidden = !nueva; $('#vista-lista').hidden = nueva || ia; $('#vista-ia').hidden = !ia;
  if (nueva) return prepararForm();
  if (ia) return cargarIA();
  preguntas = await cargarPreguntas();
  pintarLista();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) abrirTab(b.dataset.tab); });
$('#f-texto').addEventListener('input', pintarLista);
$('#f-tematica').addEventListener('change', pintarLista);

function pintarLista() {
  const texto = $('#f-texto').value.trim().toLowerCase(), tem = $('#f-tematica').value;
  const vis = preguntas.filter(p => (!texto || p.titulo.toLowerCase().includes(texto)) && (!tem || p.pregunta_tematica.some(t => t.tematicas.slug === tem)));
  $('#conteo').textContent = `${vis.length} pregunta(s)`;
  $('#lista').replaceChildren(...vis.map(tarjeta));
}


function tarjeta(p) {
  const d = document.createElement('div'); d.className = 'tarjeta';
  const ol = document.createElement('ol');
  [...p.respuestas].sort((a, b) => a.orden - b.orden).forEach(r => ol.append(Object.assign(document.createElement('li'), { textContent: `${r.texto} — ${r.puntos}` })));
  const chips = document.createElement('div'); chips.className = 'chips';
  p.pregunta_tematica.forEach(t => chips.append(Object.assign(document.createElement('span'), { className: 'chip', textContent: t.tematicas.nombre })));
  chips.append(Object.assign(document.createElement('span'), { className: 'chip', textContent: p.origen === 'ia' ? 'generada por IA' : p.origen }));
  const nivel = { baja: 'puntos estimados', media: 'fuentes parciales', alta: 'con fuentes' }[p.confianza];
  if (nivel) chips.append(Object.assign(document.createElement('span'), { className: 'chip', textContent: nivel }));
  (p.fuentes || []).slice(0, 3).forEach(f => { if (/^https?:\/\//.test(f)) chips.append(Object.assign(document.createElement('a'), { className: 'chip', href: f, target: '_blank', rel: 'noopener noreferrer', textContent: 'fuente' })); });
  const acc = document.createElement('div'); acc.className = 'acciones';
  if (p.estado !== 'aprobada') acc.append(boton('Aprobar', 'verde', () => cambiarEstado(p, 'aprobada')));
  if (p.estado !== 'rechazada') acc.append(boton('Rechazar', 'rojo', () => cambiarEstado(p, 'rechazada')));
  if (p.estado === 'rechazada') acc.append(boton('Volver a pendiente', '', () => cambiarEstado(p, 'pendiente')));
  acc.append(boton('Borrar', 'rojo', () => borrar(p)));
  d.append(Object.assign(document.createElement('h3'), { textContent: p.titulo }), ol, chips, acc);
  return d;
}

async function cambiarEstado(p, estado) {
  const { error } = await db.from('preguntas').update({ estado }).eq('id', p.id);
  if (error) return msg(error.code === '23514' ? 'No se puede aprobar: necesita 5 respuestas con puntos de mayor a menor.' : 'Error: ' + error.message, 'error');
  msg(`«${p.titulo}» → ${estado}`, 'ok');
  preguntas = preguntas.filter(x => x.id !== p.id); pintarLista();
}
async function borrar(p) {
  if (!confirm(`¿Borrar definitivamente «${p.titulo}»?`)) return;
  const { error } = await db.from('preguntas').delete().eq('id', p.id);
  if (error) return msg('Error: ' + error.message, 'error');
  msg('Pregunta borrada.', 'ok'); preguntas = preguntas.filter(x => x.id !== p.id); pintarLista();
}

// --- Nueva pregunta: pendiente → respuestas → (aprobar). La base valida al aprobar. ---
function prepararForm() {
  $('#resp').replaceChildren(...[1, 2, 3, 4, 5].map(i => {
    const d = document.createElement('div'); d.className = 'fila5';
    d.innerHTML = `<input name="t${i}" placeholder="Respuesta ${i}" maxlength="80"><input name="p${i}" type="number" min="1" placeholder="Pts">`;
    return d;
  }));
}
$('#form-nueva').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const q = { titulo: f.get('titulo').trim(), respuestas: [1, 2, 3, 4, 5].map(i => ({ texto: (f.get('t' + i) || '').trim(), puntos: Number(f.get('p' + i)) })) };
  const errs = validarPregunta(q);
  if (errs.length) return msg(errs.join(' · '), 'error');

  const ids = [...document.querySelectorAll('#chk-tematicas input:checked')].map(i => i.value);
  const nueva = (f.get('nueva_tematica') || '').trim();
  if (nueva) {
    const s = slug(nueva);
    if (!s) return msg('La temática nueva no es válida.', 'error');
    const { data, error } = await db.from('tematicas').upsert({ slug: s, nombre: nueva }, { onConflict: 'slug' }).select('id').single();
    if (error) return msg('No se pudo crear la temática: ' + error.message, 'error');
    ids.push(data.id);
  }
  const { data: p, error: e1 } = await db.from('preguntas').insert({ titulo: q.titulo, origen: 'manual' }).select('id').single();
  if (e1) return msg(e1.code === '23505' ? 'Esa pregunta ya existe.' : 'Error: ' + e1.message, 'error');
  const { error: e2 } = await db.from('respuestas').insert(q.respuestas.map((r, i) => ({ pregunta_id: p.id, orden: i + 1, texto: r.texto, puntos: r.puntos })));
  const { error: e3 } = e2 ? {} : ids.length ? await db.from('pregunta_tematica').insert([...new Set(ids)].map(t => ({ pregunta_id: p.id, tematica_id: t }))) : {};
  if (e2 || e3) { await db.from('preguntas').delete().eq('id', p.id); return msg('Error al guardar: ' + (e2 || e3).message, 'error'); }
  if (f.get('aprobar')) {
    const { error } = await db.from('preguntas').update({ estado: 'aprobada' }).eq('id', p.id);
    if (error) return msg('Quedó pendiente: ' + error.message, 'error');
  }
  e.target.reset(); await cargarTematicas();
  msg(f.get('aprobar') ? 'Pregunta guardada y aprobada.' : 'Pregunta guardada como pendiente.', 'ok');
});

// --- IA: reglas de generación y generación (los proveedores y el buscador se configuran en el panel del Game Center) ---
const gc = () => db.schema('game_center');

async function cargarIA() {
  const [{ data: provs }, { data: reglas }] = await Promise.all([
    gc().from('ia_proveedores').select('id,nombre,predeterminado,activo').order('nombre'),
    gc().from('ia_reglas').select('version,contenido').eq('juego', 'cien_mexicanos').eq('activa', true).maybeSingle(),
  ]);
  const activos = (provs ?? []).filter(p => p.activo);
  $('#gen-prov').replaceChildren(...(activos.length
    ? activos.map(p => new Option(p.nombre + (p.predeterminado ? ' (por defecto)' : ''), p.id))
    : [new Option('Primero configura un proveedor en el Game Center', '')]));
  $('#gen-btn').disabled = !activos.length;
  $('#form-reglas').contenido.value = reglas?.contenido ?? '';
  $('#reglas-version').textContent = reglas ? `(versión activa ${reglas.version})` : '';
  $('#gen-tematicas').replaceChildren(...tematicas.map(t => {
    const l = document.createElement('label'); l.className = 'check';
    l.append(Object.assign(document.createElement('input'), { type: 'checkbox', value: t.slug }), Object.assign(document.createElement('span'), { textContent: t.nombre })); return l;
  }));
}

$('#form-reglas').addEventListener('submit', async e => {
  e.preventDefault();
  const r = await accion(() => ia({ accion: 'guardar_reglas', juego: 'cien_mexicanos', contenido: e.target.contenido.value }), null);
  if (r) { msg(`Reglas guardadas (versión ${r.version})`, 'ok'); await cargarIA(); }
});
$('#form-gen').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = $('#gen-btn');
  btn.disabled = true; btn.textContent = 'Generando… (puede tardar un minuto)'; $('#gen-res').textContent = '';
  const r = await accion(() => ia({
    accion: 'generar', juego: 'cien_mexicanos', n: Number(f.n.value), proveedor_id: f.proveedor_id.value || undefined,
    tematicas: [...document.querySelectorAll('#gen-tematicas input:checked')].map(i => i.value), verificar: f.verificar.checked,
  }), null);
  btn.disabled = false; btn.textContent = 'Generar';
  if (!r) return;
  const res = $('#gen-res');
  res.replaceChildren(`Se crearon ${r.creadas} pregunta(s). Quedaron en "Pendientes" para que las revises y apruebes.` +
    (r.con_busqueda ? ` Usó ${r.fuentes} fuente(s) web.` : ' Sin búsqueda web: los puntajes son estimaciones de la IA.'));
  if (r.preguntas.length) {
    const lista = document.createElement('div'); lista.className = 'lista';
    const items = r.preguntas.map(q => {
      const t = document.createElement('div'); t.className = 'tarjeta';
      const ol = document.createElement('ol');
      q.respuestas.forEach(x => ol.append(Object.assign(document.createElement('li'), { textContent: `${x.texto} — ${x.puntos}` })));
      const estado = Object.assign(document.createElement('strong'), { textContent: '' });
      const acc = document.createElement('div'); acc.className = 'acciones';
      const resolver = async (nuevo, texto, ico) => {
        const { error } = await db.from('preguntas').update({ estado: nuevo }).eq('id', q.id);
        if (error) return msg(error.code === '23514' ? 'No se puede aprobar: necesita 5 respuestas con puntos de mayor a menor.' : 'Error: ' + error.message, 'error');
        acc.replaceChildren(); conIcono(estado, ico, texto); t.style.opacity = '.7'; msg('');
        return true;
      };
      const aprobar = boton('Aprobar y guardar', 'verde', () => resolver('aprobada', 'Aprobada: ya está en el banco', 'check'));
      const descartar = boton('Descartar', 'rojo', () => resolver('rechazada', 'Descartada', 'x'));
      acc.append(aprobar, descartar);
      t.append(Object.assign(document.createElement('h3'), { textContent: q.titulo }), ol, acc, estado);
      lista.append(t);
      return { aprobar, descartar, acc };
    });
    const todas = document.createElement('div'); todas.className = 'acciones';
    if (items.length > 1) todas.append(
      boton('Aprobar todas', 'verde', () => items.forEach(i => i.acc.isConnected && i.aprobar.click())),
      boton('Descartar todas', 'rojo', () => items.forEach(i => i.acc.isConnected && i.descartar.click())));
    res.append(lista, todas, Object.assign(document.createElement('small'), { textContent: 'Las descartadas no entran al banco; puedes recuperarlas en la pestaña "Rechazadas".' }));
  }
  if (r.descartadas.length) {
    res.append(Object.assign(document.createElement('div'), { textContent: `Se descartaron ${r.descartadas.length}:` }));
    const ul = document.createElement('ul');
    r.descartadas.forEach(d => ul.append(Object.assign(document.createElement('li'), { textContent: `«${d.titulo}» — ${d.motivo}` })));
    res.append(ul);
  }
});

await montarAcceso(db, { alSesion: async () => { await cargarTematicas(); await abrirTab(tab); } });
