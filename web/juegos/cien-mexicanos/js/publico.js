import { crearCanalLocal, crearCanalRealtime, esSalaEnLinea, limpiarSala } from './channel.js';
import { crearDb, conIcono } from '../../../shared/gc.js';
import { pintarMarcador, pintarTablero, pintarStrikes, aplicarApariencia, pintarPasos, pintarRoster, etiquetaJugador } from './render.js';
import { pasoActual, queSigue, parActual, quienResponde } from './engine.js';
import { configurarAudio, sonar, detener, prepararAudio } from './audio.js';
import { confetti } from './confetti.js';

const $ = s => document.querySelector(s);
const sala = limpiarSala(new URLSearchParams(location.search).get('sala'));
$('#sala').textContent = sala;
let canal = null;
let ui = { donde: 'auto' }, hayAnfitrion = false;
let estado = null, relojSeg = null;     // último estado recibido y segundos del reloj en curso (para la línea "qué sigue")

function ir(id) {
  document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id));
  $('#barra').hidden = !estado || id === 'codigo';
}

// El estado público no trae la pregunta completa: se arma un `g` mínimo para pasoActual / queSigue / parActual (sin respuestas ocultas).
const motor = g => ({ ...g, pregunta: g.ronda ? { titulo: g.titulo } : null });
function pintarBarra() {
  if (!estado) return;
  const { g, ui: u, fin } = estado, gp = motor(g), registro = !!u?.registro;
  pintarPasos($('#pasos'), pasoActual(gp, { registro, fin }));
  $('#que-sigue').textContent = queSigue(gp, { seg: relojSeg ?? undefined, registro, fin });
}

// Los navegadores bloquean el audio hasta que el usuario interactúa con la página.
$('#activar').onclick = () => { prepararAudio(); sonar('inicio'); detener('inicio'); $('#activar').remove(); };

$('#form-codigo').addEventListener('submit', e => {
  e.preventDefault();
  const c = limpiarSala(new FormData(e.target).get('sala'));
  if (!c) { const m = $('#codigo-msg'); m.hidden = false; m.textContent = 'El código tiene 4 o 6 letras y números. Revísalo en la pantalla del anfitrión.'; return; }
  location.search = '?sala=' + c;
});

if (!sala) ir('codigo');
else {
  try { canal = esSalaEnLinea(sala) ? crearCanalRealtime(await crearDb(), sala) : crearCanalLocal(sala); }
  catch { conIcono($('#conexion'), 'warning', 'No se pudo conectar con el Game Center.'); }
}

canal?.alEstado(e => { e === 'error' ? conIcono($('#conexion'), 'warning', 'Sin conexión con el servidor. Reintentando…') : $('#conexion').replaceChildren(); });
canal?.alRecibir(m => {
  hayAnfitrion = true;
  if (m.t === 'estado') pintar(m.g, m.ui, m.fin);
  else if (m.t === 'sfx') reproducir(m);
  else if (m.t === 'confetti') confetti($('#confetti'));
  else if (m.t === 'reloj') relojPintar(m.seg);
  else if (m.t === 'aviso') mostrarAviso(m);
});

function reproducir({ n, parar }) {
  if (ui.donde === 'anfitrion') return;
  parar ? detener(n) : sonar(n);
}

// Aviso a pantalla completa: N tachas (strikes acumulados) o "¡TIEMPO!". Un aviso nuevo reemplaza al anterior.
let avisoT;
function mostrarAviso({ tipo, n = 1, seg = 2.5, tiempo = false }) {
  const a = $('#aviso');
  a.dataset.tipo = tipo;
  a.style.setProperty('--n', Math.max(n, 1));
  $('#aviso .aviso-x').textContent = tipo === 'strike' ? Array(n).fill('✗').join(' ') : '';
  $('#aviso .aviso-txt').textContent = tipo === 'tiempo' || tiempo ? '¡TIEMPO!' : '';
  a.hidden = false;
  a.classList.remove('sale');
  clearTimeout(avisoT);
  avisoT = setTimeout(() => { a.classList.add('sale'); avisoT = setTimeout(() => { a.hidden = true; }, 400); }, seg * 1000);
}

