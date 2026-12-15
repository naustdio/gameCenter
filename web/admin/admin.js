// Administración común del Game Center: catálogo de juegos y proveedores de IA (compartidos por todos los juegos).
import { $, icono, crearDb, msg, boton, accion, llamarIA, ayudaLlave, montarAcceso } from '../shared/gc.js';

const db = await crearDb('game_center');
let tab = 'juegos';

// ---------- Pestañas ----------
async function abrirTab(nombre) {
  tab = nombre; msg('');
  document.querySelectorAll('#tabs .btn').forEach(b => b.classList.toggle('activa', b.dataset.tab === nombre));
  $('#vista-juegos').hidden = nombre !== 'juegos'; $('#vista-ia').hidden = nombre !== 'ia';
  if (nombre === 'juegos') await cargarJuegos(); else await cargarIA();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) abrirTab(b.dataset.tab); });

// ---------- Juegos ----------
async function cargarJuegos() {
  const { data, error } = await db.from('juegos').select('*').order('orden');
  if (error) return msg('No se pudo cargar el catálogo: ' + error.message, 'error');
  $('#vista-juegos').replaceChildren(...data.map(j => {
    const d = document.createElement('div'); d.className = 'tarjeta';
    const chips = document.createElement('div'); chips.className = 'chips';
    chips.append(Object.assign(document.createElement('span'), { className: 'chip', textContent: j.activo ? 'visible en el catálogo' : 'oculto' }));
    if (j.esquema) chips.append(Object.assign(document.createElement('span'), { className: 'chip', textContent: 'esquema ' + j.esquema }));
    const acc = document.createElement('div'); acc.className = 'acciones';
    acc.append(
      Object.assign(document.createElement('a'), { className: 'btn', href: '../' + j.ruta, textContent: 'Abrir juego' }),
      Object.assign(document.createElement('a'), { className: 'btn', href: '../' + j.ruta + 'admin.html', textContent: 'Administrar contenido' }),
      boton(j.activo ? 'Ocultar del catálogo' : 'Mostrar en el catálogo', j.activo ? 'rojo' : 'verde', () => accion(async () => {
        const { error: e } = await db.from('juegos').update({ activo: !j.activo }).eq('id', j.id);
        if (e) throw new Error(e.message);
        await cargarJuegos();
      }, 'Catálogo actualizado')));
    d.append(Object.assign(document.createElement('h3'), { textContent: j.nombre }), Object.assign(document.createElement('div'), { textContent: j.descripcion }), chips, acc);
    return d;
  }));
}

// ---------- IA: proveedores y buscador ----------
const PRESETS = {
  openai: { llave_url: 'https://platform.openai.com/api-keys', nombre: 'OpenAI', tipo: 'openai_compat', base_url: 'https://api.openai.com/v1', modelo: '', ayuda: 'Escribe el modelo que uses en tu cuenta de OpenAI.' },
  anthropic: { llave_url: 'https://console.anthropic.com/settings/keys', nombre: 'Anthropic', tipo: 'anthropic', base_url: 'https://api.anthropic.com/v1', modelo: 'claude-sonnet-5-5', ayuda: '' },
  deepseek: { llave_url: 'https://platform.deepseek.com/api_keys', nombre: 'DeepSeek', tipo: 'openai_compat', base_url: 'https://api.deepseek.com', modelo: 'deepseek-chat', ayuda: '' },
  openrouter: { llave_url: 'https://openrouter.ai/keys', nombre: 'OpenRouter', tipo: 'openai_compat', base_url: 'https://openrouter.ai/api/v1', modelo: '', ayuda: 'El modelo va como proveedor/modelo, por ejemplo deepseek/deepseek-chat.' },
  opencode_go: { llave_url: 'https://opencode.ai/docs/go/', nombre: 'OpenCode Go', tipo: 'openai_compat', base_url: 'https://opencode.ai/inference/go/v1', modelo: '', ayuda: 'Necesita suscripción activa a OpenCode Go; los modelos disponibles se listan en la URL base + /models. La dirección anterior (opencode.ai/zen/go/v1) también responde.' },
  personalizado: { llave_url: '', nombre: '', tipo: 'openai_compat', base_url: '', modelo: '', ayuda: 'Cualquier servicio compatible con OpenAI (por ejemplo un modelo local con http://localhost).' },
};
const BUSCADORES = {
  tavily: { url: 'https://app.tavily.com', extra: 'Cuenta gratis, sin tarjeta, con 1,000 créditos al mes. Entra, crea la cuenta y copia la llave del panel.' },
  brave: { url: 'https://api-dashboard.search.brave.com', extra: 'Crea una cuenta, activa el plan gratuito (incluye crédito mensual) y genera la llave en la sección "API Keys". Puede pedir una tarjeta.' },
};

