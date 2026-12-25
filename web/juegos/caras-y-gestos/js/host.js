// Anfitrión de Caras y Gestos: menú, configuración, registro, turnos y final.
// El motor (engine.js) decide las reglas; aquí solo se conectan la pantalla, la sala (TV y celulares) y los relojes.
// Privacidad: la palabra en juego solo sale por el canal privado del actor (crearCanalJugador); la instantánea pública nunca la trae.
import * as E from './engine.js';
import { cargarBanco, crearCola, store, estadoBanco } from './sources.js';
import { sonar, detener, configurarAudio } from './audio.js';
import { confetti } from '../../../shared/confetti.js';
import { crearCanalLocal, crearCanalRealtime, crearCanalJugador, codigoSala, esIdPrivado, LARGO_LINEA, LARGO_LOCAL } from './red.js';
import { instantaneaPublica, mensajesPrivados as M, validarJuicio, validarListo } from './canal.js';
import { crearDb, conIcono, icono } from '../../../shared/gc.js';
import { pintarPasos, pintarMarcador, pintarPalabras, aplicarApariencia, etiquetaActor, plural, textoPalabra, detalleResumen, textoRonda } from './vista.js';
import { cargarConfig, guardarConfig, normalizar, TEMAS } from './config.js';

const $ = s => document.querySelector(s);
const CLAVE_PARTIDA = 'cg_partida', MAX_CELULARES = 48;
let banco = [], colas = null, g = null, config = cargarConfig();      // colas: { general, cara }
const colaDe = mod => colas[E.tipoDeModalidad(mod)];
let registroAbierto = false;           // solo mientras está abierta la pantalla de registro entran integrantes nuevos desde los celulares
let verPalabra = false, empezando = false, avanzando = false, cierreT = null;   // cierreT: cierre diferido del turno (modo palabra y rebote)

// --- Reloj del turno (uno solo). Con fecha límite: no se atrasa aunque la pestaña se frene un momento. ---
let relojT = null, relojSeg = 0, relojFin = 0, relojPausa = false, relojTic = false;
// --- Cuenta regresiva entre turnos (entreTurnos 'auto') ---
let entreT = null, entreSeg = 0, entrePausa = false;

// --- Sala con la pantalla pública y los celulares ---
let canal = null, canalModo = null, sala = '', dbRealtime = null, estadoCanal = 'conectado', salaVisible = true, publicoAbierto = false, celularesEnLinea = 0;
const privados = new Map();            // jugadorId -> { id, canal, equipo, miembro }: el jugadorId SOLO vive en la memoria del anfitrión (nunca en las instantáneas públicas)
const enLinea = () => config.pantalla === 'linea';
const enviar = m => canal?.enviar(m);

function salaGuardada(linea) {
  const k = linea ? 'cg_sala_linea' : 'cg_sala_local';
  let c = null; try { c = sessionStorage.getItem(k); } catch { /* sin storage */ }
  if (!c) { c = codigoSala(linea ? LARGO_LINEA : LARGO_LOCAL); try { sessionStorage.setItem(k, c); } catch { /* sin storage */ } }
  return c;
}
function cerrarPrivados() { for (const p of privados.values()) p.canal.cerrar(); privados.clear(); }
async function abrirCanal() {
  const modo = enLinea() ? 'linea' : 'local';
  if (canal && canalModo === modo) return;
  canal?.cerrar(); cerrarPrivados(); canalModo = modo;
  publicoAbierto = false; celularesEnLinea = 0; estadoCanal = 'conectado'; salaVisible = true;
  sala = salaGuardada(enLinea());
  if (enLinea()) { dbRealtime ??= await crearDb(); canal = crearCanalRealtime(dbRealtime, sala); }
  else canal = crearCanalLocal(sala);
  canal.alPresencia((hay, roles) => {
    publicoAbierto = hay; celularesEnLinea = roles.filter(r => r === 'jugador').length;
    marcarPublica();
    if (g && (hay || celularesEnLinea)) emitir();      // quien entra necesita el estado actual
  });
  canal.alRecibir(m => { if (m?.t === 'registro') registroDeCelular(m); });
  canal.alEstado(e => { estadoCanal = e; marcarPublica(); });
  marcarPublica();
}
const urlPublica = () => new URL(`publico.html?sala=${sala}`, location.href).href;
const urlSinCodigo = () => new URL('publico.html', location.href).href;
const urlRegistro = () => new URL(`jugador.html?sala=${sala}`, location.href).href;
function abrirPublica() {
  if (enLinea()) { salaVisible = true; marcarPublica(); }
  else window.open(urlPublica(), 'cg-publica', 'popup,width=1280,height=720');
}
function marcarPublica() {
  let ico = 'television', txt;
  if (!canal) txt = 'Sin pantalla pública';
  else if (enLinea()) { if (estadoCanal === 'error') [ico, txt] = ['warning', 'Sin conexión con el Game Center']; else txt = publicoAbierto ? `Pantalla conectada (sala ${sala})` : `Esperando la pantalla… sala ${sala}`; }
  else txt = publicoAbierto ? 'Pantalla pública conectada' : 'Sin pantalla pública';
  const cel = canal && enLinea() && celularesEnLinea ? ` · ${plural(celularesEnLinea, 'celular', 'celulares')}` : '';
  for (const el of [$('#estado-publica'), $('#reg-estado')]) conIcono(el, ico, txt + cel);
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const aviso = 'Estás abriendo el juego como "localhost": en la TV y en los celulares ese nombre no funciona. Cambia "localhost" por la dirección IP de esta computadora (Ajustes del Sistema → Red → Detalles), por ejemplo 192.168.1.20:8000.';
  const panel = $('#sala-linea');
  panel.hidden = !(canal && enLinea() && !publicoAbierto && salaVisible);
  if (!panel.hidden) {
    $('#sala-url').textContent = urlSinCodigo(); $('#sala-codigo').textContent = sala;
    $('#sala-aviso').hidden = !local; $('#sala-aviso').textContent = local ? aviso : '';
  }
  const linea = !!canal && enLinea();
  $('#reg-sala').hidden = !linea; $('#reg-local').hidden = linea;
  if (linea) {
    $('#reg-codigo').textContent = sala; $('#reg-url-tv').textContent = urlSinCodigo(); $('#reg-url-cel').textContent = urlRegistro();
    $('#reg-sala-aviso').hidden = !local; $('#reg-sala-aviso').textContent = local ? aviso : '';
  }
}
// El portapapeles solo existe en páginas seguras (https o localhost); en http://IP se muestra el enlace para copiarlo a mano.
async function copiar(url, boton, aQuien) {
  try { await navigator.clipboard.writeText(url); const t = boton.textContent; boton.textContent = '¡Copiado!'; setTimeout(() => { boton.textContent = t; }, 1500); }
  catch { prompt(`Copia este enlace (Cmd + C) y ábrelo en ${aQuien}:`, url); }
}
$('#sala-copiar').onclick = () => copiar(urlPublica(), $('#sala-copiar'), 'la TV');
$('#reg-copiar-tv').onclick = () => copiar(urlPublica(), $('#reg-copiar-tv'), 'la TV');
$('#reg-copiar-cel').onclick = () => copiar(urlRegistro(), $('#reg-copiar-cel'), 'cada celular');

