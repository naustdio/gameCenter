import { ColaPreguntas } from './questions.js';
import * as G from './engine.js';
import { cargarBanco, cargarCustom, store, estadoBanco } from './sources.js';
import { sonar, detener, configurarAudio } from './audio.js';
import { confetti } from './confetti.js';
import { crearCanalLocal, crearCanalRealtime, codigoSala, instantaneaPublica, LARGO_LINEA, LARGO_LOCAL } from './channel.js';
import { crearDb, conIcono, icono } from '../../../shared/gc.js';
import { pintarMarcador, pintarTablero, pintarStrikes, aplicarApariencia, pintarPasos, pintarRoster, etiquetaJugador } from './render.js';
import { cargarConfig, guardarConfig, normalizar, TEMAS } from './config.js';

const $ = s => document.querySelector(s);
const CLAVE_PARTIDA = 'mx_partida';
let banco = [], cola = null, g = null, config = cargarConfig(), timer = null, segundos = 0, publicoAbierto = false, fin = false;
let registroAbierto = false;                       // solo mientras está abierta la pantalla de registro se aceptan registros de celulares
// Reloj del anfitrión (uno solo a la vez): el del cara a cara (tipo 'cara') o el del turno / robo del juego guiado (tipo 'turno').
let relojT = null, relojSeg = 0, relojClave = '', relojTic = false, relojTipo = '';
let relojGen = 0, relojPausa = '', relojResume = null;   // relojGen: cada juicio reinicia el reloj; relojPausa: clave en que el anfitrión lo pausó
// Cuenta regresiva entre rondas (juego guiado, entreRondas 'auto'): entreRonda = ronda cuyo resumen se está contando (-1 = ninguna)
let entreT = null, entreSeg = 0, entrePausa = false, entreRonda = -1, avanzando = false;

// --- Sala y canal con la pantalla pública (en esta computadora o en otro dispositivo) ---
let celulares = [false, false];
let canal = null, canalModo = null, sala = '', dbRealtime = null, estadoCanal = 'conectado', salaVisible = true;
const enLinea = () => config.pantalla === 'linea';
const enviar = m => canal?.enviar(m);
function salaGuardada(linea) {
  const k = linea ? 'mx_sala_linea' : 'mx_sala_local';
  let c = null; try { c = sessionStorage.getItem(k); } catch { /* sin storage */ }
  if (!c) { c = codigoSala(linea ? LARGO_LINEA : LARGO_LOCAL); try { sessionStorage.setItem(k, c); } catch { /* sin storage */ } }
  return c;
}
async function abrirCanal() {
  const modo = enLinea() ? 'linea' : 'local';
  if (canal && canalModo === modo) return;      // ya está abierto (p. ej. la ventana pública se abrió desde la configuración)
  canal?.cerrar(); canalModo = modo;
  publicoAbierto = false; celulares = [false, false]; estadoCanal = 'conectado'; salaVisible = true;
  sala = salaGuardada(enLinea());
  if (enLinea()) { dbRealtime ??= await crearDb(); canal = crearCanalRealtime(dbRealtime, sala); }
  else canal = crearCanalLocal(sala);
  canal.alPresencia((hay, roles) => {
    publicoAbierto = hay; celulares = [0, 1].map(i => roles.includes('zumbador-' + i));
    marcarPublica(); if (g?.cara) panelCara();
    if (hay || celulares.some(Boolean)) emitir();      // quien entra necesita el estado actual
  });
  canal.alRecibir(m => {
    if (m?.t === 'zumbido' && g?.cara) zumbo(m.equipo);       // zumbadores de celular (el motor ignora todo menos el primero)
    else if (m?.t === 'registro') registroDeCelular(m);
  });
  canal.alEstado(e => { estadoCanal = e; marcarPublica(); });
  marcarPublica();
}
const urlPublica = () => new URL(`publico.html?sala=${sala}`, location.href).href;
const urlSinCodigo = () => new URL('publico.html', location.href).href;
function abrirPublica() {
  if (enLinea()) { salaVisible = true; marcarPublica(); }
  else window.open(urlPublica(), 'mx-publica', 'popup,width=1280,height=720');
}
function marcarPublica() {
  let ico = 'television', txt;
  if (!canal) txt = 'Sin pantalla pública';
  else if (enLinea()) { if (estadoCanal === 'error') [ico, txt] = ['warning', 'Sin conexión con el Game Center']; else txt = publicoAbierto ? `Pantalla conectada (sala ${sala})` : `Esperando la pantalla… sala ${sala}`; }
  else txt = publicoAbierto ? 'Pantalla pública conectada' : 'Sin pantalla pública';
  for (const el of [$('#estado-publica'), $('#reg-estado')]) conIcono(el, ico, txt);
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const aviso = 'Estás abriendo el juego como "localhost": en la TV ese nombre no funciona. Cambia "localhost" por la dirección IP de esta computadora (Ajustes del Sistema → Red → Detalles), por ejemplo 192.168.1.20:8000.';
  const panel = $('#sala-linea');
  panel.hidden = !(canal && enLinea() && !publicoAbierto && salaVisible);
  if (!panel.hidden) {
    $('#sala-url').textContent = urlSinCodigo();
    $('#sala-codigo').textContent = sala;
    $('#sala-aviso').hidden = !local;
    $('#sala-aviso').textContent = local ? aviso : '';
  }
  // pantalla de registro: código y enlaces para la TV y los celulares (solo con la sala en línea)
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
const urlRegistro = () => new URL(`zumbador.html?sala=${sala}`, location.href).href;
$('#reg-copiar-tv').onclick = () => copiar(urlPublica(), $('#reg-copiar-tv'), 'la TV');
$('#reg-copiar-cel').onclick = () => copiar(urlRegistro(), $('#reg-copiar-cel'), 'cada celular');
const urlZumbador = i => new URL(`zumbador.html?sala=${sala}&equipo=${i + 1}`, location.href).href;
document.querySelectorAll('#cel-enlaces [data-eq]').forEach(b => { b.onclick = () => copiar(urlZumbador(+b.dataset.eq), b, 'el celular de la familia'); });

const entreActiva = () => entreRonda !== -1;
const esUltima = () => !!g && (G.ultimaRonda(g) || G.objetivoAlcanzado(g));
function ui() {
  return { tema: config.tema, fuente: config.fuente, volumen: config.volumen, silencio: config.silencio, donde: config.donde, verPregunta: config.verPregunta, registro: registroAbierto, fin,
    guiado: config.modoGuiado, entreRondas: config.entreRondas, ultima: esUltima(), entre: entreActiva() ? { seg: entreSeg, pausa: entrePausa } : null };   // la TV decide con esto qué mostrar
}
function emitir() {
  if (!g) return;
  const s = instantaneaPublica(g, ui());
  s.g.caraNulo = g.caraNulo; if (s.g.cara) s.g.cara.vistos = g.cara.vistos;     // la TV calcula con ellos el "qué sigue" (no revelan nada)
  enviar({ t: 'estado', ...s, fin });
  pintarBarra();
}
// Barra de pasos y línea "qué sigue" (la TV las calcula igual con el mismo estado).
function segundosVisibles() { return timerFinal ? segFinal : relojT ? relojSeg : entreActiva() ? entreSeg : undefined; }
const infoGuiada = () => (config.modoGuiado ? { guiado: true, entreRondas: config.entreRondas, ultima: esUltima() } : {});
function pintarBarra() {
  if (!g) return;
  pintarPasos($('#pasos'), G.pasoActual(g, { registro: registroAbierto, fin }));
  $('#que-sigue').textContent = G.queSigue(g, { seg: segundosVisibles(), registro: registroAbierto, fin, ...infoGuiada() });
}
function sfx(n, parar = false) {
  const local = config.donde === 'anfitrion' || config.donde === 'ambos' || (config.donde === 'auto' && !publicoAbierto);
  if (local) parar ? detener(n) : sonar(n);
  enviar({ t: 'sfx', n, parar });
}
function guardarPartida() {
  if (registroAbierto) return;      // un registro a medias no debe pisar la partida guardada
  try { fin ? localStorage.removeItem(CLAVE_PARTIDA) : localStorage.setItem(CLAVE_PARTIDA, JSON.stringify({ g, config })); } catch { /* sin storage */ }
}
function ir(id) {
  document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id));
  $('#barra').hidden = !['registro', 'juego', 'rfinal', 'final'].includes(id);
  if (id !== 'registro') registroAbierto = false;
  if (id !== 'juego') { detenerReloj(); detenerEntre(); }          // sin relojes sueltos al salir de la pantalla
}
document.addEventListener('click', e => { const t = e.target.closest('[data-ir]'); if (t) ir(t.dataset.ir); });

