// Pantalla pública (TV): recibe del anfitrión la instantánea pública y avisos de reloj, sonido y confeti. Nunca recibe la palabra en juego.
import { crearCanalLocal, crearCanalRealtime, esSalaEnLinea, limpiarSala } from './red.js';
import { crearDb, conIcono } from '../../../shared/gc.js';
import { pintarPasos, pintarMarcador, pintarPalabras, pintarRoster, aplicarApariencia, motorPublico, etiquetaActor, plural, ajustarLista, claseLargo } from './vista.js';
import { pasoActual, queSigue, resumenTurno } from './engine.js';
import { configurarAudio, sonar, detener, prepararAudio } from './audio.js';
import { confetti } from '../../../shared/confetti.js';

const $ = s => document.querySelector(s);
const sala = limpiarSala(new URLSearchParams(location.search).get('sala'));
$('#sala').textContent = sala;
let canal = null, ui = {}, estado = null, relojSeg = null, relojPausa = false, entre = null, vistas = { turno: null, n: 0 };

function ir(id) {
  document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id));
  $('#barra').hidden = !estado || id === 'codigo';
}
function pintarBarra() {
  if (!estado) return;
  const gp = motorPublico(estado), registro = !!ui?.registro;
  pintarPasos($('#pasos'), pasoActual(gp, { registro }));
  $('#que-sigue').textContent = queSigue(gp, { seg: gp.turno?.fase === 'resumen' ? entre?.seg ?? undefined : relojSeg ?? undefined, registro });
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
  if (m.t === 'estado') pintar(m.g, m.ui);
  else if (m.t === 'sfx') { if (m.parar) detener(m.n); else sonar(m.n); }
  else if (m.t === 'confetti') confetti($('#confetti'));
  else if (m.t === 'reloj') { relojSeg = m.seg ?? null; relojPausa = !!m.pausa; pintarReloj(); pintarBarra(); }
  else if (m.t === 'entre') { entre = m.seg == null ? null : { seg: m.seg, pausa: !!m.pausa }; pintarCuenta(); pintarBarra(); }
  else if (m.t === 'aviso') mostrarAviso(m.seg);
});

let avisoT, idTurnoAviso = null;
function mostrarAviso(seg = 2.5) {
  const a = $('#aviso');
  a.hidden = false; a.classList.remove('sale');
  clearTimeout(avisoT);
  avisoT = setTimeout(() => { a.classList.add('sale'); avisoT = setTimeout(() => { a.hidden = true; }, 400); }, seg * 1000);
}

function pintarReloj() {
  const r = $('#reloj'), t = estado?.turno, visible = t?.fase === 'actuando';
  const seg = relojSeg ?? t?.restante;
  r.hidden = !visible || seg == null;
  if (r.hidden) return;
  conIcono(r, relojPausa ? 'pause' : 'timer', String(Math.max(0, Math.ceil(seg))));
  r.classList.toggle('urgente', seg <= 5);
}
function pintarCuenta() {
  const c = $('#cierre-pub .cierre-cuenta'), g = estado;
  if (!g?.resumen) return;
  const ultimo = g.turnoNum >= g.turnosTotal;
  const texto = g.entreTurnos !== 'auto' || !entre ? '' : `${ultimo ? 'La partida termina' : 'Siguiente turno'} ${entre.pausa ? `en pausa (${entre.seg} s)` : `en ${entre.seg} s`}`;
  c.textContent = texto; c.hidden = !texto;
}

// Revelado: cada palabra juzgada aparece grande (acertada en dorado con sus puntos; saltada o perdida en gris).
function pintarRevela(g) {
  const t = g.turno, el = $('#revela');
  if (vistas.turno !== t.id) vistas = { turno: t.id, n: 0 };
  const nuevas = t.palabras.length > vistas.n;
  const ultima = t.palabras.at(-1);
  const tag = $('#rev-tag'), texto = $('#rev-texto'), pts = $('#rev-pts');
  el.dataset.estado = ultima ? ultima.estado : 'espera';
  if (t.fase === 'listo') {
    el.dataset.estado = 'espera';
    tag.textContent = t.actor ? `${t.actor} se prepara` : 'Se prepara el equipo';
    texto.textContent = '¿Listos?'; pts.hidden = true;
  } else if (!ultima) {
    tag.textContent = '¡Adivinen la palabra!';
    texto.textContent = '• • •'; pts.hidden = true;
  } else {
    tag.textContent = { acertada: ultima.bono ? '¡Correcto y rapidísimo!' : '¡Correcto!', saltada: 'Saltada', perdida: 'Se acabó el tiempo' }[ultima.estado];
    texto.textContent = ultima.texto;
    pts.hidden = ultima.estado !== 'acertada'; pts.textContent = `+${ultima.puntos}`;
  }
  texto.className = 'rev-texto ' + (ultima && t.fase !== 'listo' ? claseLargo(ultima.texto) : '');
  if (nuevas && ultima) { el.classList.remove('nuevo'); void el.offsetWidth; el.classList.add('nuevo'); }
  vistas.n = t.palabras.length;
  // las palabras ya juzgadas (menos la última, que está en grande)
  pintarPalabras($('#rev-lista'), t.palabras.slice(0, -1));
  $('#rev-lista').hidden = t.palabras.length < 2;
  ajustarLista($('#rev-lista'));
}