// --- Lo que viaja a la TV y a los celulares ---
const entreActiva = () => !!entreT;
const ui = () => ({
  tema: config.tema, fuente: config.fuente, volumen: config.volumen, silencio: config.silencio, registro: registroAbierto,
  pausa: relojPausa, guiado: config.modoGuiado, entre: entreActiva() ? { seg: entreSeg, pausa: entrePausa } : null,
});
function emitir() {
  if (!g) return;
  enviar({ t: 'estado', ...instantaneaPublica(g, ui()) });
  pintarBarra();
}
function segundosVisibles() { return g?.turno?.fase === 'actuando' ? (relojT ? relojSeg : g.turno.restante) : g?.turno?.fase === 'resumen' && entreActiva() ? entreSeg : undefined; }
function pintarBarra() {
  if (!g) return;
  pintarPasos($('#pasos'), E.pasoActual(g, { registro: registroAbierto }));
  $('#que-sigue').textContent = E.queSigue(g, { seg: segundosVisibles(), registro: registroAbierto });
}
function sfx(n, parar = false) {
  if (!publicoAbierto) parar ? detener(n) : sonar(n);       // con la TV conectada el sonido sale por la TV
  enviar({ t: 'sfx', n, parar });
}
function guardarPartida() {
  if (registroAbierto || !g || g.fase === 'final') return;      // un registro a medias no debe pisar la partida guardada
  const cel = [...privados.values()].filter(p => p.miembro && g.equipos[p.equipo]?.miembros.includes(p.miembro)).map(p => ({ id: p.id, equipo: p.equipo, indice: g.equipos[p.equipo].miembros.indexOf(p.miembro) }));
  try { localStorage.setItem(CLAVE_PARTIDA, JSON.stringify({ g, config, cel })); } catch { /* sin storage */ }
}
function ir(id) {
  window.scrollTo(0, 0);
  document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id));
  $('#barra').hidden = !['registro', 'juego', 'final'].includes(id);
  if (id !== 'registro') registroAbierto = false;
  if (id !== 'juego') { detenerReloj(); detenerEntre(); clearTimeout(cierreT); }        // sin relojes sueltos al salir de la pantalla
}
document.addEventListener('click', e => { const t = e.target.closest('[data-ir]'); if (t) ir(t.dataset.ir); });

