import { crearCanalLocal, crearCanalRealtime, esSalaEnLinea, limpiarSala } from './channel.js';
import { crearDb } from '../../../shared/gc.js';
import { pintarMarcador, pintarTablero, pintarStrikes, aplicarApariencia } from './render.js';
import { configurarAudio, sonar, detener, prepararAudio } from './audio.js';
import { confetti } from './confetti.js';

const $ = s => document.querySelector(s);
const sala = limpiarSala(new URLSearchParams(location.search).get('sala'));
$('#sala').textContent = sala;
let canal = null;
let ui = { donde: 'auto' }, hayAnfitrion = false;

function ir(id) { document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id)); }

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
  catch { $('#conexion').textContent = '⚠ No se pudo conectar con el Game Center.'; }
}

canal?.alEstado(e => { $('#conexion').textContent = e === 'error' ? '⚠ Sin conexión con el servidor. Reintentando…' : ''; });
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

function pintarCara(c, familias) {
  const el = $('#cara-pub');
  el.hidden = !c;
  if (!c) return;
  const eq = el.querySelectorAll('.cara-eq');
  familias.slice(0, 2).forEach((f, i) => {
    eq[i].textContent = f.nombre; eq[i].style.setProperty('--c', f.color);
    eq[i].classList.toggle('zumbo', c.buzz === i);
    eq[i].classList.toggle('gana', c.fase === 'decide' && c.ganador === i);
  });
  const n = i => familias[i]?.nombre ?? '';
  el.querySelector('.cara-msg').textContent = {
    abierto: '¡Zumbadores listos!', responde1: `Responde ${n(c.buzz)}`, responde2: `Ahora responde ${n(c.buzz === null ? null : 1 - c.buzz)}`,
    decide: `${n(c.ganador)} gana el control… ¿jugar o pasar?`, nulo: 'Nadie acertó. ¡Otra vez!',
  }[c.fase] ?? '';
}

function relojPintar(seg) {
  const r = $('#reloj');
  r.hidden = seg == null;
  r.textContent = seg ?? '';
  r.classList.toggle('urgente', seg != null && seg <= 5);
}

function pintar(g, nuevaUi, fin) {
  ui = nuevaUi;
  aplicarApariencia(ui, true);
  configurarAudio({ volumen: ui.volumen, silencio: ui.silencio });
  if (fin) {
    clearTimeout(avisoT); $('#aviso').hidden = true;
    const top = Math.max(...g.familias.map(f => f.puntos));
    const ws = g.familias.filter(f => f.puntos === top);
    $('#ganador').textContent = ws.length === 1 ? '🏆 ' + ws[0].nombre : '¡Empate!';
    const resumen = $('#resumen');
    resumen.replaceChildren(...g.familias.map(f => Object.assign(document.createElement('div'), { textContent: `${f.nombre}: ${f.puntos}` })));
    return ir('final');
  }
  if (!g.ronda) return ir('espera');
  ir('juego');
  pintarMarcador($('#familias'), g);
  pintarCara(g.cara, g.familias);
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
