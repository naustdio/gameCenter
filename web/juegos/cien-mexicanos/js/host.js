import { ColaPreguntas } from './questions.js';
import * as G from './engine.js';
import { cargarBanco, cargarCustom, store, estadoBanco } from './sources.js';
import { sonar, detener, configurarAudio } from './audio.js';
import { confetti } from './confetti.js';
import { crearCanalLocal, crearCanalRealtime, codigoSala, instantaneaPublica, LARGO_LINEA, LARGO_LOCAL } from './channel.js';
import { crearDb } from '../../../shared/gc.js';
import { pintarMarcador, pintarTablero, pintarStrikes, aplicarApariencia } from './render.js';
import { cargarConfig, guardarConfig, normalizar, TEMAS } from './config.js';

const $ = s => document.querySelector(s);
const CLAVE_PARTIDA = 'mx_partida';
let banco = [], cola = null, g = null, config = cargarConfig(), timer = null, segundos = 0, publicoAbierto = false, fin = false;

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
  canal.alRecibir(m => { if (m?.t === 'zumbido' && g?.cara) zumbo(m.equipo); });   // zumbadores de celular (el motor ignora todo menos el primero)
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
  const el = $('#estado-publica');
  if (!canal) el.textContent = '📺 Sin pantalla pública';
  else if (enLinea()) el.textContent = estadoCanal === 'error' ? '⚠ Sin conexión con el Game Center' : publicoAbierto ? `📺 Pantalla conectada (sala ${sala})` : `📺 Esperando la pantalla… sala ${sala}`;
  else el.textContent = publicoAbierto ? '📺 Pantalla pública conectada' : '📺 Sin pantalla pública';
  const panel = $('#sala-linea');
  panel.hidden = !(canal && enLinea() && !publicoAbierto && salaVisible);
  if (!panel.hidden) {
    $('#sala-url').textContent = urlSinCodigo();
    $('#sala-codigo').textContent = sala;
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    $('#sala-aviso').hidden = !local;
    $('#sala-aviso').textContent = local ? 'Estás abriendo el juego como "localhost": en la TV ese nombre no funciona. Cambia "localhost" por la dirección IP de esta computadora (Ajustes del Sistema → Red → Detalles), por ejemplo 192.168.1.20:8000.' : '';
  }
}
// El portapapeles solo existe en páginas seguras (https o localhost); en http://IP se muestra el enlace para copiarlo a mano.
async function copiar(url, boton, aQuien) {
  try { await navigator.clipboard.writeText(url); const t = boton.textContent; boton.textContent = '¡Copiado!'; setTimeout(() => { boton.textContent = t; }, 1500); }
  catch { prompt(`Copia este enlace (Cmd + C) y ábrelo en ${aQuien}:`, url); }
}
$('#sala-copiar').onclick = () => copiar(urlPublica(), $('#sala-copiar'), 'la TV');
const urlZumbador = i => new URL(`zumbador.html?sala=${sala}&equipo=${i + 1}`, location.href).href;
document.querySelectorAll('#cel-enlaces [data-eq]').forEach(b => { b.onclick = () => copiar(urlZumbador(+b.dataset.eq), b, 'el celular de la familia'); });

function ui() { return { tema: config.tema, fuente: config.fuente, volumen: config.volumen, silencio: config.silencio, donde: config.donde, verPregunta: config.verPregunta }; }
function emitir() {
  if (!g) return;
  enviar({ t: 'estado', ...instantaneaPublica(g, ui()), fin });
}
function sfx(n, parar = false) {
  const local = config.donde === 'anfitrion' || config.donde === 'ambos' || (config.donde === 'auto' && !publicoAbierto);
  if (local) parar ? detener(n) : sonar(n);
  enviar({ t: 'sfx', n, parar });
}
function guardarPartida() {
  try { fin ? localStorage.removeItem(CLAVE_PARTIDA) : localStorage.setItem(CLAVE_PARTIDA, JSON.stringify({ g, config })); } catch { /* sin storage */ }
}
function ir(id) { document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id)); }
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
  for (const k of ['strikes', 'segundos', 'modo', 'rondas', 'objetivo', 'mult', 'multFinal', 'caraACara', 'pantalla', 'volumen', 'donde', 'tema', 'fuente', 'avisoSeg']) f[k].value = c[k];
  for (const k of ['robo', 'tiempoCuentaStrike', 'banco', 'custom', 'verPregunta', 'silencio']) f[k].checked = c[k];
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
    equipos: Array.from({ length: n }, (_, i) => ({ nombre: f['eq' + i].value.trim(), color: f['col' + i].value })),
    caraACara: f.caraACara.value, strikes: f.strikes.value, segundos: f.segundos.value, robo: f.robo.checked, tiempoCuentaStrike: f.tiempoCuentaStrike.checked, modo: f.modo.value, rondas: f.rondas.value,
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
    rondas: config.modo === 'rondas' ? config.rondas : 0, objetivo: config.modo === 'puntos' ? config.objetivo : 0, cara: config.caraACara,
  });
  fin = false;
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
  fin = false; prepararJuego(); render(true);
};

function prepararJuego() {
  aplicarApariencia(config);
  configurarAudio({ volumen: config.volumen, silencio: config.silencio });
  $('#mult').value = '1';
  ir('juego');
  if (!publicoAbierto) abrirPublica();
}

