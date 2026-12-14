import { ColaPreguntas } from './questions.js';
import * as G from './engine.js';
import { cargarBanco, cargarCustom, store, estadoBanco } from './sources.js';
import { sonar, detener, configurarAudio } from './audio.js';
import { confetti } from './confetti.js';
import { crearCanalLocal, codigoSala, instantaneaPublica } from './channel.js';
import { pintarMarcador, pintarTablero, pintarStrikes, aplicarApariencia } from './render.js';
import { cargarConfig, guardarConfig, normalizar, TEMAS } from './config.js';

const $ = s => document.querySelector(s);
const CLAVE_PARTIDA = 'mx_partida';
let banco = [], cola = null, g = null, config = cargarConfig(), timer = null, segundos = 0, publicoAbierto = false, fin = false;

// --- Sala y canal con la pantalla pública ---
const sala = sessionStorage.getItem('mx_sala') || codigoSala();
try { sessionStorage.setItem('mx_sala', sala); } catch { /* sin storage */ }
const canal = crearCanalLocal(sala);
canal.alRecibir(m => {
  if (m.t === 'hola') { publicoAbierto = true; marcarPublica(); emitir(); }
  else if (m.t === 'adios') { publicoAbierto = false; marcarPublica(); }
});
const urlPublica = () => new URL(`publico.html?sala=${sala}`, location.href).href;
const abrirPublica = () => window.open(urlPublica(), 'mx-publica', 'popup,width=1280,height=720');
function marcarPublica() { $('#estado-publica').textContent = publicoAbierto ? '📺 Pantalla pública conectada' : '📺 Sin pantalla pública'; }

function ui() { return { tema: config.tema, fuente: config.fuente, volumen: config.volumen, silencio: config.silencio, donde: config.donde, verPregunta: config.verPregunta }; }
function emitir() {
  if (!g) return;
  canal.enviar({ t: 'estado', ...instantaneaPublica(g, ui()), fin });
}
function sfx(n, parar = false) {
  const local = config.donde === 'anfitrion' || config.donde === 'ambos' || (config.donde === 'auto' && !publicoAbierto);
  if (local) parar ? detener(n) : sonar(n);
  canal.enviar({ t: 'sfx', n, parar });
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
  for (const k of ['strikes', 'segundos', 'modo', 'rondas', 'objetivo', 'mult', 'multFinal', 'volumen', 'donde', 'tema', 'fuente', 'avisoSeg']) f[k].value = c[k];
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
    strikes: f.strikes.value, segundos: f.segundos.value, robo: f.robo.checked, tiempoCuentaStrike: f.tiempoCuentaStrike.checked, modo: f.modo.value, rondas: f.rondas.value,
    objetivo: f.objetivo.value, mult: f.mult.value, multFinal: f.multFinal.value,
    banco: f.banco.checked, custom: f.custom.checked,
    categorias: [...document.querySelectorAll('#categorias input:checked')].map(i => i.value), verPregunta: f.verPregunta.checked,
    volumen: f.volumen.value, silencio: f.silencio.checked, donde: f.donde.value, tema: f.tema.value, fuente: f.fuente.value, avisoSeg: f.avisoSeg.value,
  });
}
$('#form-config').addEventListener('input', () => { actualizarForm(); aplicarApariencia(leerForm()); });
$('#btn-historial').onclick = () => { store.set('jugadas', '[]'); mostrarAviso('Historial reiniciado: todas las preguntas pueden volver a salir.'); };
$('#btn-publica-config').onclick = abrirPublica;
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
  g = G.nuevaPartida({
    familias: config.equipos, mult: config.mult, multFinal: config.multFinal, maxStrikes: config.strikes, robo: config.robo,
    rondas: config.modo === 'rondas' ? config.rondas : 0, objetivo: config.modo === 'puntos' ? config.objetivo : 0,
  });
  fin = false;
  prepararJuego();
  sfx('inicio');
  await siguienteRonda();
});

$('#btn-continuar').onclick = () => {
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_PARTIDA));
    config = normalizar(guardada.config); g = guardada.g;
    cola = armarCola(config);
    if (!g?.pregunta || !cola) throw new Error('inválida');
  } catch { localStorage.removeItem(CLAVE_PARTIDA); $('#btn-continuar').hidden = true; return; }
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
  g.familias.forEach((f, i) => { cont.children[i].textContent = 'Dar a ' + f.nombre; cont.children[i].disabled = g.cerrada; });
}

function render(nuevaPregunta = false) {
  pintarMarcador($('#familias'), g, { onTurno: i => { G.setTurno(g, i); render(); } });
  botonesDar();
  const ultima = G.ultimaRonda(g) || G.objetivoAlcanzado(g);
  $('#ronda').textContent = 'Ronda ' + g.ronda + (g.rondasMax ? ' de ' + g.rondasMax : '') + (g.objetivo ? ` · meta ${g.objetivo}` : '');
  $('#banco').textContent = g.banco;
  $('#mult').value = g.mult;
  $('#robo').hidden = !g.enRobo;
  botonesRobo();
  $('#pregunta').textContent = g.pregunta.titulo;
  pintarTablero($('#tablero'), { ronda: g.ronda, respuestas: g.pregunta.respuestas, reveladas: g.reveladas }, { host: true, onRevelar: revelar });
  pintarStrikes($('#strikes'), g.strikes);
  for (const id of ['#btn-x', '#btn-todas']) $(id).disabled = g.cerrada;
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
function revelar(i) { if (G.revelar(g, i)) { sfx('correcto'); render(); } }
function dar(i) {
  detenerTimer();
  if (g.cerrada) return;
  G.asignar(g, i);
  G.revelarTodas(g); sfx('ganador'); render();
}
function avisar(tipo, extra = {}) { canal.enviar({ t: 'aviso', tipo, n: g.strikes, seg: config.avisoSeg, ...extra }); }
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
  canal.enviar({ t: 'reloj', seg: null });
  $('#btn-timer').textContent = '⏱ ' + config.segundos;
}
$('#btn-timer').onclick = () => {
  if (timer) return detenerTimer();
  segundos = config.segundos; sfx('timer');
  canal.enviar({ t: 'reloj', seg: segundos });
  $('#btn-timer').textContent = '⏱ ' + segundos;
  timer = setInterval(() => {
    segundos--;
    $('#btn-timer').textContent = '⏱ ' + segundos;
    canal.enviar({ t: 'reloj', seg: segundos });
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
  canal.enviar({ t: 'confetti' });
  emitir(); guardarPartida();
}

init();