$('#prov-preset').replaceChildren(...Object.entries(PRESETS).map(([k, v]) => new Option(v.nombre || 'Personalizado', k)));
$('#prov-preset').addEventListener('change', e => aplicarPreset(PRESETS[e.target.value]));
function aplicarPreset(p) {
  const f = $('#form-prov');
  f.nombre.value = p.nombre; f.tipo.value = p.tipo; f.base_url.value = p.base_url; f.modelo.value = p.modelo;
  $('#prov-ayuda').textContent = p.ayuda;
  ayudaLlave($('#prov-llave-ayuda'), p.llave_url ? 'Dónde conseguir la llave: ' : 'La llave te la da el servicio que uses.', p.llave_url);
}
let editandoId = null;
function resetProv() { editandoId = null; $('#form-prov').reset(); aplicarPreset(PRESETS[$('#prov-preset').value]); $('#prov-cancelar').hidden = true; $('#prov-guardar').textContent = 'Guardar proveedor'; }
$('#prov-cancelar').onclick = resetProv;
function ayudaBuscador() { const b = BUSCADORES[$('#form-bus').tipo.value]; ayudaLlave($('#bus-ayuda'), 'Esta llave es distinta a la de la IA. Dónde conseguirla: ', b.url, b.extra); }
$('#form-bus').tipo.addEventListener('change', ayudaBuscador);
ayudaBuscador();

async function cargarIA() {
  const [{ data: provs }, { data: buss }] = await Promise.all([
    db.from('ia_proveedores').select('*').order('nombre'),
    db.from('ia_buscadores').select('tipo,activo'),
  ]);
  $('#ia-lista').replaceChildren(...(provs ?? []).map(p => {
    const d = document.createElement('div'); d.className = 'tarjeta';
    const h = Object.assign(document.createElement('h3'), { textContent: p.nombre });
    if (p.predeterminado) h.append(' ', icono('star'), ' por defecto');
    if (!p.activo) h.append(' (inactivo)');
    d.append(h, Object.assign(document.createElement('div'), { textContent: `${p.tipo === 'anthropic' ? 'Anthropic' : 'Compatible OpenAI'} · ${p.modelo} · ${p.base_url} · llave ` }));
    d.lastChild.append(icono('check'));
    const acc = document.createElement('div'); acc.className = 'acciones';
    acc.append(
      boton('Probar', '', () => accion(async () => { const r = await llamarIA(db, { accion: 'probar_proveedor', id: p.id }); if (!r.ok) throw new Error('Falló la prueba: ' + r.error); return r; }, `${p.nombre}: conexión correcta`)),
      boton('Editar', '', () => editarProv(p)),
      boton('Borrar', 'rojo', () => confirm(`¿Borrar ${p.nombre} y su llave?`) && accion(async () => { await llamarIA(db, { accion: 'borrar_proveedor', id: p.id }); await cargarIA(); }, 'Proveedor borrado')));
    d.append(acc); return d;
  }));
  if (!(provs ?? []).length) $('#ia-lista').replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Aún no hay proveedores. Elige una plantilla, pega tu llave y guarda.' }));
  $('#bus-lista').replaceChildren(...(buss ?? []).map(b => {
    const d = document.createElement('div'); d.className = 'acciones';
    const sp = Object.assign(document.createElement('span'), { textContent: `${b.tipo === 'tavily' ? 'Tavily' : 'Brave Search'} · llave ` });
    sp.append(icono('check'), b.activo ? '' : ' (inactivo)');
    d.append(sp,
      boton('Quitar', 'rojo', () => accion(async () => { await llamarIA(db, { accion: 'borrar_buscador', tipo: b.tipo }); await cargarIA(); }, 'Buscador quitado')));
    return d;
  }));
  if (!(buss ?? []).length) $('#bus-lista').replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Sin buscador: la IA genera sin fuentes web y los puntajes son estimaciones que tú revisas al aprobar.' }));
  if (!editandoId) resetProv();
}
function editarProv(p) {
  editandoId = p.id;
  const f = $('#form-prov');
  f.nombre.value = p.nombre; f.tipo.value = p.tipo; f.base_url.value = p.base_url; f.modelo.value = p.modelo;
  f.activo.checked = p.activo; f.predeterminado.checked = p.predeterminado; f.api_key.value = '';
  $('#prov-cancelar').hidden = false; $('#prov-guardar').textContent = 'Guardar cambios'; f.scrollIntoView({ behavior: 'smooth' });
}
$('#form-prov').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const r = await accion(() => llamarIA(db, {
    accion: 'guardar_proveedor', id: editandoId ?? undefined, nombre: f.nombre.value.trim(), tipo: f.tipo.value, base_url: f.base_url.value.trim(),
    modelo: f.modelo.value.trim(), api_key: f.api_key.value || undefined, activo: f.activo.checked, predeterminado: f.predeterminado.checked,
  }), 'Proveedor guardado');
  f.api_key.value = '';          // la llave nunca se conserva en pantalla
  if (r) { editandoId = null; await cargarIA(); }
});
$('#form-bus').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const r = await accion(() => llamarIA(db, { accion: 'guardar_buscador', tipo: f.tipo.value, api_key: f.api_key.value }), 'Buscador guardado');
  f.api_key.value = '';
  if (r) await cargarIA();
});

await montarAcceso(db, { alSesion: () => abrirTab(tab) });