async function siguienteRonda() {
  detenerTimer();
  if (G.ultimaRonda(g) || G.objetivoAlcanzado(g)) return terminar();
  const q = await cola.siguiente();
  if (!q) { mostrarAviso('No hay preguntas disponibles.'); return ir('config'); }
  G.iniciarRonda(g, q);
  render(true);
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
  pintarMarcador($('#familias'), g, { onTurno: i => { G.setTurno(g, i); render(); } });
  botonesDar();
  panelCara();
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
  $('#btn-sig').textContent = ultima ? 'Ver resultado' : 'Siguiente';
  $('#btn-timer').textContent = '⏱ ' + (timer ? segundos : config.segundos);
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
function panelCara() {
  const panel = $('#cara');
  panel.hidden = !g.cara;
  if (!g.cara) return;
  const c = g.cara, otro = c.buzz === null ? null : G.otroEquipo(c.buzz);
  const btn = (txt, clase, fn) => Object.assign(document.createElement('button'), { type: 'button', className: 'btn ' + clase, textContent: txt, onclick: fn });
  let texto, acciones;
  if (c.fase === 'abierto') {
    texto = `Zumbadores abiertos. El primero en zumbar bloquea al otro (A = ${nombreEq(0)} · L = ${nombreEq(1)}).`;
    acciones = [btn(`Zumbó ${nombreEq(0)}`, 'verde', () => zumbo(0)), btn(`Zumbó ${nombreEq(1)}`, 'verde', () => zumbo(1)), btn('Saltar cara a cara', '', saltarCara)];
  } else if (c.fase === 'responde1' || c.fase === 'responde2') {
    const quien = c.fase === 'responde1' ? c.buzz : otro;
    texto = `Responde ${nombreEq(quien)}: toca su respuesta en el tablero (o "No está").`;
    acciones = [btn('No está en el tablero', 'rojo', () => responder(null)), btn('Repetir zumbadores', '', repetirCara)];
  } else if (c.fase === 'decide') {
    texto = `${nombreEq(c.ganador)} gana el control. ¿Qué decide?`;
    acciones = [btn(`Jugar (${nombreEq(c.ganador)})`, 'verde', () => decidir(true)), btn(`Pasar (juega ${nombreEq(G.otroEquipo(c.ganador))})`, 'rojo', () => decidir(false))];
  } else {
    texto = 'Nadie acertó.';
    acciones = [btn('Repetir zumbadores', 'verde', repetirCara), btn('Saltar cara a cara', '', saltarCara)];
  }
  $('#cara-estado').textContent = texto;
  // Celulares como zumbadores (solo con la pantalla pública en otro dispositivo)
  const lineas = enLinea() ? `📱 Celulares: ${nombreEq(0)} ${celulares[0] ? '✓' : '✗'} · ${nombreEq(1)} ${celulares[1] ? '✓' : '✗'}`
    : '📱 Para zumbar con celulares elige "Pantalla pública en otro dispositivo" en la configuración.';
  $('#cara-celulares').textContent = lineas;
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
function avisoLocal(texto) {
  const t = $('#toast'); t.textContent = texto; t.hidden = false;
  $('#btn-timer').classList.add('parpadeo');
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; $('#btn-timer').classList.remove('parpadeo'); }, config.avisoSeg * 1000);
}
$('#btn-x').onclick = () => hacerStrike();
$('#mult').onchange = e => { G.setMultiplicador(g, +e.target.value); render(); };
$('#btn-todas').onclick = () => { G.revelarTodas(g); render(); };
$('#btn-sig').onclick = siguienteRonda;
$('#btn-fin').onclick = () => confirm('¿Terminar la partida?') && terminar();

function detenerTimer() {
  if (timer) { clearInterval(timer); timer = null; sfx('timer', true); }
  enviar({ t: 'reloj', seg: null });
  $('#btn-timer').textContent = '⏱ ' + config.segundos;
}
$('#btn-timer').onclick = () => {
  if (timer) return detenerTimer();
  segundos = config.segundos; sfx('timer');
  enviar({ t: 'reloj', seg: segundos });
  $('#btn-timer').textContent = '⏱ ' + segundos;
  timer = setInterval(() => {
    segundos--;
    $('#btn-timer').textContent = '⏱ ' + segundos;
    enviar({ t: 'reloj', seg: segundos });
    if (segundos <= 0) {
      detenerTimer();
      avisoLocal('⏱ ¡Se acabó el tiempo!');
      if (!(config.tiempoCuentaStrike && hacerStrike({ tiempo: true }))) { sfx('incorrecto'); avisar('tiempo'); }
    }
  }, 1000);
};

function terminar() {
  detenerTimer();
  fin = true;
  const w = G.ganador(g);
  $('#ganador').textContent = w ? '🏆 ' + w.nombre : '¡Empate!';
  const res = $('#resumen');
  res.replaceChildren(...g.familias.map(f => Object.assign(document.createElement('div'), { textContent: `${f.nombre}: ${f.puntos}` })),
    Object.assign(document.createElement('div'), { textContent: `Rondas jugadas: ${g.ronda}` }));
  ir('final'); sfx('ganador'); confetti($('#confetti'));
  enviar({ t: 'confetti' });
  emitir(); guardarPartida();
}

init();