// --- Configuración ---
const filaEquipo = i => Object.assign(document.createElement('div'), { className: 'fila5', innerHTML: `<input name="eq${i}" maxlength="20" aria-label="Nombre del equipo ${i + 1}"><input name="col${i}" type="color" aria-label="Color del equipo ${i + 1}">` });
const checkNivel = (valor, texto, marcado, nombre) => {
  const l = document.createElement('label'); l.className = 'check'; l.innerHTML = '<input type="checkbox"><span></span>';
  const i = l.querySelector('input'); i.value = valor; i.name = nombre; i.checked = marcado; l.querySelector('span').textContent = texto; return l;
};
const NOMBRE_NIVEL = { facil: 'Fáciles (1 punto)', media: 'Medias (2 puntos)', dificil: 'Difíciles (3 puntos)' };
function escribirForm(c) {
  const f = $('#form-config');
  $('#equipos').replaceChildren(...[0, 1].map(filaEquipo));
  [0, 1].forEach(i => { f['eq' + i].value = c.equipos[i].nombre; f['col' + i].value = c.equipos[i].color; });
  for (const k of ['segundos', 'rondas', 'bonoSeg', 'entreTurnos', 'entreSeg', 'pantalla', 'volumen', 'tema', 'fuente', 'modo', 'finPor', 'meta', 'reboteSeg']) f[k].value = c[k];
  for (const k of ['modoGuiado', 'penalizaSalto', 'silencio', 'rebote']) f[k].checked = c[k];
  $('#modalidades').replaceChildren(...Object.entries(E.MODALIDADES).map(([m, d]) => checkNivel(m, d.nombre, c.modalidades.includes(m), 'modalidad-hab')));
  f.modalidad.replaceChildren(new Option('Al azar entre las marcadas', 'azar'), ...Object.entries(E.MODALIDADES).map(([m, d]) => new Option(`Siempre: ${d.nombre}`, m)));
  f.modalidad.value = c.modalidad;
  sincronizarForm();
  $('#niveles').replaceChildren(...E.NIVELES.map(n => checkNivel(n, NOMBRE_NIVEL[n], c.niveles.includes(n), 'nivel')));
  $('#categorias').querySelectorAll('input').forEach(i => { i.checked = c.categorias.includes(i.value); });
}
function leerForm() {
  const f = $('#form-config');
  return normalizar({
    equipos: [0, 1].map(i => ({ nombre: f['eq' + i].value.trim(), color: f['col' + i].value, miembros: config.equipos[i]?.miembros, capitan: config.equipos[i]?.capitan })),   // el registro sobrevive a una nueva partida
    segundos: f.segundos.value, rondas: f.rondas.value, bonoSeg: f.bonoSeg.value, penalizaSalto: f.penalizaSalto.checked, modoGuiado: f.modoGuiado.checked,
    entreTurnos: f.entreTurnos.value, entreSeg: f.entreSeg.value,
    modo: f.modo.value, finPor: f.finPor.value, meta: f.meta.value, rebote: f.rebote.checked, reboteSeg: f.reboteSeg.value,
    modalidades: [...document.querySelectorAll('#modalidades input:checked')].map(i => i.value), modalidad: f.modalidad.value,
    categorias: [...document.querySelectorAll('#categorias input:checked')].map(i => i.value), niveles: [...document.querySelectorAll('#niveles input:checked')].map(i => i.value),
    pantalla: f.pantalla.value, volumen: f.volumen.value, silencio: f.silencio.checked, tema: f.tema.value, fuente: f.fuente.value,
  });
}
// Muestra solo lo que aplica al modo elegido: meta o rondas, segundos del rebote, y la modalidad fija solo entre las marcadas.
function sincronizarForm() {
  const f = $('#form-config'), puntos = f.finPor.value === 'puntos';
  $('#lbl-segundos').textContent = f.modo.value === 'palabra' ? 'para adivinar la palabra' : 'por turno';
  $('#lbl-rondas').hidden = puntos; $('#lbl-meta').hidden = !puntos; $('#ayuda-fin').hidden = !puntos;
  $('#lbl-reboteSeg').hidden = $('#ayuda-rebote').hidden = !f.rebote.checked;
  const marcadas = [...document.querySelectorAll('#modalidades input:checked')].map(i => i.value);
  for (const o of f.modalidad.options) o.disabled = o.value !== 'azar' && !marcadas.includes(o.value);
  if (f.modalidad.selectedOptions[0]?.disabled) f.modalidad.value = 'azar';
}
$('#form-config').addEventListener('input', () => { sincronizarForm(); aplicarApariencia(leerForm()); });
$('#btn-historial').onclick = () => { store.set('cg_jugadas', '[]'); mostrarAviso('Historial reiniciado: todas las palabras pueden volver a salir.'); };
$('#btn-publica-config').onclick = async () => { config = leerForm(); try { await abrirCanal(); abrirPublica(); } catch { mostrarAviso('No se pudo preparar la pantalla pública en línea. ¿Está encendido el Game Center?'); } };
$('#btn-publica').onclick = abrirPublica;
function mostrarAviso(t) { const a = $('#aviso'); a.textContent = t; a.hidden = !t; }

async function init() {
  for (const [k, v] of Object.entries(TEMAS)) $('select[name=tema]').add(new Option(v, k));
  try {
    banco = await cargarBanco();
    $('#n-banco').textContent = `${banco.filter(p => p.tipo === 'general').length} palabras y ${banco.filter(p => p.tipo === 'cara').length} caras · ${{ supabase: 'Game Center', cache: 'copia guardada', local: 'local' }[estadoBanco.origen]}`;
  } catch { $('#n-banco').textContent = '0'; mostrarAviso('No se pudo cargar el banco de palabras.'); }
  const cats = [...new Set(banco.filter(p => p.tipo === 'general').map(p => p.categoria).filter(Boolean))].sort((a, b) => (estadoBanco.categorias[a] || a).localeCompare(estadoBanco.categorias[b] || b, 'es'));
  $('#categorias').replaceChildren(...cats.map(c => checkNivel(c, estadoBanco.categorias[c] || c, config.categorias.includes(c), 'categoria')));
  escribirForm(config);
  aplicarApariencia(config);
  marcarPublica();
  try { if (localStorage.getItem(CLAVE_PARTIDA)) $('#btn-continuar').hidden = false; } catch { /* sin storage */ }
}

// Una cola por tipo de palabra; null si falta alguna que las modalidades marcadas necesitan (el texto del problema se arma en `falta`).
function armarColas(c) {
  const general = crearCola(banco, c), cara = crearCola(banco, c, { tipo: 'cara' });
  if (c.modalidades.some(m => E.tipoDeModalidad(m) === 'general') && !general.total) return { falta: 'No hay palabras con esos filtros: revisa la dificultad y las categorías.' };
  if (c.modalidades.includes('caras') && !cara.total) return { falta: 'No hay palabras de caras con esa dificultad: marca más niveles o quita «Caras y emojis».' };
  return { colas: { general, cara } };
}

$('#form-config').addEventListener('submit', async e => {
  e.preventDefault();
  config = leerForm();
  const armadas = armarColas(config);
  if (!armadas.colas) return mostrarAviso(armadas.falta);
  colas = armadas.colas;
  mostrarAviso('');
  guardarConfig(config);
  try { await abrirCanal(); } catch { return mostrarAviso('No se pudo preparar la pantalla pública en línea. ¿Está encendido el Game Center?'); }
  detenerReloj(); detenerEntre(); cerrarPrivados();
  const { equipos, segundos, rondas, bonoSeg, penalizaSalto, entreTurnos, entreSeg, modoGuiado, modo, finPor, meta, rebote, reboteSeg, modalidades, modalidad } = config;
  g = E.nuevaPartida({ equipos, segundos, rondas, bonoSeg, penalizaSalto, entreTurnos, entreSeg, modoGuiado, modo, finPor, meta, rebote, reboteSeg, modalidades, modalidad });
  iniciarRegistro();
});