// --- Configuración ---
function filaEquipo(i) {
  const d = document.createElement('div');
  d.className = 'fila5';
  d.innerHTML = `<input name="eq${i}" maxlength="20"><input name="col${i}" type="color">`;
  return d;
}
function escribirForm(c) {
  const f = $('#form-config');
  f.nEquipos.value = c.equipos.length;
  $('#equipos').replaceChildren(...[0, 1, 2, 3].map(filaEquipo));
  [0, 1, 2, 3].forEach(i => { f['eq' + i].value = c.equipos[i]?.nombre || `Familia ${i + 1}`; f['col' + i].value = c.equipos[i]?.color || G.COLORES[i]; });
  for (const k of ['caraSeg', 'caraNulo', 'entreRondas', 'entreSeg', 'strikes', 'segundos', 'modo', 'rondas', 'objetivo', 'mult', 'multFinal', 'caraACara', 'rondaFinal', 'finalSegJ1', 'finalSegJ2', 'finalMeta', 'finalPremio', 'pantalla', 'volumen', 'donde', 'tema', 'fuente', 'avisoSeg']) f[k].value = c[k];
  for (const k of ['registro', 'modoGuiado', 'robo', 'tiempoCuentaStrike', 'banco', 'custom', 'verPregunta', 'silencio']) f[k].checked = c[k];
  actualizarForm();
}
function actualizarForm() {
  const f = $('#form-config');
  [...$('#equipos').children].forEach((row, i) => { row.hidden = i >= +f.nEquipos.value; });
  $('#l-rondas').hidden = f.modo.value !== 'rondas';
  $('#l-objetivo').hidden = f.modo.value !== 'puntos';
}
function leerForm() {
  const f = $('#form-config');
  const n = +f.nEquipos.value;
  return normalizar({
    equipos: Array.from({ length: n }, (_, i) => ({ nombre: f['eq' + i].value.trim(), color: f['col' + i].value, miembros: config.equipos[i]?.miembros, capitan: config.equipos[i]?.capitan })),   // el registro sobrevive a una nueva partida
    registro: f.registro.checked, modoGuiado: f.modoGuiado.checked, caraSeg: f.caraSeg.value, caraNulo: f.caraNulo.value, entreRondas: f.entreRondas.value, entreSeg: f.entreSeg.value,
    caraACara: f.caraACara.value, rondaFinal: f.rondaFinal.value, finalSegJ1: f.finalSegJ1.value, finalSegJ2: f.finalSegJ2.value, finalMeta: f.finalMeta.value, finalPremio: f.finalPremio.value, strikes: f.strikes.value, segundos: f.segundos.value, robo: f.robo.checked, tiempoCuentaStrike: f.tiempoCuentaStrike.checked, modo: f.modo.value, rondas: f.rondas.value,
    objetivo: f.objetivo.value, mult: f.mult.value, multFinal: f.multFinal.value,
    banco: f.banco.checked, custom: f.custom.checked,
    categorias: [...document.querySelectorAll('#categorias input:checked')].map(i => i.value), verPregunta: f.verPregunta.checked,
    pantalla: f.pantalla.value, volumen: f.volumen.value, silencio: f.silencio.checked, donde: f.donde.value, tema: f.tema.value, fuente: f.fuente.value, avisoSeg: f.avisoSeg.value,
  });
}
$('#form-config').addEventListener('input', () => { actualizarForm(); aplicarApariencia(leerForm()); });
$('#btn-historial').onclick = () => { store.set('jugadas', '[]'); mostrarAviso('Historial reiniciado: todas las preguntas pueden volver a salir.'); };
$('#btn-publica-config').onclick = async () => { config = leerForm(); try { await abrirCanal(); abrirPublica(); } catch { mostrarAviso('No se pudo preparar la pantalla pública en línea. ¿Está encendido el Game Center?'); } };
$('#btn-publica').onclick = abrirPublica;
function mostrarAviso(t) { const a = $('#aviso'); a.textContent = t; a.hidden = !t; }

async function init() {
  for (const [k, v] of Object.entries(TEMAS)) $('select[name=tema]').add(new Option(v, k));
  $('#n-custom').textContent = cargarCustom().length;
  try { banco = await cargarBanco(); $('#n-banco').textContent = `${banco.length} · ${{ supabase: 'Game Center', cache: 'copia guardada', local: 'local' }[estadoBanco.origen]}`; }
  catch { $('#n-banco').textContent = '0'; mostrarAviso('No se pudo cargar el banco. Abre la app con un servidor local desde la carpeta 100-Mexicanos-Dijeron.'); }
  const cats = [...new Set([...banco, ...cargarCustom()].flatMap(q => q.tematicas || [q.categoria]))].sort();
  $('#categorias').replaceChildren(...cats.map(c => {
    const l = document.createElement('label'); l.className = 'check';
    l.innerHTML = '<input type="checkbox"><span></span>';
    l.querySelector('input').value = c; l.querySelector('input').checked = config.categorias.includes(c);
    l.querySelector('span').textContent = estadoBanco.tematicas[c] || c; return l;
  }));
  escribirForm(config);
  aplicarApariencia(config);
  marcarPublica();
  try { if (localStorage.getItem(CLAVE_PARTIDA)) $('#btn-continuar').hidden = false; } catch { /* sin storage */ }
}

function armarCola(c) {
  let pool = [];
  if (c.banco) pool.push(...banco);
  if (c.custom) pool.push(...cargarCustom());
  if (c.categorias.length) pool = pool.filter(q => (q.tematicas || [q.categoria]).some(t => c.categorias.includes(t)));
  if (!pool.length) return null;
  return new ColaPreguntas(pool, { storage: store });
}

