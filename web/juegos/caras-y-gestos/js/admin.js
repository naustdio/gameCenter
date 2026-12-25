import { $, conIcono, crearDb, msg, boton, slug, accion, llamarIA, montarAcceso } from '../../../shared/gc.js';
import { ENV } from './env.js';

const db = await crearDb(ENV.esquema);
const ia = body => llamarIA(db, body);
const NIVEL = { facil: 'Fácil', media: 'Media', dificil: 'Difícil' };
let categorias = [];
let tab = 'pendiente';
let palabras = [];

const el = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };
const chip = (texto, extra = {}) => el('span', { className: 'chip', textContent: texto, ...extra });
const nombreCat = slugCat => categorias.find(c => c.slug === slugCat)?.nombre ?? slugCat;

// --- Datos ---
async function cargarCategorias() {
  const { data, error } = await db.from('categorias').select('id,slug,nombre').order('nombre');
  if (error) return msg('No se pudieron cargar las categorías: ' + error.message, 'error');
  categorias = data;
  $('#f-categoria').replaceChildren(new Option('Todas las categorías', ''), ...categorias.map(c => new Option(c.nombre, c.slug)));
  $('#n-categoria').replaceChildren(...categorias.map(c => new Option(c.nombre, c.id)));
}

async function cargarPalabras() {
  const { data, error } = await db.from('palabras')
    .select('id,texto,estado,origen,confianza,fuentes,dificultad,tipo,emoji,categorias(slug,nombre)')
    .eq('estado', tab).order('created_at', { ascending: false }).limit(500);
  if (error) { msg('No se pudieron cargar las palabras: ' + error.message, 'error'); return []; }
  return data;
}

async function abrirTab(nombre) {
  tab = nombre;
  document.querySelectorAll('#tabs .btn').forEach(b => b.classList.toggle('activa', b.dataset.tab === nombre));
  msg('');
  const nueva = nombre === 'nueva', vistaIA = nombre === 'ia';
  $('#form-nueva').hidden = !nueva; $('#vista-lista').hidden = nueva || vistaIA; $('#vista-ia').hidden = !vistaIA;
  if (nueva) return;
  if (vistaIA) return cargarIA();
  palabras = await cargarPalabras();
  pintarLista();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) abrirTab(b.dataset.tab); });
['#f-texto', '#f-categoria', '#f-dificultad', '#f-tipo'].forEach(s => $(s).addEventListener(s === '#f-texto' ? 'input' : 'change', pintarLista));

function pintarLista() {
  const texto = $('#f-texto').value.trim().toLowerCase(), cat = $('#f-categoria').value, dif = $('#f-dificultad').value, tipo = $('#f-tipo').value;
  const vis = palabras.filter(p => (!texto || p.texto.toLowerCase().includes(texto)) && (!cat || p.categorias?.slug === cat)
    && (!dif || p.dificultad === dif) && (!tipo || p.tipo === tipo));
  $('#conteo').textContent = `${vis.length} palabra(s)`;
  $('#lista').replaceChildren(...vis.map(tarjeta));
}

const titulo = p => (p.tipo === 'cara' && p.emoji ? p.emoji + ' ' : '') + p.texto;