$('#btn-continuar').onclick = async () => {
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_PARTIDA));
    config = normalizar(guardada.config); g = guardada.g;
    colas = armarColas(config).colas;
    if (!g?.turno || g.fase !== 'turno' || !colas) throw new Error('inválida');
    g.config = { ...E.nuevaPartida({}).config, ...g.config }; g.turno.modo ??= g.config.modo; g.turno.modalidad ??= 'gestos'; g.turno.rebote ??= null;      // partidas guardadas antes de las variantes
    await abrirCanal();
    for (const c of guardada.cel ?? []) { const m = g.equipos[c.equipo]?.miembros[c.indice]; if (m && esIdPrivado(c.id)) { const p = abrirPrivado(c.id); p.equipo = c.equipo; p.miembro = m; } }
  } catch { try { localStorage.removeItem(CLAVE_PARTIDA); } catch { /* sin storage */ } $('#btn-continuar').hidden = true; return; }
  prepararJuego();
  const t = g.turno;
  if (t.fase === 'actuando' || t.fase === 'rebote') {          // el reloj queda en pausa: el anfitrión decide cuándo seguir
    if (t.actual) t.actual.desde = Date.now();
    if (config.modoGuiado || t.fase === 'rebote') { arrancarReloj(t.restante); pausarReloj(); }
  }
  if (t.fase === 'resumen') iniciarEntre();
  render(); enviarPrivadoActor();
};

function prepararJuego() {
  aplicarApariencia(config);
  configurarAudio({ volumen: config.volumen, silencio: config.silencio });
  verPalabra = false;
  ir('juego');
  if (!publicoAbierto) abrirPublica();
}

// ---------- Registro de integrantes ----------
// Mientras `registroAbierto` el anfitrión captura a los jugadores y los celulares mandan {t:'registro', equipo, nombre, jugadorId}.
// Después de empezar la partida el registro queda cerrado: solo se reconocen celulares ya anotados (por nombre).
function iniciarRegistro() {
  aplicarApariencia(config);
  configurarAudio({ volumen: config.volumen, silencio: config.silencio });
  ir('registro');
  registroAbierto = true;
  $('#reg-aviso').hidden = true;
  pintarRegistro();
  marcarPublica();
  emitir();
  if (!publicoAbierto) abrirPublica();
}
function guardarRoster() {
  g.equipos.forEach((e, i) => { if (config.equipos[i]) { config.equipos[i].miembros = e.miembros.map(m => ({ nombre: m.nombre })); config.equipos[i].capitan = e.capitan; } });
  guardarConfig(config);
}
// 'ok' | 'vacio' | 'repetido' | 'lleno'. Repetido = mismo nombre (sin importar mayúsculas) en el mismo equipo.
function agregarIntegrante(i, nombre) {
  const e = g.equipos[i], n = E.limpiarNombre(nombre);
  if (!n) return 'vacio';
  if (e.miembros.some(m => m.nombre.toLowerCase() === n.toLowerCase())) return 'repetido';
  return E.agregarMiembro(e, n) ? 'ok' : 'lleno';
}
function avisoRegistro(t) { const a = $('#reg-aviso'); a.textContent = t; a.hidden = !t; }
function cambioRoster() { guardarRoster(); emitir(); pintarRegistro(); }

// ---- Canal privado de cada jugador registrado desde su celular ----
function abrirPrivado(id) {
  let p = privados.get(id);
  if (p) return p;
  p = { id, canal: crearCanalJugador(enLinea() ? dbRealtime : null, sala, id), equipo: null, miembro: null };
  p.canal.alRecibir(m => alPrivado(p, m));
  privados.set(id, p);
  return p;
}
const miIndice = p => (p.miembro && g?.equipos[p.equipo] ? g.equipos[p.equipo].miembros.indexOf(p.miembro) : -1);
const esActor = p => !!g?.turno && g.fase === 'turno' && miIndice(p) >= 0 && p.equipo === g.turno.equipo && miIndice(p) === g.turno.actor.indice;
const actorPrivado = () => [...privados.values()].find(esActor) ?? null;
function responderRegistro(p, motivo) {
  const e = g.equipos[p.equipo], i = miIndice(p);
  p.canal.enviar({ t: 'registrado', ok: !motivo, motivo: motivo ?? null, equipo: p.equipo, nombre: i >= 0 ? e.miembros[i].nombre : null, capitan: i >= 0 && i === e.capitan });
}
function registroDeCelular(m) {
  if (!g || !Number.isInteger(m.equipo) || m.equipo < 0 || m.equipo >= g.equipos.length || typeof m.nombre !== 'string' || !esIdPrivado(m.jugadorId)) return;
  const n = E.limpiarNombre(m.nombre);
  if (!n || (!privados.has(m.jugadorId) && privados.size >= MAX_CELULARES)) return;
  const p = abrirPrivado(m.jugadorId), e = g.equipos[m.equipo];
  let motivo = null, cambio = false;
  if (!(p.miembro && p.equipo === m.equipo && e.miembros.includes(p.miembro))) {
    p.miembro = null; p.equipo = m.equipo;
    const existente = e.miembros.find(x => x.nombre.toLowerCase() === n.toLowerCase());
    if (existente) {                       // un nombre que ya estaba anotado: el celular lo reclama si nadie más lo tiene (así se reconectan tras reiniciar el anfitrión)
      if ([...privados.values()].some(q => q !== p && q.miembro === existente)) motivo = 'repetido'; else p.miembro = existente;
    } else if (!registroAbierto) motivo = 'cerrado';
    else if (!E.agregarMiembro(e, n)) motivo = 'lleno';
    else { p.miembro = e.miembros.at(-1); cambio = true; }
  }
  if (cambio) { guardarRoster(); pintarRegistro(); }
  emitir();
  responderRegistro(p, motivo);
  if (!motivo) enviarPrivado(p);
}
function quitarIntegrante(e, j) {
  const m = e.miembros[j];
  E.quitarMiembro(e, j);
  for (const p of privados.values()) if (p.miembro === m) { p.miembro = null; p.canal.enviar({ t: 'registrado', ok: false, motivo: 'quitado', equipo: p.equipo, nombre: null, capitan: false }); }
}
function alPrivado(p, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hola') { if (p.miembro) responderRegistro(p, null); enviarPrivado(p); return; }
  if (!g?.turno || !esActor(p)) return;
  if (m.t === 'listo') { if (validarListo(m, g.turno.id)) empezar(); }
  else if (m.t === 'juicio') {
    const accion = validarJuicio(m, g.turno.id, g.turno.actual?.id ?? null);
    if (accion) juzgar(accion, g.turno.actual.id); else enviarPrivado(p);       // juicio viejo o repetido: se ignora y el celular recibe lo vigente
  }
}
// Estado privado vigente del actor (turno, palabra y reloj). A quien no es el actor no se le manda nada.
function enviarPrivado(p) {
  if (!esActor(p)) return;
  const t = g.turno;
  p.canal.enviar(M.turno(g));
  if (t.fase === 'actuando') {
    const w = M.palabra(g); if (w) p.canal.enviar(w);
    p.canal.enviar(relojPrivado());
  } else if (t.fase === 'resumen') p.canal.enviar(M.fin(g));
}
const enviarPrivadoActor = () => { const p = actorPrivado(); if (p) enviarPrivado(p); };
const relojPrivado = () => ({ ...M.reloj(relojT || relojPausa ? relojSeg : g.turno.restante), turnoId: g.turno.id, palabraId: g.turno.actual?.id ?? null, pausa: relojPausa });