$('#form-config').addEventListener('submit', async e => {
  e.preventDefault();
  config = leerForm();
  cola = armarCola(config);
  if (!cola) return mostrarAviso('Elige al menos una fuente con preguntas (revisa también las categorías).');
  mostrarAviso('');
  guardarConfig(config);
  try { await abrirCanal(); } catch { return mostrarAviso('No se pudo preparar la pantalla pública en línea. ¿Está encendido el Game Center?'); }
  g = G.nuevaPartida({
    familias: config.equipos, mult: config.mult, multFinal: config.multFinal, maxStrikes: config.strikes, robo: config.robo,
    rondas: config.modo === 'rondas' ? config.rondas : 0, objetivo: config.modo === 'puntos' ? config.objetivo : 0, cara: config.caraACara, caraNulo: config.caraNulo,
  });
  fin = false;
  if (config.registro && g.familias.length >= 2) return iniciarRegistro();
  prepararJuego();
  sfx('inicio');
  await siguienteRonda();
});

$('#btn-continuar').onclick = async () => {
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_PARTIDA));
    config = normalizar(guardada.config); g = guardada.g;
    cola = armarCola(config);
    if (!g?.pregunta || !cola) throw new Error('inválida');
  } catch { localStorage.removeItem(CLAVE_PARTIDA); $('#btn-continuar').hidden = true; return; }
  try { await abrirCanal(); } catch { return; }
  fin = false; registroAbierto = false; prepararJuego(); render(true);
};

function prepararJuego() {
  aplicarApariencia(config);
  configurarAudio({ volumen: config.volumen, silencio: config.silencio });
  $('#mult').value = '1';
  ir('juego');
  if (!publicoAbierto) abrirPublica();
}

// ---------- Registro de integrantes ----------
// Mientras `registroAbierto` el anfitrión captura a los jugadores y los celulares mandan {t:'registro', equipo, nombre}.
// Después de empezar la partida el registro queda cerrado y los integrantes solo se ven (no se aceptan más).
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
// Guarda el registro en la configuración: la próxima partida arranca con los mismos integrantes.
function guardarRoster() {
  g.familias.forEach((f, i) => { if (config.equipos[i]) { config.equipos[i].miembros = f.miembros.map(m => ({ nombre: m.nombre })); config.equipos[i].capitan = f.capitan; } });
  guardarConfig(config);
}
// 'ok' | 'vacio' | 'repetido' | 'lleno'. Repetido = mismo nombre (sin importar mayúsculas) en la misma familia.
function agregarIntegrante(i, nombre) {
  const f = g.familias[i], n = G.limpiarNombre(nombre);
  if (!n) return 'vacio';
  if (f.miembros.some(m => m.nombre.toLowerCase() === n.toLowerCase())) return 'repetido';
  return G.agregarMiembro(f, n) ? 'ok' : 'lleno';
}
function avisoRegistro(t) { const a = $('#reg-aviso'); a.textContent = t; a.hidden = !t; }
function cambioRoster() { guardarRoster(); emitir(); pintarRegistro(); }
function registroDeCelular(m) {
  if (!registroAbierto || !g || !Number.isInteger(m.equipo) || m.equipo < 0 || m.equipo >= g.familias.length || typeof m.nombre !== 'string') return;
  const r = agregarIntegrante(m.equipo, m.nombre);
  if (r === 'ok') {
    guardarRoster(); pintarRegistro();
  }
  emitir();            // aun si ya estaba: el celular se entera por el estado y deja de reintentar
}

function tarjetaRegistro(f, i) {
  const card = document.createElement('section'), cab = document.createElement('div'), h = document.createElement('h3'), cuenta = document.createElement('small'), ul = document.createElement('ul');
  card.className = 'reg-fam'; card.style.setProperty('--c', f.color); card.dataset.fam = i;
  cab.className = 'reg-cab';
  const nomFam = Object.assign(document.createElement('input'), { type: 'text', className: 'reg-fam-nombre', value: f.nombre, maxLength: G.MAX_NOMBRE });
  nomFam.setAttribute('aria-label', `Nombre de la familia ${i + 1}`);
  nomFam.onchange = () => {      // el nombre de la familia se cambia aquí mismo, sin repintar (no se pierde el foco)
    const t = G.limpiarNombre(nomFam.value); if (t) { f.nombre = t; if (config.equipos[i]) config.equipos[i].nombre = t; guardarConfig(config); emitir(); }
    nomFam.value = f.nombre;
  };
  h.append(nomFam);
  cuenta.textContent = `${f.miembros.length} de ${G.MAX_MIEMBROS}`;
  cab.append(h, cuenta);
  ul.className = 'reg-lista';
  ul.append(...f.miembros.map((m, j) => {
    const li = document.createElement('li'), cap = j === f.capitan;
    li.className = 'reg-fila' + (cap ? ' capitan' : '');
    const estrella = Object.assign(document.createElement('button'), { type: 'button', className: 'btn reg-cap', title: cap ? 'Capitán' : 'Hacer capitán' });
    estrella.setAttribute('aria-pressed', String(cap)); estrella.setAttribute('aria-label', cap ? `${m.nombre} es el capitán` : `Hacer capitán a ${m.nombre}`);
    estrella.append(icono('star')); estrella.onclick = () => { G.ponerCapitan(f, j); cambioRoster(); };
    const nombre = Object.assign(document.createElement('input'), { type: 'text', className: 'reg-nombre', value: m.nombre, maxLength: G.MAX_NOMBRE });
    nombre.setAttribute('aria-label', `Nombre del integrante ${j + 1} de ${f.nombre}`);
    nombre.onchange = () => {      // sin repintar: así no se pierde el clic que provocó el cambio (p. ej. el de "Quitar")
      const n = G.limpiarNombre(nombre.value); if (n) m.nombre = n;
      nombre.value = m.nombre; guardarRoster(); emitir();
    };
    const quitar = Object.assign(document.createElement('button'), { type: 'button', className: 'btn reg-quitar', title: 'Quitar' });
    quitar.setAttribute('aria-label', `Quitar a ${m.nombre}`); quitar.append(icono('x')); quitar.onclick = () => { G.quitarMiembro(f, j); avisoRegistro(''); cambioRoster(); };
    li.append(estrella, nombre, quitar);
    return li;
  }));
  if (!f.miembros.length) ul.append(Object.assign(document.createElement('li'), { className: 'reg-vacio', textContent: 'Todavía no hay integrantes (puedes empezar sin ellos).' }));
  const form = document.createElement('form'), etiqueta = document.createElement('label'), campo = Object.assign(document.createElement('input'), { type: 'text', name: 'nombre', maxLength: G.MAX_NOMBRE, autocomplete: 'off' });
  form.className = 'reg-add'; etiqueta.append('Agregar integrante', campo);
  const mas = Object.assign(document.createElement('button'), { className: 'btn' }); mas.append(icono('plus'), ' Agregar');
  campo.disabled = mas.disabled = f.miembros.length >= G.MAX_MIEMBROS;
  form.append(etiqueta, mas);
  form.onsubmit = e => {
    e.preventDefault();
    const r = agregarIntegrante(i, campo.value);
    if (r === 'ok') { campo.value = ''; avisoRegistro(''); guardarRoster(); emitir(); pintarRegistro(); $('#registro-fams').children[i]?.querySelector('.reg-add input')?.focus(); }
    else avisoRegistro({ vacio: 'Escribe un nombre.', repetido: `${G.limpiarNombre(campo.value)} ya está registrado en ${f.nombre}.`, lleno: `${f.nombre} ya tiene ${G.MAX_MIEMBROS} integrantes.` }[r]);
  };
  card.append(cab, ul, form);
  return card;
}
// Se repinta entero cada vez que cambia algo (también cuando llega un registro de celular); lo que el anfitrión está escribiendo y dónde tiene el cursor se conserva.
function pintarRegistro() {
  const cont = $('#registro-fams'), act = document.activeElement, li = act?.closest?.('li');
  const foco = act && cont.contains(act) && act.matches('input')
    ? { fam: +act.closest('.reg-fam').dataset.fam, fila: li ? [...li.parentElement.children].indexOf(li) : -1, ini: act.selectionStart, fin: act.selectionEnd } : null;
  const escritos = [...cont.querySelectorAll('.reg-fam')].map(c => ({ add: c.querySelector('.reg-add input')?.value ?? '', nombres: [...c.querySelectorAll('.reg-nombre')].map(i => i.value) }));
  cont.replaceChildren(...g.familias.map(tarjetaRegistro));
  escritos.forEach((e, i) => {
    const c = cont.children[i]; if (!c) return;
    c.querySelector('.reg-add input').value = e.add;
    if (e.nombres.length === g.familias[i].miembros.length) c.querySelectorAll('.reg-nombre').forEach((inp, j) => { inp.value = e.nombres[j]; });
  });
  if (foco) {
    const c = cont.children[foco.fam], inp = foco.fila >= 0 ? c?.querySelectorAll('.reg-nombre')[foco.fila] : c?.querySelector('.reg-add input');
    if (inp) { inp.focus(); inp.setSelectionRange?.(foco.ini, foco.fin); }
  }
}
$('#btn-empezar').onclick = async () => {
  registroAbierto = false;
  guardarRoster();
  prepararJuego(); sfx('inicio');
  await siguienteRonda();
};