function pintarJuego(g) {
  const t = g.turno, resumen = t.fase === 'resumen';
  pintarMarcador($('#familias'), g.equipos, resumen ? null : t.equipo);
  $('#ronda').textContent = `Ronda ${g.ronda} de ${g.rondasMax} · Turno ${g.turnoNum} de ${g.turnosTotal}`;
  $('#aciertos').textContent = `${plural(t.aciertos, 'acierto', 'aciertos')} · ${plural(t.puntosTurno, 'punto', 'puntos')}`;
  const card = $('#turno-card'), eq = g.equipos[t.equipo];
  card.hidden = resumen; $('#revela').hidden = resumen;
  card.style.setProperty('--c', eq.color);
  $('#t-tag').textContent = t.fase === 'listo' ? 'Se prepara' : 'Actúa ahora';
  $('#t-actor').textContent = t.actor ?? eq.nombre;
  $('#t-equipo').textContent = t.actor ? eq.nombre : '';
  if (!resumen) pintarRevela(g);
  pintarReloj();
  const b = $('#cierre-pub');
  b.hidden = !resumen;
  if (resumen) {
    const r = g.resumen;
    b.style.setProperty('--c', eq.color);
    b.querySelector('.cierre-texto').textContent = `${etiquetaActor(r.actor, eq.nombre)} sumó ${plural(r.puntos, 'punto', 'puntos')}`;
    b.querySelector('.cierre-detalle').textContent = `${plural(r.aciertos, 'acierto', 'aciertos')} · ${plural(r.saltadas, 'saltada', 'saltadas')} · ${plural(r.perdidas, 'perdida', 'perdidas')}`;
    pintarPalabras(b.querySelector('.palabras'), r.palabras, { vacio: 'No hubo palabras en este turno.' });
    ajustarLista(b.querySelector('.palabras'));
    pintarCuenta();
  }
}

function pintarFinal(g) {
  const gan = g.ganador === null ? null : g.equipos[g.ganador];
  if (gan) conIcono($('#ganador'), 'trophy', `Ganó ${gan.nombre}`); else $('#ganador').textContent = '¡Empate!';
  $('#resumen').replaceChildren(...g.equipos.map(e => {
    const d = document.createElement('div'); d.className = 'familia'; d.style.setProperty('--c', e.color);
    d.classList.toggle('turno', e === gan);
    d.innerHTML = '<span class="nombre"></span><b class="pts"></b>'; d.querySelector('.nombre').textContent = e.nombre; d.querySelector('.pts').textContent = e.puntos;
    return d;
  }));
}

function pintarEspera(g, registro) {
  const hay = g.equipos.some(e => e.miembros?.length);
  $('#roster').hidden = !(registro || hay);
  if (!$('#roster').hidden) pintarRoster($('#roster'), g.equipos);
  $('#espera').classList.toggle('con-roster', !$('#roster').hidden);
  $('#espera-txt').textContent = registro ? 'Registro de jugadores…' : 'Esperando al anfitrión…';
}

function pintar(g, nuevaUi) {
  ui = nuevaUi ?? {};
  estado = g; entre = ui.entre ?? null;
  if (g.turno?.fase !== 'actuando') { relojSeg = null; relojPausa = false; } else relojPausa = !!ui.pausa;
  if (g.turno?.id !== idTurnoAviso) { idTurnoAviso = g.turno?.id; clearTimeout(avisoT); $('#aviso').hidden = true; }      // el ¡TIEMPO! de un turno no tapa el siguiente
  pintarBarra();
  aplicarApariencia(ui, true);
  configurarAudio({ volumen: ui.volumen, silencio: ui.silencio });
  if (g.fase === 'final') { clearTimeout(avisoT); $('#aviso').hidden = true; pintarFinal(g); return ir('final'); }
  if (g.fase === 'registro' || !g.turno) { pintarEspera(g, !!ui.registro); return ir('espera'); }
  ir('juego');
  pintarJuego(g);
}

// Si cambia el tamaño de la ventana se repinta: las listas se recortan a lo que cabe.
let reT; addEventListener('resize', () => { clearTimeout(reT); reT = setTimeout(() => estado && pintar(estado, ui), 150); });
canal?.anunciarPublica();