function tarjetaRegistro(e, i) {
  const card = document.createElement('section'), cab = document.createElement('div'), h = document.createElement('h3'), cuenta = document.createElement('small'), ul = document.createElement('ul');
  card.className = 'reg-fam'; card.style.setProperty('--c', e.color); card.dataset.fam = i;
  cab.className = 'reg-cab';
  const nomEq = Object.assign(document.createElement('input'), { type: 'text', className: 'reg-fam-nombre', value: e.nombre, maxLength: E.MAX_EQUIPO });
  nomEq.setAttribute('aria-label', `Nombre del equipo ${i + 1}`);
  nomEq.onchange = () => {      // el nombre se cambia aquí mismo, sin repintar (no se pierde el foco)
    const t = E.limpiarNombre(nomEq.value).slice(0, E.MAX_EQUIPO); if (t) { e.nombre = t; if (config.equipos[i]) config.equipos[i].nombre = t; guardarConfig(config); emitir(); }
    nomEq.value = e.nombre;
  };
  h.append(nomEq);
  cuenta.textContent = `${e.miembros.length} de ${E.MAX_MIEMBROS}`;
  cab.append(h, cuenta);
  ul.className = 'reg-lista';
  ul.append(...e.miembros.map((m, j) => {
    const li = document.createElement('li'), cap = j === e.capitan;
    li.className = 'reg-fila' + (cap ? ' capitan' : '');
    const estrella = Object.assign(document.createElement('button'), { type: 'button', className: 'btn reg-cap', title: cap ? 'Capitán' : 'Hacer capitán' });
    estrella.setAttribute('aria-pressed', String(cap)); estrella.setAttribute('aria-label', cap ? `${m.nombre} es el capitán` : `Hacer capitán a ${m.nombre}`);
    estrella.append(icono('star')); estrella.onclick = () => { E.ponerCapitan(e, j); cambioRoster(); };
    const nombre = Object.assign(document.createElement('input'), { type: 'text', className: 'reg-nombre', value: m.nombre, maxLength: E.MAX_NOMBRE });
    nombre.setAttribute('aria-label', `Nombre del integrante ${j + 1} de ${e.nombre}`);
    nombre.onchange = () => {      // sin repintar: así no se pierde el clic que provocó el cambio (p. ej. el de "Quitar")
      const n = E.limpiarNombre(nombre.value); if (n) m.nombre = n;
      nombre.value = m.nombre; guardarRoster(); emitir();
    };
    const quitar = Object.assign(document.createElement('button'), { type: 'button', className: 'btn reg-quitar', title: 'Quitar' });
    quitar.setAttribute('aria-label', `Quitar a ${m.nombre}`); quitar.append(icono('x')); quitar.onclick = () => { quitarIntegrante(e, j); avisoRegistro(''); cambioRoster(); };
    li.append(estrella, nombre, quitar);
    return li;
  }));
  if (!e.miembros.length) ul.append(Object.assign(document.createElement('li'), { className: 'reg-vacio', textContent: 'Todavía no hay integrantes (puedes empezar sin ellos).' }));
  const form = document.createElement('form'), etiqueta = document.createElement('label'), campo = Object.assign(document.createElement('input'), { type: 'text', name: 'nombre', maxLength: E.MAX_NOMBRE, autocomplete: 'off' });
  form.className = 'reg-add'; etiqueta.append('Agregar integrante', campo);
  const mas = Object.assign(document.createElement('button'), { className: 'btn' }); mas.append(icono('plus'), ' Agregar');
  campo.disabled = mas.disabled = e.miembros.length >= E.MAX_MIEMBROS;
  form.append(etiqueta, mas);
  form.onsubmit = ev => {
    ev.preventDefault();
    const r = agregarIntegrante(i, campo.value);
    if (r === 'ok') { campo.value = ''; avisoRegistro(''); guardarRoster(); emitir(); pintarRegistro(); $('#registro-fams').children[i]?.querySelector('.reg-add input')?.focus(); }
    else avisoRegistro({ vacio: 'Escribe un nombre.', repetido: `${E.limpiarNombre(campo.value)} ya está registrado en ${e.nombre}.`, lleno: `${e.nombre} ya tiene ${E.MAX_MIEMBROS} integrantes.` }[r]);
  };
  card.append(cab, ul, form);
  return card;
}
// Se repinta entero cada vez que cambia algo (también cuando llega un registro de celular); lo que se está escribiendo y dónde está el cursor se conserva.
function pintarRegistro() {
  const cont = $('#registro-fams'), act = document.activeElement, li = act?.closest?.('li');
  const foco = act && cont.contains(act) && act.matches('input')
    ? { fam: +act.closest('.reg-fam').dataset.fam, fila: li ? [...li.parentElement.children].indexOf(li) : -1, nombreEq: act.classList.contains('reg-fam-nombre'), ini: act.selectionStart, fin: act.selectionEnd } : null;
  const escritos = [...cont.querySelectorAll('.reg-fam')].map(c => ({ eq: c.querySelector('.reg-fam-nombre')?.value, add: c.querySelector('.reg-add input')?.value ?? '', nombres: [...c.querySelectorAll('.reg-nombre')].map(i => i.value) }));
  cont.replaceChildren(...g.equipos.map(tarjetaRegistro));
  escritos.forEach((x, i) => {
    const c = cont.children[i]; if (!c) return;
    c.querySelector('.reg-add input').value = x.add;
    if (foco?.nombreEq && foco.fam === i && x.eq !== undefined) c.querySelector('.reg-fam-nombre').value = x.eq;      // lo que se está tecleando en el nombre del equipo
    if (x.nombres.length === g.equipos[i].miembros.length) c.querySelectorAll('.reg-nombre').forEach((inp, j) => { inp.value = x.nombres[j]; });
  });
  if (foco) {
    const c = cont.children[foco.fam], inp = foco.nombreEq ? c?.querySelector('.reg-fam-nombre') : foco.fila >= 0 ? c?.querySelectorAll('.reg-nombre')[foco.fila] : c?.querySelector('.reg-add input');
    if (inp) { inp.focus(); inp.setSelectionRange?.(foco.ini, foco.fin); }
  }
}
$('#btn-empezar').onclick = () => {
  registroAbierto = false;
  guardarRoster();
  E.iniciarPartida(g);
  prepararJuego();
  render(); enviarPrivadoActor();
};