async function siguienteRonda() {
  if (avanzando) return;                 // un doble toque (o la cuenta y el botón a la vez) no salta una pregunta
  avanzando = true;
  try {
    detenerTimer(); detenerEntre();
    if (G.ultimaRonda(g) || G.objetivoAlcanzado(g)) return terminar();
    const q = await cola.siguiente();
    if (!q) { mostrarAviso('No hay preguntas disponibles.'); return ir('config'); }
    G.iniciarRonda(g, q);
    render(true);
  } finally { avanzando = false; }
}

function botonesDar() {
  const cont = $('#dar');
  if (cont.children.length !== g.familias.length) {
    cont.replaceChildren(...g.familias.map((_, i) => {
      const b = document.createElement('button');
      b.className = 'btn verde';
      b.onclick = () => dar(i);
      return b;
    }));
  }
  g.familias.forEach((f, i) => { cont.children[i].textContent = 'Dar a ' + f.nombre; cont.children[i].disabled = g.cerrada || !!g.cara; });
}

function render(nuevaPregunta = false) {
  pintarMarcador($('#familias'), g, { onTurno: i => { G.setTurno(g, i); render(); }, guiado: config.modoGuiado });
  botonesDar();
  panelCara();
  const hayRoster = g.familias.some(f => f.miembros?.length);
  $('#roster-juego').hidden = !hayRoster;
  if (hayRoster) pintarRoster($('#roster-juego-lista'), g.familias);
  const ultima = G.ultimaRonda(g) || G.objetivoAlcanzado(g);
  $('#ronda').textContent = 'Ronda ' + g.ronda + (g.rondasMax ? ' de ' + g.rondasMax : '') + (g.objetivo ? ` · meta ${g.objetivo}` : '');
  $('#banco').textContent = g.banco;
  $('#mult').value = g.mult;
  $('#robo').hidden = !g.enRobo;
  botonesRobo();
  $('#pregunta').textContent = g.pregunta.titulo;
  pintarTablero($('#tablero'), { ronda: g.ronda, respuestas: g.pregunta.respuestas, reveladas: g.reveladas }, { host: true, onRevelar: revelar });
  pintarStrikes($('#strikes'), g.strikes);
  for (const id of ['#btn-x', '#btn-todas', '#btn-timer']) $(id).disabled = g.cerrada || !!g.cara;   // durante el cara a cara solo se usa su panel
  $('#btn-sig').disabled = !g.cerrada;
  $('#btn-sig').textContent = ultima ? 'Ver resultado' : config.modoGuiado ? 'Siguiente ronda' : 'Siguiente';
  $('#btn-sig').classList.toggle('pulso', config.modoGuiado && g.cerrada && config.entreRondas === 'manual');   // en manual es el botón principal del resumen
  $('#t-num').textContent = timer ? segundos : config.segundos;
  sincronizarReloj(); sincronizarEntre(); pintarGuiado();
  emitir(); guardarPartida();
}

function botonesRobo() {
  const c = $('#robo-ctl');
  c.hidden = !(g.enRobo && !g.cerrada);
  if (c.hidden) return;
  const btn = (txt, clase, fn) => Object.assign(document.createElement('button'), { className: 'btn ' + clase, textContent: txt, onclick: fn });
  c.replaceChildren(
    ...g.familias.flatMap((f, i) => i === g.turno ? [] : [btn(`Robó ${f.nombre}`, 'verde', () => robo(i))]),
    btn(`No robó (puntos para ${g.familias[g.turno].nombre})`, 'rojo', () => robo(null)));
}
function robo(ladron) {
  detenerTimer();
  G.resolverRobo(g, ladron);   // cierra la ronda aunque el banco esté en 0
  G.revelarTodas(g); sfx('ganador'); render();
}
function revelar(i) {
  if (g.cara) return responder(i);              // en el cara a cara, tocar el tablero = lo que respondió el jugador
  if (config.modoGuiado) return juzgarAcierto(i);
  if (G.revelar(g, i)) { sfx('correcto'); render(); }
}

// ---------- Cara a cara ----------
const nombreEq = i => g.familias[i].nombre;
function zumbo(i) { if (G.zumbar(g, i)) { sfx('zumbador'); render(); } }
function responder(i) {
  if (!G.responderCara(g, i)) return;
  sfx(g.cara.intentos.at(-1).rango !== null ? 'correcto' : 'incorrecto');
  render();
}
function decidir(jugar) { if (G.decidirCara(g, jugar)) { sfx('inicio'); render(); } }
function repetirCara() { if (G.repetirCara(g)) render(); }
function saltarCara() { if (G.saltarCara(g)) render(); }
// ¿Quedan más pares de integrantes tras este nulo? (mismo cálculo que el motor)
function hayMasPares() {
  const t = [0, 1].map(i => Math.max(1, g.familias[i].miembros?.length ?? 0));
  return (g.cara.vistos ?? 0) + 1 < Math.max(...t);
}
function resolverNulo() {
  if (!G.resolverNulo(g)) return;
  render();
}
function darControl(i) { if (G.darControlCara(g, i)) { sfx('inicio'); render(); } }
function reiniciarCara() { if (G.reiniciarCara(g)) render(); }