function pintarCara(c, familias, g) {
  const el = $('#cara-pub');
  el.hidden = !c;
  if (!c) return;
  const eq = el.querySelectorAll('.cara-eq'), par = parActual(motor(g)), quien = quienResponde(motor(g));
  const conIntegrantes = par.some(p => p.jugador);
  familias.slice(0, 2).forEach((f, i) => {
    eq[i].querySelector('.cj').textContent = par[i].jugador ?? f.nombre;           // con integrantes: "Ana" y debajo de su nombre la familia
    eq[i].querySelector('.cf').textContent = par[i].jugador ? f.nombre : '';
    eq[i].style.setProperty('--c', f.color);
    eq[i].classList.toggle('zumbo', c.buzz === i);
    eq[i].classList.toggle('gana', c.fase === 'decide' && c.ganador === i);
    eq[i].classList.toggle('turno', quien?.equipo === i);
    const tag = el.querySelectorAll('.cara-tag')[i], fallo = c.intentos.some(t => t.equipo === i && t.rango === null);
    const texto = c.fase === 'decide' ? (c.ganador === i ? 'Gana el control' : '')
      : c.fase === 'nulo' || c.fase === 'agotado' ? ''           // el aviso de abajo ya lo dice
      : quien?.equipo === i ? 'Responde ahora'
      : fallo ? 'No acertó' : '';
    tag.textContent = texto; tag.classList.toggle('vacio', !texto); tag.classList.toggle('gana', c.fase === 'decide' && c.ganador === i);
  });
  const n = i => familias[i]?.nombre ?? '';
  const quienEs = quien ? etiquetaJugador(quien.jugador, quien.familia) : '';
  const nulo = !conIntegrantes || g.caraNulo === 'repetir' ? 'Nadie acertó. ¡Otra vez!' : 'Nadie acertó. Pasan los siguientes.';
  el.querySelector('.cara-msg').textContent = {
    abierto: '', responde1: '', responde2: '',
    decide: `${n(c.ganador)} elige: ¿jugar o pasar?`, nulo,
    agotado: 'Ya pasaron todos: el anfitrión decide quién juega.',
  }[c.fase] ?? '';
}

function relojPintar(seg) {
  relojSeg = seg ?? null; pintarBarra();
  for (const r of [$('#reloj'), $('#rfp-reloj')]) {
    r.hidden = seg == null;
    r.textContent = seg ?? '';
    r.classList.toggle('urgente', seg != null && seg <= 5);
  }
}