// ---------- Relojes ----------
function difundirReloj() {
  enviar({ t: 'reloj', seg: relojSeg, pausa: relojPausa });
  const p = g?.turno ? actorPrivado() : null;
  if (p) p.canal.enviar(relojPrivado());
}
function tictac() { if (relojSeg <= 3 && relojSeg > 0 && !relojTic) { relojTic = true; sfx('timer'); } }
function detenerReloj() {
  const activo = !!relojT;
  if (relojT) { clearInterval(relojT); relojT = null; }
  if (relojTic) { relojTic = false; sfx('timer', true); }
  relojPausa = false;
  if (activo) enviar({ t: 'reloj', seg: null });
}
function arrancarReloj(seg) {
  detenerReloj();
  relojSeg = seg; relojFin = Date.now() + seg * 1000; relojPausa = false;
  relojT = setInterval(tic, 250);
  difundirReloj();
}
function tic() {
  if (relojPausa || !g?.turno) return;
  const s = Math.max(0, Math.ceil((relojFin - Date.now()) / 1000));
  if (s !== relojSeg) { relojSeg = s; E.ponerRestante(g, s); difundirReloj(); tictac(); pintarTurno(); pintarBarra(); }
  if (s <= 0) agotado();
}
function pausarReloj() { if (!relojT || relojPausa) return; relojPausa = true; if (relojTic) { relojTic = false; sfx('timer', true); } difundirReloj(); }
function reanudarReloj() { if (!relojT || !relojPausa) return; relojFin = Date.now() + relojSeg * 1000; relojPausa = false; difundirReloj(); }
const enJuego = () => g?.fase === 'turno' && (g.turno?.fase === 'actuando' || g.turno?.fase === 'rebote');
function alternarReloj() {
  if (!enJuego()) return;
  if (!relojT) { if (g.turno.restante > 0) arrancarReloj(g.turno.restante); }     // modo manual: el anfitrión inicia el reloj
  else if (relojPausa) reanudarReloj(); else pausarReloj();
  render();
}
// Llegó a cero. Juego guiado: se cierra solo. Modo manual: el reloj se detiene y el anfitrión cierra el turno.
function agotado() {
  if (!g?.turno || !enJuego()) return detenerReloj();
  E.ponerRestante(g, 0); relojSeg = 0;
  if (g.turno.fase === 'rebote') return cerrarTurno(true);                    // se acabó el rebote: nadie robó la palabra
  if (E.abrirRebote(g)) {                                                      // el otro equipo tiene unos segundos para robar la palabra en curso
    sfx('rebote'); enviar({ t: 'aviso', tipo: 'rebote', seg: 2 });
    arrancarReloj(g.config.reboteSeg); verPalabra = false;
    render(); enviarPrivadoActor();
    return;
  }
  if (config.modoGuiado) return cerrarTurno(true);
  if (relojT) { clearInterval(relojT); relojT = null; }
  if (relojTic) { relojTic = false; sfx('timer', true); }
  enviar({ t: 'reloj', seg: 0 }); enviar({ t: 'aviso', tipo: 'tiempo', seg: 2.5 }); sfx('incorrecto');
  const p = actorPrivado(); if (p) p.canal.enviar(relojPrivado());
  render();
}