// Relojes del anfitrión. Cara a cara: arranca solo al zumbar (y al pasar al segundo turno) y al llegar a 0 cuenta como "no está"
// (G.tiempoAgotadoCara). Juego guiado: arranca solo para quien responde (o roba) y al llegar a 0 es tiempo agotado (G.tiempoAgotado).
// En ambos suena el tic en los últimos 3 s y se vuelve a sincronizar tras CADA cambio de estado (render).
function pintarReloj() {
  for (const [id, tipo] of [['#cara-reloj', 'cara'], ['#turno-reloj', 'turno']]) {
    const r = $(id), on = !!relojT && relojTipo === tipo;
    r.hidden = !on;
    if (on) { conIcono(r, 'timer', String(relojSeg)); r.classList.toggle('urgente', relojSeg <= 3); }
  }
  if (config.modoGuiado && relojT && relojTipo === 'turno') $('#t-num').textContent = relojSeg;
}
function detenerReloj() {
  const activo = !!relojT || !!relojClave;
  if (relojT) { clearInterval(relojT); relojT = null; }
  if (relojTic) { relojTic = false; sfx('timer', true); }
  relojClave = '';
  if (!activo) return;
  enviar({ t: 'reloj', seg: null });
  pintarReloj();
}
function tictac() { if (relojSeg <= 3 && !relojTic) { relojTic = true; sfx('timer'); } }
function iniciarReloj(tipo, clave, segs, alAgotar) {
  if (relojT) clearInterval(relojT);
  if (relojTic) { relojTic = false; sfx('timer', true); }
  relojTipo = tipo; relojClave = clave; relojSeg = segs;
  enviar({ t: 'reloj', seg: relojSeg }); tictac();
  relojT = setInterval(() => {
    relojSeg--;
    if (relojSeg > 0) { enviar({ t: 'reloj', seg: relojSeg }); tictac(); pintarReloj(); pintarBarra(); return; }
    detenerReloj();
    alAgotar();
  }, 1000);
  pintarReloj();
}
// ¿Qué reloj toca ahora? null = ninguno. La clave cambia con cada turno, juicio o robo: así se reinicia solo cuando debe.
function relojDeseado() {
  if (!g || fin || registroAbierto || !$('#juego').classList.contains('activa')) return null;
  const c = g.cara;
  if (c) {
    const responde = c.fase === 'responde1' || c.fase === 'responde2';
    return responde && config.caraSeg > 0 ? { tipo: 'cara', clave: `${c.fase}|${c.vistos}|${c.buzz}|${c.intentos.length}`, seg: config.caraSeg, alAgotar: agotoCara } : null;
  }
  if (!config.modoGuiado || g.cerrada || !g.pregunta) return null;
  const j = G.jugadorActual(g);
  return j ? { tipo: 'turno', clave: `t|${g.ronda}|${j.robo ? 1 : 0}|${j.equipo}|${j.posicion}|${g.strikes}|${relojGen}`, seg: config.segundos, alAgotar: agotoTurno } : null;
}
function sincronizarReloj() {
  const d = relojDeseado();
  if (!d) { if (relojT || relojClave) detenerReloj(); relojPausa = ''; relojResume = null; pintarReloj(); return; }
  if (d.clave === relojPausa) { if (relojT) detenerReloj(); pintarReloj(); return; }     // pausado por el anfitrión: no arranca solo
  relojPausa = '';
  if (d.clave !== relojClave) iniciarReloj(d.tipo, d.clave, relojResume?.clave === d.clave ? relojResume.seg : d.seg, d.alAgotar);
  relojResume = null;
}
function agotoCara() { if (G.tiempoAgotadoCara(g)) sfx('incorrecto'); render(); }

function panelCara() {
  const panel = $('#cara');
  panel.hidden = !g.cara;
  if (!g.cara) return;
  const c = g.cara;
  const btn = (txt, clase, fn) => Object.assign(document.createElement('button'), { type: 'button', className: 'btn ' + clase, textContent: txt, onclick: fn });
  const [a, b] = G.parActual(g), quien = G.quienResponde(g);
  const hayMiembros = g.familias.slice(0, 2).some(f => f.miembros?.length);
  let texto, acciones;
  if (c.fase === 'abierto') {
    texto = `Zumbadores abiertos${hayMiembros ? `: ${etiquetaJugador(a.jugador, a.familia)} contra ${etiquetaJugador(b.jugador, b.familia)}` : ''}. El primero en zumbar bloquea al otro (A = ${nombreEq(0)} · L = ${nombreEq(1)}).`;
    acciones = [btn(`Zumbó ${nombreEq(0)}`, 'verde', () => zumbo(0)), btn(`Zumbó ${nombreEq(1)}`, 'verde', () => zumbo(1)), btn('Saltar cara a cara', '', saltarCara)];
  } else if (c.fase === 'responde1' || c.fase === 'responde2') {
    texto = `Responde ${etiquetaJugador(quien.jugador, quien.familia)}: toca su respuesta en el tablero (o "No está").`;
    acciones = [btn('No está en el tablero', 'rojo', () => responder(null)), btn('Repetir zumbadores', '', repetirCara)];
  } else if (c.fase === 'decide') {
    texto = `${nombreEq(c.ganador)} gana el control. ¿Qué decide?`;
    acciones = [btn(`Jugar (${nombreEq(c.ganador)})`, 'verde', () => decidir(true)), btn(`Pasar (juega ${nombreEq(G.otroEquipo(c.ganador))})`, 'rojo', () => decidir(false))];
  } else if (c.fase === 'agotado') {
    texto = 'Nadie acertó y ya pasaron todos los integrantes. ¿Quién tiene el control?';
    acciones = [btn(`Dar el control a ${nombreEq(0)}`, 'verde', () => darControl(0)), btn(`Dar el control a ${nombreEq(1)}`, 'verde', () => darControl(1)), btn('Reiniciar cara a cara', '', reiniciarCara)];
  } else {
    // nulo: el botón principal aplica la regla elegida en la configuración (config.caraNulo)
    const siguiente = (g.caraNulo ?? 'siguiente') === 'siguiente' && hayMiembros;
    texto = 'Nadie acertó.';
    acciones = [btn(siguiente ? (hayMasPares() ? 'Pasan los siguientes integrantes' : 'Ya pasaron todos: continuar') : 'Repetir zumbadores', 'verde', resolverNulo)];
    if (siguiente) acciones.push(btn('Repetir con los mismos', '', repetirCara));
    acciones.push(btn('Saltar cara a cara', '', saltarCara));
  }
  $('#cara-estado').textContent = texto;
  pintarReloj();
  // Celulares como zumbadores (solo con la pantalla pública en otro dispositivo)
  const cel = $('#cara-celulares');
  if (enLinea()) {
    // cada familia lleva data-listo (1 = su celular está conectado) para poder verificarlo sin depender del ícono
    const fam = i => { const s = document.createElement('span'); s.dataset.listo = celulares[i] ? '1' : '0'; s.append(`${nombreEq(i)} `, icono(celulares[i] ? 'check' : 'x')); return s; };
    cel.replaceChildren(icono('device-mobile'), ' Celulares: ', fam(0), ' · ', fam(1));
  } else conIcono(cel, 'device-mobile', 'Para zumbar con celulares elige "Pantalla pública en otro dispositivo" en la configuración.');
  $('#cel-enlaces').hidden = !enLinea();
  document.querySelectorAll('#cel-enlaces [data-eq]').forEach(b => { b.textContent = `Copiar enlace ${nombreEq(+b.dataset.eq)}`; });
  $('#cara-acc').replaceChildren(...acciones);
}
document.addEventListener('keydown', e => {
  if (!g || g.cara?.fase !== 'abierto' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'a') zumbo(0); else if (k === 'l') zumbo(1);
});
function dar(i) {
  detenerTimer();
  if (g.cerrada) return;
  G.asignar(g, i);
  G.revelarTodas(g); sfx('ganador'); render();
}
function avisar(tipo, extra = {}) { enviar({ t: 'aviso', tipo, n: g.strikes, seg: config.avisoSeg, ...extra }); }
function hacerStrike(extra = {}) {
  if (!G.strike(g)) return false;
  sfx('incorrecto'); avisar('strike', extra); render();
  return true;
}
let toastT;
function avisoLocal(texto, ico) {
  const t = $('#toast'); ico ? conIcono(t, ico, texto) : t.textContent = texto; t.hidden = false;
  $('#btn-timer').classList.add('parpadeo');
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; $('#btn-timer').classList.remove('parpadeo'); }, config.avisoSeg * 1000);
}
$('#btn-x').onclick = () => (config.modoGuiado ? juzgarFallo() : hacerStrike());
$('#mult').onchange = e => { G.setMultiplicador(g, +e.target.value); render(); };
$('#btn-todas').onclick = () => { G.revelarTodas(g); render(); };
$('#btn-sig').onclick = siguienteRonda;
$('#btn-fin').onclick = () => confirm('¿Terminar la partida?') && terminar();