// Ronda final en la TV: columna del jugador que juega; las dos se revelan al final.
function pintarRondaFinal(f) {
  $('#rfp-familia').textContent = f.familia;
  $('#rfp-jugador').textContent = f.fase === 'listo' ? 'preparándose' : (f.fase === 'resultado' || f.fase === 'cierre') ? 'resultado' : `jugador ${f.jugador + 1}`;
  $('#rfp-meta').textContent = f.meta;
  const activa = f.fase === 'j1' ? 0 : f.fase === 'j2' ? 1 : null;
  const tabla = $('#rfp-tabla');
  if (tabla.children.length !== f.titulos.length) {
    tabla.replaceChildren(...f.titulos.map(() => {
      const fila = document.createElement('div'); fila.className = 'rf-fila';
      fila.innerHTML = '<div class="rf-q"></div><div class="rf-c"></div><div class="rf-c"></div>';
      return fila;
    }));
  }
  const cab = f.fase === 'resultado' ? ['Jugador 1', 'Jugador 2'] : [activa === 0 ? 'Jugador 1' : '', activa === 1 ? 'Jugador 2' : ''];
  tabla.dataset.cab = cab.join('|');
  f.titulos.forEach((t, i) => {
    const fila = tabla.children[i];
    fila.classList.toggle('actual', activa !== null && i === f.idx);
    fila.children[0].textContent = `${i + 1}. ${t}`;
    [0, 1].forEach(p => {
      const c = fila.children[p + 1], r = f.columnas[p][i];
      c.textContent = r ? `${r.texto} · ${r.puntos}` : '';
      c.classList.toggle('visible', !!r);
      c.classList.toggle('oculta-col', f.fase !== 'resultado' && activa !== p);
    });
  });
  $('#rfp-totales').textContent = f.fase === 'resultado'
    ? `Jugador 1: ${f.jugadores[0]} · Jugador 2: ${f.jugadores[1]} · TOTAL ${f.total}`
    : f.parcial !== null ? `Puntos del jugador ${f.jugador + 1}: ${f.parcial}` : '';
  $('#rfp-msg').textContent = ({
    listo: '¡Preparados! Ronda final.', entre: 'El jugador 2 sale al escenario…', cierre: '¡Vamos a ver cuánto sumaron!',
    resultado: f.gano ? `¡PREMIO MAYOR!${f.premio ? ' ' + f.premio : ''}` : `Se quedaron en ${f.total}: faltaron ${f.meta - f.total}`,
  })[f.fase] ?? '';
  if (f.fase === 'resultado' && f.gano) conIcono($('#rfp-msg'), 'trophy', $('#rfp-msg').textContent);
  $('#rfp-msg').classList.toggle('gano', f.fase === 'resultado' && !!f.gano);
}

// Registro: la TV muestra las familias con sus integrantes (el capitán con estrella) mientras se registran y mientras espera.
function pintarEspera(g, registro) {
  const hay = g.familias.some(f => f.miembros?.length);
  $('#roster').hidden = !(registro || hay);
  if (!$('#roster').hidden) pintarRoster($('#roster'), g.familias);
  $('#espera').classList.toggle('con-roster', !$('#roster').hidden);
  $('#espera-txt').textContent = registro ? 'Registro de jugadores…' : 'Esperando al anfitrión…';
}

function pintar(g, nuevaUi, fin) {
  ui = nuevaUi;
  estado = { g, ui: nuevaUi, fin: !!fin };
  pintarBarra();
  aplicarApariencia(ui, true);
  configurarAudio({ volumen: ui.volumen, silencio: ui.silencio });
  if (g.final) { pintarRondaFinal(g.final); return ir('rondafinal'); }
  if (fin) {
    clearTimeout(avisoT); $('#aviso').hidden = true;
    const top = Math.max(...g.familias.map(f => f.puntos));
    const ws = g.familias.filter(f => f.puntos === top);
    if (ws.length === 1) conIcono($('#ganador'), 'trophy', ws[0].nombre); else $('#ganador').textContent = '¡Empate!';
    const resumen = $('#resumen');
    resumen.replaceChildren(...g.familias.map(f => Object.assign(document.createElement('div'), { textContent: `${f.nombre}: ${f.puntos}` })));
    return ir('final');
  }
  if (!g.ronda) { pintarEspera(g, !!ui.registro); return ir('espera'); }
  ir('juego');
  pintarMarcador($('#familias'), g);
  pintarCara(g.cara, g.familias, g);
  $('#ronda').textContent = 'Ronda ' + g.ronda + (g.rondasMax ? ' de ' + g.rondasMax : '') + (g.objetivo ? ` · meta ${g.objetivo}` : '');
  $('#banco').textContent = g.banco;
  $('#mult').textContent = g.mult > 1 ? 'x' + g.mult : '';
  $('#robo').hidden = !g.enRobo;
  $('#robo').textContent = g.familias.length === 2 ? `¡Robo para ${g.familias[1 - g.turno].nombre}!` : '¡Oportunidad de robo!';
  $('#pregunta').textContent = g.titulo || '';
  pintarTablero($('#tablero'), { ronda: g.ronda, respuestas: g.respuestas, reveladas: g.respuestas.map(r => !!r) });
  pintarStrikes($('#strikes'), g.strikes);
}

canal?.anunciarPublica();