// ---------- Turno ----------
// Empieza el turno: la primera palabra va al celular del actor (si lo tiene) y, en el juego guiado, arranca el reloj.
async function empezar() {
  if (!g?.turno || g.turno.fase !== 'listo' || empezando) return;
  empezando = true;
  try {
    const turnoId = g.turno.id, p = await colaDe(g.turno.modalidad).siguiente();
    if (!p) return mostrarToast('No hay palabras disponibles.');
    if (g.turno?.id !== turnoId || !E.empezarTurno(g, p)) return;
    verPalabra = false;
    sfx('inicio');
    if (config.modoGuiado) arrancarReloj(g.config.segundos);
    render(); enviarPrivadoActor();
  } finally { empezando = false; }
}
// Juez doble (botones del anfitrión o celular del actor): la primera acción sobre una palabra cuenta; las demás ya no la encuentran como vigente.
async function juzgar(accion, palabraId) {
  const a = g?.turno?.actual;
  if (!a || !enJuego() || a.id !== String(palabraId) || relojPausa) return false;
  const turnoId = g.turno.id, rebote = g.turno.fase === 'rebote';
  const ok = accion === 'acertada' ? E.acertar(g, a.id, (Date.now() - a.desde) / 1000) : E.saltar(g, a.id);
  if (!ok) return false;
  if (accion === 'acertada') sfx(rebote ? 'robo' : 'correcto');
  if (E.cierreAutomatico(g)) {               // una sola palabra (o rebote): el reloj se detiene y la TV alcanza a ver el revelado antes del resumen
    detenerReloj(); render();
    clearTimeout(cierreT); cierreT = setTimeout(() => { if (g?.turno?.id === turnoId) cerrarTurno(false); }, 2600);
    return true;
  }
  render();                                  // la TV ve el resultado de inmediato; la siguiente palabra llega en cuanto se saca de la cola
  const p = await colaDe(g.turno.modalidad).siguiente();
  if (g?.turno?.id !== turnoId || g.turno.fase !== 'actuando') return true;
  if (!p) { cerrarTurno(false); return true; }
  E.siguientePalabra(g, p);
  render(); enviarPrivadoActor();
  return true;
}
function cerrarTurno(porTiempo) {
  if (!enJuego()) return;
  clearTimeout(cierreT); detenerReloj();
  E.tiempoAgotado(g); E.cerrarTurno(g);
  verPalabra = false;
  if (porTiempo) { enviar({ t: 'aviso', tipo: 'tiempo', seg: 2.5 }); sfx('incorrecto'); }
  render(); enviarPrivadoActor();
  iniciarEntre();
}
function siguiente() {
  if (avanzando || g?.turno?.fase !== 'resumen') return;
  avanzando = true;
  try {
    detenerEntre();
    const habiaDesempate = g.desempate;
    E.siguienteTurno(g);
    if (g.fase === 'final') return terminar();
    verPalabra = false;
    render(); enviarPrivadoActor();
    if (g.desempate && !habiaDesempate) { sfx('desempate'); enviar({ t: 'aviso', tipo: 'desempate', seg: 2.5 }); mostrarToast('¡Empate en la meta! Siguen rondas de desempate de una palabra.'); }
  } finally { avanzando = false; }
}

// Cuenta regresiva entre turnos: arranca sola (entreTurnos 'auto', mínimo 1 s) o espera el botón (manual).
function detenerEntre() {
  const activa = entreActiva();
  if (entreT) { clearInterval(entreT); entreT = null; }
  entreSeg = 0; entrePausa = false;
  if (activa) enviar({ t: 'entre', seg: null });
}
function avisarEntre() { enviar({ t: 'entre', seg: entreSeg, pausa: entrePausa }); pintarCierre(); pintarBarra(); }
function iniciarEntre() {
  detenerEntre();
  if (config.entreTurnos !== 'auto') return pintarCierre();
  entreSeg = Math.max(1, config.entreSeg); entrePausa = false;
  entreT = setInterval(() => {
    if (entrePausa) return;
    entreSeg--;
    if (entreSeg > 0) return avisarEntre();
    siguiente();
  }, 1000);
  avisarEntre();
}
function alternarEntre() { if (!entreActiva()) return; entrePausa = !entrePausa; avisarEntre(); }

// ---------- Pantalla del juego ----------
const tieneCelular = () => !!actorPrivado();
let toastT;
function mostrarToast(texto) { const t = $('#toast'); t.textContent = texto; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3000); }
const ETIQ_NIVEL = { facil: 'fácil', media: 'media', dificil: 'difícil' };