function detenerTimer() {
  if (timer) { clearInterval(timer); timer = null; sfx('timer', true); }
  enviar({ t: 'reloj', seg: null });
  $('#t-num').textContent = config.segundos;
}
$('#btn-timer').onclick = () => {
  if (config.modoGuiado) {         // en el juego guiado el reloj del turno ya corre solo: este botón lo reinicia con todos los segundos
    if (g && !g.cerrada && !g.cara) { relojPausa = ''; relojResume = null; relojGen++; render(); }
    return;
  }
  if (timer) return detenerTimer();
  segundos = config.segundos; sfx('timer');
  enviar({ t: 'reloj', seg: segundos });
  $('#t-num').textContent = segundos;
  timer = setInterval(() => {
    segundos--;
    $('#t-num').textContent = segundos;
    enviar({ t: 'reloj', seg: segundos });
    if (segundos <= 0) {
      detenerTimer();
      avisoLocal('¡Se acabó el tiempo!', 'timer');
      if (!(config.tiempoCuentaStrike && hacerStrike({ tiempo: true }))) { sfx('incorrecto'); avisar('tiempo'); }
    }
  }, 1000);
};


// ---------- Juego guiado (E3) ----------
// El anfitrión solo juzga: tocar una respuesta del tablero = acertó; "Respuesta incorrecta" (o el botón de strike) = falló; el reloj del turno
// agotado = tiempo. El motor decide quién sigue, cuándo se abre el robo y cuándo cierra la ronda; aquí se oye, se avisa y se muestra.
function resultadoJuicio(r) {
  if (r.cierre) { G.revelarTodas(g); sfx('ganador'); }      // como `dar`: al cerrar se descubre todo el tablero
  render();
}
function juzgarAcierto(i) {
  const r = G.acertar(g, i);
  if (!r) return;
  relojGen++; sfx('correcto');
  resultadoJuicio(r);
}
function juzgarFallo() {
  const r = G.fallar(g);
  if (!r) return;
  relojGen++; sfx('incorrecto');
  avisar('strike', r.strike ? {} : { n: 1 });                // un fallo del que roba también muestra su ✗ en la TV
  resultadoJuicio(r);
}
function agotoTurno() {
  if (!g || g.cerrada || g.cara) return render();
  const r = G.tiempoAgotado(g, config.tiempoCuentaStrike);
  if (!r) return render();
  relojGen++; sfx('incorrecto');
  avisoLocal('¡Se acabó el tiempo!', 'timer');
  if (r.strike) avisar('strike', { tiempo: true }); else avisar('tiempo');
  resultadoJuicio(r);
}
$('#turno-fallo').onclick = juzgarFallo;
$('#turno-pausa').onclick = () => {
  if (relojT) { relojPausa = relojClave; relojResume = { clave: relojClave, seg: relojSeg }; detenerReloj(); }
  else { relojPausa = ''; }                                  // reanuda con los segundos que le quedaban
  render();
};

// Panel del turno (quién responde y quién sigue) y resumen de la ronda con su cuenta regresiva.
const btnIcono = (ico, txt, clase, fn) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn ' + clase, onclick: fn });
  b.append(icono(ico), ' ' + txt);
  return b;
};
function pintarGuiado() {
  const guiado = config.modoGuiado;
  const j = guiado && !g.cerrada && !g.cara ? G.jugadorActual(g) : null;
  $('#turno').hidden = !j;
  if (j) {
    const quien = etiquetaJugador(j.jugador, j.familia), sig = G.jugadorSiguiente(g);
    $('#turno-quien').textContent = j.robo ? `Robo: ${quien}` : `Turno de ${quien}`;
    $('#turno-sigue').textContent = j.robo ? `Si acierta se lleva el banco; si falla o se acaba el tiempo, el banco es de ${g.familias[g.turno].nombre}.` : sig ? `Sigue ${etiquetaJugador(sig.jugador, sig.familia)}` : '';
    conIcono($('#turno-fallo'), 'x', j.robo ? 'No acertó' : 'Respuesta incorrecta');
    $('#turno-ayuda').textContent = j.robo ? 'Toca la respuesta en el tablero si acertó; si falla o se acaba el tiempo, la ronda cierra y el banco se queda con quien jugaba.' : 'Toca la respuesta en el tablero si acertó; si falla o se acaba el tiempo es strike y pasa el siguiente.';
    conIcono($('#turno-pausa'), relojT ? 'pause' : 'play', relojT ? 'Pausar reloj' : 'Seguir');
  }
  const r = guiado ? G.resumenRonda(g) : null;
  $('#cierre').hidden = !r;
  if (!r) return;
  $('#cierre').style.setProperty('--c', r.color);
  $('#cierre-texto').textContent = r.texto;
  $('#cierre-detalle').textContent = r.detalle + (r.mult > 1 ? ` · banco ${r.banco} por x${r.mult}` : '');
  $('#cierre-marcador').replaceChildren(...r.marcador.map(m => {
    const d = document.createElement('span'); d.className = 'chip-marcador'; d.style.setProperty('--c', m.color);
    d.append(m.nombre + ' ', Object.assign(document.createElement('b'), { textContent: m.puntos }));
    return d;
  }));
  const ultima = esUltima(), auto = config.entreRondas === 'auto';
  $('#cierre-acc').replaceChildren(...(auto
    ? [btnIcono(entrePausa ? 'play' : 'pause', entrePausa ? 'Continuar' : 'Pausar', '', alternarEntre), btnIcono('skip-forward', ultima ? 'Ver resultado ya' : 'Siguiente ya', 'grande', siguienteRonda)]
    : [btnIcono('skip-forward', ultima ? 'Ver resultado' : 'Siguiente ronda', 'grande', siguienteRonda)]));
  pintarCuentaCierre();
}
function pintarCuentaCierre() {
  const ultima = esUltima(), que = ultima ? 'La partida termina' : 'Siguiente ronda';
  $('#cierre-cuenta').textContent = config.entreRondas !== 'auto' ? `Cuando estés listo pulsa «${ultima ? 'Ver resultado' : 'Siguiente ronda'}».`
    : entrePausa ? `${que}: en pausa (faltan ${entreSeg} s)` : entreActiva() ? `${que} en ${entreSeg} s` : '';
}