function tarjeta(p) {
  const d = el('div', { className: 'tarjeta' });
  const chips = el('div', { className: 'chips' });
  chips.append(chip(p.categorias?.nombre ?? 'Sin categoría'), chip(NIVEL[p.dificultad]), chip(p.tipo === 'cara' ? 'Cara' : 'Palabra'), chip(p.origen === 'ia' ? 'generada por IA' : p.origen));
  const nivel = { baja: 'sin fuentes', media: 'fuentes parciales', alta: 'con fuentes' }[p.confianza];
  if (nivel) chips.append(chip(nivel));
  (p.fuentes || []).slice(0, 3).forEach(f => { if (/^https?:\/\//.test(f)) chips.append(el('a', { className: 'chip', href: f, target: '_blank', rel: 'noopener noreferrer', textContent: 'fuente' })); });
  const acc = el('div', { className: 'acciones' });
  if (p.estado !== 'aprobada') acc.append(boton('Aprobar', 'verde', () => cambiarEstado(p, 'aprobada')));
  if (p.estado !== 'rechazada') acc.append(boton('Rechazar', 'rojo', () => cambiarEstado(p, 'rechazada')));
  if (p.estado === 'rechazada') acc.append(boton('Volver a pendiente', '', () => cambiarEstado(p, 'pendiente')));
  acc.append(boton('Borrar', 'rojo', () => borrar(p)));
  d.append(el('h3', { textContent: titulo(p) }), chips, acc);
  return d;
}

async function cambiarEstado(p, estado) {
  const { error } = await db.from('palabras').update({ estado }).eq('id', p.id);
  if (error) return msg(error.code === '23514' ? 'No se puede aprobar: ' + error.message : 'Error: ' + error.message, 'error');
  msg(`«${p.texto}» → ${estado}`, 'ok');
  palabras = palabras.filter(x => x.id !== p.id); pintarLista();
}
async function borrar(p) {
  if (!confirm(`¿Borrar definitivamente «${p.texto}»?`)) return;
  const { error } = await db.from('palabras').delete().eq('id', p.id);
  if (error) return msg('Error: ' + error.message, 'error');
  msg('Palabra borrada.', 'ok'); palabras = palabras.filter(x => x.id !== p.id); pintarLista();
}

// --- Nueva palabra: un solo insert (queda pendiente) y, si se pidió, se aprueba. La base valida al aprobar. ---
const alternarEmoji = () => { $('#n-emoji-l').hidden = $('#n-tipo').value !== 'cara'; };
$('#n-tipo').addEventListener('change', alternarEmoji);
$('#form-nueva').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const texto = f.get('texto').trim(), tipo = f.get('tipo'), emoji = tipo === 'cara' ? (f.get('emoji') || '').trim() : null;
  const nueva = (f.get('nueva_categoria') || '').trim();
  const errs = [];
  if (texto.length < 2 || texto.length > 60) errs.push('La palabra debe tener de 2 a 60 caracteres.');
  if (tipo === 'cara' && !emoji) errs.push('Una cara necesita su emoji.');
  if (!nueva && !f.get('categoria')) errs.push('Elige una categoría o crea una nueva.');
  if (errs.length) return msg(errs.join(' · '), 'error');

  let categoria_id = f.get('categoria');
  if (nueva) {
    const s = slug(nueva);
    if (!s) return msg('La categoría nueva no es válida.', 'error');
    const { data, error } = await db.from('categorias').upsert({ slug: s, nombre: nueva }, { onConflict: 'slug' }).select('id').single();
    if (error) return msg('No se pudo crear la categoría: ' + error.message, 'error');
    categoria_id = data.id;
  }
  const { data: p, error: e1 } = await db.from('palabras')
    .insert({ texto, categoria_id, dificultad: f.get('dificultad'), tipo, emoji, origen: 'manual' }).select('id').single();
  if (e1) return msg(e1.code === '23505' ? 'Esa palabra ya existe.' : 'Error: ' + e1.message, 'error');
  if (f.get('aprobar')) {
    const { error } = await db.from('palabras').update({ estado: 'aprobada' }).eq('id', p.id);
    if (error) return msg('Quedó pendiente: ' + error.message, 'error');
  }
  e.target.reset(); alternarEmoji(); await cargarCategorias();
  msg(f.get('aprobar') ? 'Palabra guardada y aprobada.' : 'Palabra guardada como pendiente.', 'ok');
});

// --- IA: reglas de generación y generación (los proveedores y el buscador se configuran en el panel del Game Center) ---
const gc = () => db.schema('game_center');

async function cargarIA() {
  const [{ data: provs }, { data: reglas }] = await Promise.all([
    gc().from('ia_proveedores').select('id,nombre,predeterminado,activo').order('nombre'),
    gc().from('ia_reglas').select('version,contenido').eq('juego', 'caras_y_gestos').eq('activa', true).maybeSingle(),
  ]);
  const activos = (provs ?? []).filter(p => p.activo);
  $('#gen-prov').replaceChildren(...(activos.length
    ? activos.map(p => new Option(p.nombre + (p.predeterminado ? ' (por defecto)' : ''), p.id))
    : [new Option('Primero configura un proveedor en el Game Center', '')]));
  $('#gen-btn').disabled = !activos.length;
  $('#form-reglas').contenido.value = reglas?.contenido ?? '';
  $('#reglas-version').textContent = reglas ? `(versión activa ${reglas.version})` : '';
  $('#gen-categorias').replaceChildren(...categorias.map(c =>
    el('label', { className: 'check' }, el('input', { type: 'checkbox', value: c.slug }), el('span', { textContent: c.nombre }))));
}

$('#form-reglas').addEventListener('submit', async e => {
  e.preventDefault();
  const r = await accion(() => ia({ accion: 'guardar_reglas', juego: 'caras_y_gestos', contenido: e.target.contenido.value }), null);
  if (r) { msg(`Reglas guardadas (versión ${r.version})`, 'ok'); await cargarIA(); }
});

function resultado(r) {
  const res = $('#gen-res');
  res.replaceChildren(`Se crearon ${r.creadas} palabra(s). Quedaron en "Pendientes" para que las revises y apruebes.` +
    (r.con_busqueda ? ` Usó ${r.fuentes} fuente(s) web.` : ' Sin búsqueda web: la IA generó las palabras por su cuenta.'));
  if (r.preguntas.length) {
    const lista = el('div', { className: 'lista' });
    const items = r.preguntas.map(q => {
      const t = el('div', { className: 'tarjeta' });
      const estado = el('strong');
      const acc = el('div', { className: 'acciones' });
      const resolver = async (nuevo, texto, ico) => {
        const { error } = await db.from('palabras').update({ estado: nuevo }).eq('id', q.id);
        if (error) return msg(error.code === '23514' ? 'No se puede aprobar: ' + error.message : 'Error: ' + error.message, 'error');
        acc.replaceChildren(); conIcono(estado, ico, texto); t.style.opacity = '.7'; msg('');
        return true;
      };
      const aprobar = boton('Aprobar y guardar', 'verde', () => resolver('aprobada', 'Aprobada: ya está en el banco', 'check'));
      const descartar = boton('Descartar', 'rojo', () => resolver('rechazada', 'Descartada', 'x'));
      acc.append(aprobar, descartar);
      t.append(el('h3', { textContent: titulo(q) }), el('div', { className: 'chips' }, chip(nombreCat(q.categoria)), chip(NIVEL[q.dificultad]), chip(q.tipo === 'cara' ? 'Cara' : 'Palabra')), acc, estado);
      lista.append(t);
      return { aprobar, descartar, acc };
    });
    const todas = el('div', { className: 'acciones' });
    if (items.length > 1) todas.append(
      boton('Aprobar todas', 'verde', () => items.forEach(i => i.acc.isConnected && i.aprobar.click())),
      boton('Descartar todas', 'rojo', () => items.forEach(i => i.acc.isConnected && i.descartar.click())));
    res.append(lista, todas, el('small', { textContent: 'Las descartadas no entran al banco; puedes recuperarlas en la pestaña "Rechazadas".' }));
  }
  if (r.descartadas.length) {
    res.append(el('div', { textContent: `Se descartaron ${r.descartadas.length}:` }));
    res.append(el('ul', {}, ...r.descartadas.map(d => el('li', { textContent: `«${d.titulo}» — ${d.motivo}` }))));
  }
}

$('#form-gen').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = $('#gen-btn');
  btn.disabled = true; btn.textContent = 'Generando… (puede tardar un minuto)'; $('#gen-res').textContent = '';
  const opciones = {};
  if (f.dificultad.value) opciones.dificultad = f.dificultad.value;
  if (f.tipo.value) opciones.tipo = f.tipo.value;
  const r = await accion(() => ia({
    accion: 'generar', juego: 'caras_y_gestos', n: Number(f.n.value), proveedor_id: f.proveedor_id.value || undefined, opciones,
    tematicas: [...document.querySelectorAll('#gen-categorias input:checked')].map(i => i.value), verificar: f.verificar.checked,
  }), null);
  btn.disabled = false; btn.textContent = 'Generar';
  if (r) resultado(r);
});

await montarAcceso(db, { alSesion: async () => { await cargarCategorias(); await abrirTab(tab); } });