function render() {
  if (!g?.turno) return;
  pintarMarcador($('#familias'), g.equipos, g.turno.fase === 'resumen' ? null : g.turno.fase === 'rebote' ? g.turno.rebote.equipo : g.turno.equipo);
  $('#ronda').textContent = textoRonda(g);
  pintarTurno(); pintarCierre();
  emitir(); guardarPartida();
}
function pintarTurno() {
  const t = g.turno, panel = $('#turno');
  panel.hidden = t.fase === 'resumen';
  if (panel.hidden) return;
  const rebote = t.fase === 'rebote', actuando = rebote || t.fase === 'actuando', a = t.actual, mod = E.MODALIDADES[t.modalidad] ?? E.MODALIDADES.gestos;
  const rival = rebote ? g.equipos[t.rebote.equipo] : null, unaPalabra = t.modo === 'palabra';
  panel.style.setProperty('--c', (rival ?? g.equipos[t.equipo]).color);
  $('#turno-quien').textContent = rebote ? `Rebote: ${rival.nombre} puede robar la palabra` : t.actor.nombre ? `Actúa ${t.actor.nombre} · ${g.equipos[t.equipo].nombre}` : `Actúa ${g.equipos[t.equipo].nombre}`;
  conIcono($('#turno-modalidad'), mod.icono, `${mod.nombre}${unaPalabra ? ' · una palabra' : ''}`);
  const rel = $('#turno-reloj'), seg = relojT || relojPausa ? relojSeg : t.restante;
  rel.hidden = !actuando; if (actuando) { conIcono(rel, 'timer', String(seg)); rel.classList.toggle('urgente', seg <= 5); }
  let estado;
  if (!actuando) estado = tieneCelular() ? `Esperando a que ${t.actor.nombre} toque «¡Estoy listo!» en su celular. También puedes empezar tú.` : `${t.actor.nombre ? `${t.actor.nombre} no tiene celular registrado: ` : ''}la palabra la verás aquí. Cuando esté listo, toca «Empezar turno».`;
  else if (!config.modoGuiado && !relojT && !rebote) estado = t.restante > 0 ? 'Reloj detenido: tócalo para iniciarlo cuando quien actúa esté listo.' : 'Se acabó el tiempo: termina el turno.';
  else if (relojPausa) estado = 'Reloj en pausa.';
  else if (!a && E.cierreAutomatico(g)) estado = 'Listo: ahora se muestra el resultado.';
  else if (!a) estado = 'Buscando la siguiente palabra…';
  else if (rebote) estado = `¡Rebote! ${rival.nombre} tiene ${seg} s para adivinar. ${t.actor.nombre ?? 'Quien actúa'} sigue actuando; si lo logran, toca «Acertaron».`;
  else estado = tieneCelular() ? `${t.actor.nombre} ve la palabra en su celular (${ETIQ_NIVEL[a.dificultad] ?? a.dificultad}). Califica con estos botones o desde su celular.` : `Palabra ${ETIQ_NIVEL[a.dificultad] ?? a.dificultad}. Muéstrala solo a quien actúa.`;
  $('#turno-estado').textContent = estado;
  // palabra: oculta por defecto
  const caja = $('#palabra-caja'); caja.hidden = !(actuando && a);
  if (!caja.hidden) {
    $('#palabra').textContent = verPalabra ? textoPalabra(a) : '••••••••';
    $('#palabra').classList.toggle('oculta', !verPalabra);
    const ver = $('#btn-ver'); conIcono(ver, verPalabra ? 'eye-slash' : 'eye', verPalabra ? 'Ocultar' : 'Mostrar'); ver.setAttribute('aria-pressed', String(verPalabra));
  }
  $('#juicio').hidden = !actuando;
  $('#btn-acierto').disabled = $('#btn-salto').disabled = !(actuando && a) || relojPausa;
  $('#btn-salto').textContent = unaPalabra || rebote ? 'Rendirse' : 'Saltar';
  $('#btn-empezar-turno').hidden = t.fase !== 'listo';
  const hayReloj = actuando && (t.restante > 0 || !!relojT);
  const br = $('#btn-reloj'); br.hidden = !hayReloj;
  if (hayReloj) conIcono(br, !relojT || relojPausa ? 'play' : 'pause', !relojT ? 'Iniciar reloj' : relojPausa ? 'Continuar' : 'Pausar');
  $('#btn-terminar-turno').hidden = !actuando;
  pintarPalabras($('#turno-lista'), t.palabras, { vacio: actuando ? 'Aquí irán las palabras de este turno.' : '' });
  $('#turno-lista').hidden = !actuando && !t.palabras.length;
  const bono = g.config.bonoSeg ? ` y 1 más si se logra en ${g.config.bonoSeg} s o menos` : '';
  $('#turno-ayuda').textContent = actuando ? `Acertar vale 1, 2 o 3 puntos según la dificultad${bono}.${g.config.rebote ? ' Si se acaba el tiempo, el otro equipo puede robar la palabra por la mitad de puntos.' : ''}` : '';
}
function pintarCierre() {
  const t = g.turno, panel = $('#cierre');
  panel.hidden = t.fase !== 'resumen';
  if (panel.hidden) return;
  const r = E.resumenTurno(g), eq = g.equipos[t.equipo], ultimo = E.esUltimoTurno(g);
  panel.style.setProperty('--c', eq.color);
  $('#cierre-texto').textContent = `${etiquetaActor(r.actor, eq.nombre)} sumó ${plural(r.puntos, 'punto', 'puntos')}`;
  $('#cierre-detalle').textContent = detalleResumen(r);
  pintarPalabras($('#cierre-lista'), r.palabras, { vacio: 'No hubo palabras en este turno.' });
  const auto = config.entreTurnos === 'auto', que = ultimo ? 'La partida termina' : 'Siguiente turno';
  $('#cierre-cuenta').textContent = !auto ? `Cuando estén listos pulsa «${ultimo ? 'Ver resultado' : 'Siguiente turno'}».` : entrePausa ? `${que}: en pausa (faltan ${entreSeg} s)` : entreActiva() ? `${que} en ${entreSeg} s` : '';
  const btn = (ico, txt, clase, fn) => { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn ' + clase, onclick: fn }); conIcono(b, ico, txt); return b; };
  $('#cierre-acc').replaceChildren(...(auto
    ? [btn(entrePausa ? 'play' : 'pause', entrePausa ? 'Continuar' : 'Pausar', '', alternarEntre), btn('skip-forward', ultimo ? 'Ver resultado ya' : 'Siguiente ya', 'grande', siguiente)]
    : [btn('skip-forward', ultimo ? 'Ver resultado' : 'Siguiente turno', 'grande pulso', siguiente)]));
}
$('#btn-empezar-turno').onclick = empezar;
$('#btn-acierto').onclick = () => g?.turno?.actual && juzgar('acertada', g.turno.actual.id);
$('#btn-salto').onclick = () => g?.turno?.actual && juzgar('saltada', g.turno.actual.id);
$('#btn-ver').onclick = () => { verPalabra = !verPalabra; pintarTurno(); };
$('#btn-reloj').onclick = alternarReloj;
$('#btn-terminar-turno').onclick = () => cerrarTurno(false);
$('#btn-fin').onclick = () => {
  if (!confirm('¿Terminar la partida ahora?')) return;
  if (enJuego()) cerrarTurno(false);
  detenerEntre();
  g.fase = 'final';
  terminar();
};

// ---------- Final ----------
function terminar() {
  detenerReloj(); detenerEntre();
  ir('final');
  const gan = E.ganador(g);
  if (gan) conIcono($('#ganador'), 'trophy', `Ganó ${gan.nombre}`); else $('#ganador').textContent = '¡Empate!';
  $('#resumen').replaceChildren(...g.equipos.map(e => {
    const d = document.createElement('div'); d.className = 'familia'; d.style.setProperty('--c', e.color);
    d.classList.toggle('turno', e === gan);
    d.innerHTML = '<span class="nombre"></span><b class="pts"></b>'; d.querySelector('.nombre').textContent = e.nombre; d.querySelector('.pts').textContent = e.puntos;
    return d;
  }));
  try { localStorage.removeItem(CLAVE_PARTIDA); } catch { /* sin storage */ }
  pintarBarra(); emitir();
  sfx('ganador'); enviar({ t: 'confetti' }); confetti($('#confetti'));
}

init();