function detenerEntre() {
  const activa = entreActiva();
  if (entreT) { clearInterval(entreT); entreT = null; }
  entreSeg = 0; entrePausa = false; entreRonda = -1;
  if (activa) enviar({ t: 'entre', seg: null });
}
function avisarEntre() { enviar({ t: 'entre', seg: entreSeg, pausa: entrePausa }); pintarCuentaCierre(); pintarBarra(); }
function alternarEntre() {
  if (!entreActiva()) return;
  entrePausa = !entrePausa;
  pintarGuiado(); avisarEntre(); emitir();
}
// Al cerrar la ronda (por cualquier camino) arranca la cuenta si la siguiente ronda es automática; con 'manual' el resumen espera al botón.
function sincronizarEntre() {
  const cierre = config.modoGuiado && !fin && g && g.cerrada && g.cierre && $('#juego').classList.contains('activa');
  if (!cierre) { detenerEntre(); return; }
  if (config.entreRondas !== 'auto' || entreRonda === g.ronda) return;
  entreRonda = g.ronda; entreSeg = config.entreSeg; entrePausa = false;
  entreT = setInterval(() => {
    if (entrePausa) return;
    entreSeg--;
    if (entreSeg > 0) return avisarEntre();
    siguienteRonda();             // mismo camino que el botón (incluido su cara a cara); ella misma detiene la cuenta
  }, 1000);
}

function terminar() {
  detenerTimer(); detenerReloj(); detenerEntre();
  fin = true;
  const w = G.ganador(g);
  if (w) conIcono($('#ganador'), 'trophy', w.nombre); else $('#ganador').textContent = '¡Empate!';
  const res = $('#resumen');
  res.replaceChildren(...g.familias.map(f => Object.assign(document.createElement('div'), { textContent: `${f.nombre}: ${f.puntos}` })),
    Object.assign(document.createElement('div'), { textContent: `Rondas jugadas: ${g.ronda}` }));
  $('#btn-rf').hidden = config.rondaFinal === 'no';
  ir('final'); sfx('ganador'); confetti($('#confetti'));
  enviar({ t: 'confetti' });
  emitir(); guardarPartida();
}

// ---------- Ronda final ----------
let timerFinal = null, segFinal = 0;
const detenerFinal = () => { if (timerFinal) { clearInterval(timerFinal); timerFinal = null; sfx('timer', true); } enviar({ t: 'reloj', seg: null }); };

$('#btn-rf').onclick = async () => {
  const qs = [];
  for (let i = 0; i < 5; i++) { const q = await cola?.siguiente(); if (q) qs.push(q); }
  if (qs.length < 5) return mostrarAviso('No hay 5 preguntas disponibles para la ronda final.');
  const w = G.ganador(g);
  G.iniciarFinal(g, qs, { familia: w ? g.familias.indexOf(w) : 0, segJ1: config.finalSegJ1, segJ2: config.finalSegJ2, meta: config.finalMeta, premio: config.finalPremio });
  $('#rf-familia').replaceChildren(...g.familias.map((f, i) => new Option(f.nombre, i)));
  $('#rf-familia').value = String(g.final.familia);
  ir('rfinal'); renderFinal();
};
$('#rf-familia').onchange = e => { if (G.elegirFamiliaFinal(g, +e.target.value)) renderFinal(); };
// Selectores de los dos jugadores (solo si la familia tiene al menos 2 integrantes): una elección repetida se intercambia.
function posJugadorFinal(f, p) { return G.ordenMiembros(g.familias[f.familia]).findIndex(m => m.nombre === f.jugadores?.[p]); }
function elegirJugadorRF(p, pos) {
  const f = g.final, otro = posJugadorFinal(f, 1 - p), antes = posJugadorFinal(f, p);
  const nuevo = p === 0 ? [pos, pos === otro ? antes : otro] : [pos === otro ? antes : otro, pos];
  if (G.elegirJugadoresFinal(g, nuevo)) renderFinal();
}
$('#rf-j1').onchange = e => elegirJugadorRF(0, +e.target.value);
$('#rf-j2').onchange = e => elegirJugadorRF(1, +e.target.value);
function pintarSelectoresRF(f) {
  const orden = G.ordenMiembros(g.familias[f.familia]), hay = f.fase === 'listo' && orden.length >= 2;
  for (const p of [0, 1]) {
    $(`#rf-j${p + 1}-lbl`).hidden = !hay;
    if (!hay) continue;
    const sel = $(`#rf-j${p + 1}`);
    sel.replaceChildren(...orden.map((m, i) => new Option(m.nombre, i)));
    sel.value = String(posJugadorFinal(f, p));
  }
}

function turnoFinal() {      // arranca el reloj del jugador que acaba de empezar
  const f = g.final;
  if (timerFinal) { clearInterval(timerFinal); timerFinal = null; }
  segFinal = f.jugador === 0 ? f.segJ1 : f.segJ2;
  sfx('timer'); enviar({ t: 'reloj', seg: segFinal }); pintarRelojFinal();
  timerFinal = setInterval(() => {
    segFinal--; enviar({ t: 'reloj', seg: segFinal }); pintarRelojFinal();
    if (segFinal <= 0) { detenerFinal(); G.terminarTurnoFinal(g); sfx('incorrecto'); renderFinal(); }
  }, 1000);
}
function pintarRelojFinal() { const r = $('#rf-reloj'); r.hidden = !timerFinal; r.textContent = segFinal; r.classList.toggle('urgente', segFinal <= 5); }

function responderRF(indice) {
  const r = G.responderFinal(g, indice);
  if (r === 'repetida') { sfx('incorrecto'); renderFinal(`Esa respuesta ya la dijo ${nombreRF(g.final, 0, 'el jugador 1')}: pide otra.`); return; }
  if (!r) return;
  sfx(indice === null ? 'incorrecto' : 'correcto');
  if (r === 'fin') detenerFinal();
  renderFinal();
}
$('#rf-nosabe').onclick = () => responderRF(null);
$('#rf-pasar').onclick = () => { if (G.pasarFinal(g)) { sfx('inicio'); renderFinal(); } };

// Nombre elegido del jugador (o el genérico si la familia no tiene integrantes registrados).
const nombreRF = (f, p, generico = `jugador ${p + 1}`) => f.jugadores?.[p] || generico;
const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);

function renderFinal(aviso = '') {
  const f = g.final;
  if (!f) { if (timerFinal) detenerFinal(); ir('final'); emitir(); return; }
  const fam = g.familias[f.familia];
  const activo = f.fase === 'j1' || f.fase === 'j2';
  // con nombres: "Ana (jugador 1)"; sin integrantes: "el jugador 1"
  const quien = p => (f.jugadores?.[p] ? `${f.jugadores[p]} (jugador ${p + 1})` : `el jugador ${p + 1}`);
  const el = p => (f.jugadores?.[p] ?? `el jugador ${p + 1}`);
  const estado = {
    listo: `${fam.nombre} juega la ronda final. ${nombreRF(f, 0, 'Jugador 1')}: ${f.segJ1} s · ${nombreRF(f, 1, 'Jugador 2')}: ${f.segJ2} s · meta ${f.meta} puntos.`,
    j1: `${mayus(quien(0))} de ${fam.nombre}: lee cada pregunta y toca lo que responda.`,
    entre: `${mayus(el(0))} terminó. ${mayus(el(1))} no debe haber escuchado las respuestas.`,
    j2: `${mayus(quien(1))} de ${fam.nombre}: no puede repetir las respuestas de ${el(0)}.`,
    cierre: `${mayus(el(1))} terminó. ¿Listos para revelar el resultado?`,
    resultado: '',
  }[f.fase];
  if (aviso) conIcono($('#rf-estado'), 'x', aviso); else $('#rf-estado').textContent = estado;
  $('#rf-fam').hidden = f.fase !== 'listo';
  if (f.fase === 'listo') pintarSelectoresRF(f);
  $('#rf-turno').hidden = !activo;
  const pend = G.pendientesFinal(f);
  $('#rf-pend').hidden = !pend.length;
  if (activo) {
    const q = f.preguntas[f.idx];
    $('#rf-pregunta').textContent = `Pregunta ${f.idx + 1} de ${f.preguntas.length}${pend.includes(f.idx) ? ' (la pasaste antes)' : ''}: ${q.titulo}`;
    const previa = f.jugador === 1 ? f.resp[0][f.idx]?.indice : null;
    $('#rf-resp').replaceChildren(...q.respuestas.map((r, i) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', onclick: () => responderRF(i) });
      b.textContent = `${r.texto} · ${r.puntos}` + (i === previa ? ` (ya la dijo ${el(0)})` : '');
      return b;
    }));
    // Pendientes: las preguntas que se pasaron y siguen sin respuesta (la actual se resalta)
    const caja = $('#rf-pend');
    caja.replaceChildren(...(pend.length ? [Object.assign(document.createElement('span'), { className: 'rf-pend-t', textContent: 'Pendientes:' })] : []),
      ...pend.map(i => { const c = document.createElement('span'); c.className = 'rf-pend-chip' + (i === f.idx ? ' actual' : ''); c.append(icono('arrow-counter-clockwise'), ` Pregunta ${i + 1}`); return c; }));
    const sinOtra = f.resp[f.jugador].filter(r => !r).length < 2;   // solo falta esta: no hay a dónde pasar
    $('#rf-pasar').disabled = sinOtra;
    $('#rf-pasar').title = sinOtra ? 'Es la única pregunta que falta' : '';
  }
  // tabla del anfitrión: ve todo
  const t = G.totalesFinal(f);
  const tabla = document.createElement('table'); tabla.className = 'rf-host';
  tabla.innerHTML = '<thead><tr><th>#</th><th>Pregunta</th><th></th><th></th></tr></thead><tbody></tbody><tfoot></tfoot>';
  tabla.tHead.rows[0].cells[2].textContent = nombreRF(f, 0, 'Jugador 1'); tabla.tHead.rows[0].cells[3].textContent = nombreRF(f, 1, 'Jugador 2');
  f.preguntas.forEach((q, i) => {
    const tr = document.createElement('tr'); if (activo && i === f.idx) tr.className = 'actual';
    const cel = (r, p) => (r ? `${r.texto} · ${r.puntos}` : activo && p === f.jugador && pend.includes(i) ? 'Pasada' : '');
    [String(i + 1), q.titulo, cel(f.resp[0][i], 0), cel(f.resp[1][i], 1)].forEach(txt => tr.append(Object.assign(document.createElement('td'), { textContent: txt })));
    tabla.tBodies[0].append(tr);
  });
  tabla.tFoot.innerHTML = `<tr><td></td><td>Total (meta ${f.meta})</td><td>${t.jugador[0]}</td><td>${t.jugador[1]} · suma ${t.total}</td></tr>`;
  $('#rf-tabla').replaceChildren(tabla);
  const btn = (txt, clase, fn) => Object.assign(document.createElement('button'), { type: 'button', className: 'btn ' + clase, textContent: txt, onclick: fn });
  const acc = [];
  if (f.fase === 'listo') acc.push(btn(`Empezar jugador 1${f.jugadores?.[0] ? ': ' + f.jugadores[0] : ''} (${f.segJ1} s)`, 'grande', () => { sfx('inicio'); G.empezarTurnoFinal(g); renderFinal(); turnoFinal(); }), btn('Cancelar ronda final', '', () => { G.saltarFinal(g); renderFinal(); }));
  if (activo) acc.push(btn('Terminar turno ahora', 'rojo', () => { detenerFinal(); G.terminarTurnoFinal(g); renderFinal(); }));
  if (f.fase === 'entre') acc.push(btn(`Empezar jugador 2${f.jugadores?.[1] ? ': ' + f.jugadores[1] : ''} (${f.segJ2} s)`, 'grande', () => { sfx('inicio'); G.empezarTurnoFinal(g); renderFinal(); turnoFinal(); }));
  if (f.fase === 'cierre') acc.push(btn('Revelar resultado', 'grande', () => {
    G.revelarFinal(g); const ok = G.totalesFinal(g.final).gano;
    sfx(ok ? 'ganador' : 'incorrecto'); if (ok) { confetti($('#confetti')); enviar({ t: 'confetti' }); }
    renderFinal();
  }));
  if (f.fase === 'resultado') {
    { const e = $('#rf-estado'), m = t.gano ? `¡${f.premio ? 'Premio mayor: ' + f.premio : 'Premio mayor'}! ${t.total} puntos (meta ${f.meta}).` : `Se quedaron en ${t.total} puntos: faltaron ${f.meta - t.total} para la meta.`; if (t.gano) conIcono(e, 'trophy', m); else e.textContent = m; }
    acc.push(btn('Volver a la pantalla final', 'grande', () => { G.saltarFinal(g); renderFinal(); }));
  }
  $('#rf-acc').replaceChildren(...acc);
  if (!activo) pintarRelojFinal();
  emitir();
}

init();
