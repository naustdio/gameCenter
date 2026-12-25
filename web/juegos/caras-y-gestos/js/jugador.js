// Celular de un jugador. Por la sala (pública) se registra y ve el marcador; por su canal privado (jugadorId) recibe SU palabra
// cuando le toca actuar y manda sus juicios. Quien no actúa (aunque esté registrado) nunca recibe una palabra en juego.
import { crearCanalLocal, crearCanalRealtime, crearCanalJugador, esSalaEnLinea, limpiarSala, idPrivado } from './red.js';
import { crearDb, conIcono } from '../../../shared/gc.js';
import { pintarPalabras, aplicarApariencia, motorPublico, plural, detalleResumen } from './vista.js';
import { queSigue, limpiarNombre, MAX_MIEMBROS, MODALIDADES } from './engine.js';
import { mensajesPrivados as M } from './canal.js';
import { confetti } from '../../../shared/confetti.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const sala = limpiarSala(params.get('sala'));
const NIVEL = { facil: 'Fácil · 1 punto', media: 'Media · 2 puntos', dificil: 'Difícil · 3 puntos' };

// Quién soy en esta pestaña: sessionStorage puede no existir (modo privado, bloqueado…), por eso todo va en try/catch.
const CLAVE = `cg_jugador_${sala}`;
const leer = () => { try { return JSON.parse(sessionStorage.getItem(CLAVE) || 'null') || {}; } catch { return {}; } };
const guardar = () => { try { sessionStorage.setItem(CLAVE, JSON.stringify(yo)); } catch { /* sin storage */ } };
const yo = { id: '', equipo: null, nombre: '', mirando: false, ...leer() };
if (!yo.id) { yo.id = idPrivado(); guardar(); }
const eqParam = { 1: 0, 2: 1 }[params.get('equipo')] ?? null;
if (eqParam !== null && yo.equipo === null) { yo.equipo = eqParam; guardar(); }

let canal = null, priv = null, pub = null, pubUi = {}, relojPub = null, pausaPub = false;
let confirmado = false, rechazo = '', regT = null, regIntentos = 0;
const nuevoPv = turnoId => ({ turnoId, turno: null, palabra: null, fin: null, seg: null, pausa: false, juzgada: null, cuenta: 0, listo: false });
let pv = nuevoPv(null), cuentaT = null, listoT = null, juicioT = null, holaT = 0, confettiHecho = false;

function ir(id) { document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id)); }
const vibrar = n => { try { navigator.vibrate?.(n); } catch { /* sin vibración */ } };

$('#form-codigo').addEventListener('submit', e => {
  e.preventDefault();
  const c = limpiarSala(new FormData(e.target).get('sala'));
  if (!c) { const m = $('#codigo-msg'); m.hidden = false; m.textContent = 'El código tiene 4 o 6 letras y números. Revísalo en la pantalla del anfitrión.'; return; }
  location.search = `?sala=${c}`;
});

// ---------- Equipo y nombre ----------
document.querySelectorAll('#equipo [data-eq]').forEach(b => { b.onclick = () => { yo.equipo = +b.dataset.eq; yo.mirando = false; guardar(); actualizar(); $('#rnombre').focus(); }; });
$('#solo-mirar').onclick = e => { e.preventDefault(); yo.mirando = true; yo.nombre = ''; guardar(); actualizar(); };
$('#n-sin').onclick = e => { e.preventDefault(); yo.mirando = true; yo.nombre = ''; guardar(); actualizar(); };
$('#n-cambiar').onclick = e => { e.preventDefault(); yo.equipo = null; guardar(); actualizar(); };
function volverANombre() { yo.nombre = ''; yo.mirando = false; confirmado = false; rechazo = ''; clearTimeout(regT); guardar(); actualizar(); }
$('#e-cambiar').onclick = e => { e.preventDefault(); volverANombre(); };
$('#form-nombre').addEventListener('submit', e => {
  e.preventDefault();
  const n = limpiarNombre($('#rnombre').value);
  if (!n) { $('#rnombre').focus(); return; }
  yo.nombre = n; yo.mirando = false; guardar();
  confirmado = false; rechazo = ''; regIntentos = 0;
  abrirPrivado(); registrar(); actualizar();
});

const equipoPub = () => pub?.equipos?.[yo.equipo];
const miLista = () => equipoPub()?.miembros ?? [];
const familiaLlena = () => miLista().length >= MAX_MIEMBROS;

// Registro: reintenta cada 2 s hasta que el anfitrión confirma por mi canal privado (los mensajes pueden perderse) y luego avisa cada 10 s
// (así el anfitrión me reconoce aunque se haya reiniciado). El jugadorId viaja en el mensaje de registro: es lo que le permite al anfitrión abrir mi canal privado.
function registrar() {
  clearTimeout(regT);
  if (!yo.nombre || yo.mirando || rechazo) return;
  if (!confirmado && ++regIntentos > 60) return;
  canal?.enviar({ t: 'registro', equipo: yo.equipo, nombre: yo.nombre, jugadorId: yo.id });
  regT = setTimeout(registrar, confirmado ? 10000 : 2000);
}
function abrirPrivado() {
  if (priv || !yo.nombre || yo.mirando) return;
  try {
    priv = crearCanalJugador(esSalaEnLinea(sala) ? dbPrivado : null, sala, yo.id);
    priv.alRecibir(alPrivado);
    priv.alEstado(e => { if (e === 'conectado') priv.enviar({ t: 'hola' }); $('#e-conexion').textContent = e === 'error' ? 'Sin conexión con el servidor. Reintentando…' : ''; });
  } catch { priv = null; }
}

// ---------- Canal privado (solo yo) ----------
function alPrivado(m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'registrado') {
    confirmado = !!m.ok;
    if (m.ok) { rechazo = ''; if (yo.nombre && m.nombre && m.nombre !== yo.nombre) { yo.nombre = m.nombre; guardar(); } }
    else if (m.motivo === 'quitado') { rechazo = ''; volverANombre(); rechazo = 'quitado'; }
    else rechazo = m.motivo || 'rechazado';
    return actualizar();
  }
  const id = m.turnoId ?? pv.turnoId;
  if (m.t === 'turno' || m.t === 'palabra' || m.t === 'fin' || m.t === 'reloj') {
    const turnoId = m.t === 'fin' ? m.resumen?.turnoId : id;
    if (turnoId !== pv.turnoId) { clearTimeout(cuentaT); clearTimeout(listoT); clearTimeout(juicioT); pv = nuevoPv(turnoId); }
  }
  if (m.t === 'turno') pv.turno = m;
  else if (m.t === 'palabra') { if (!pv.palabra || pv.palabra.id !== m.palabra.id) { pv.juzgada = null; vibrar(40); } pv.palabra = m.palabra; pv.fin = null; pv.listo = true; clearTimeout(listoT); }
  else if (m.t === 'reloj') {
    pv.seg = m.seg; pv.pausa = !!m.pausa;
    // el anfitrión dice que hay una palabra que yo no tengo (se perdió el mensaje): se la pido otra vez
    if (m.palabraId != null && pv.palabra?.id !== m.palabraId && Date.now() - holaT > 2000) { holaT = Date.now(); priv?.enviar({ t: 'hola' }); }
  } else if (m.t === 'fin') { pv.fin = m.resumen; pv.palabra = null; }
  actualizar();
}

// ---------- Mi turno ----------
const soyActor = () => !!pv.turno && !!pub?.turno && pv.turno.turnoId === pub.turno.id;
function estoyListo() {
  if (pv.cuenta || pv.listo) return;
  pv.cuenta = 3; vibrar(30); pintarCuenta();
  cuentaT = setInterval(() => {
    pv.cuenta--;
    if (pv.cuenta > 0) { vibrar(30); return pintarCuenta(); }
    clearInterval(cuentaT); pv.cuenta = 0; pv.listo = true; vibrar(80);
    enviarListo();
    actualizar();
  }, 1000);
  actualizar();
}
// Avisa que estoy listo y reintenta si la palabra no llega (los mensajes pueden perderse).
function enviarListo() {
  clearTimeout(listoT);
  if (!pv.turno || pv.palabra || pub?.turno?.fase === 'resumen') return;
  priv?.enviar(M.listo(pv.turno.turnoId));
  listoT = setTimeout(enviarListo, 2500);
}
function pintarCuenta() { $('#cuenta-num').textContent = String(pv.cuenta); }
$('#btn-listo').onclick = estoyListo;
function juzgar(accion) {
  const w = pv.palabra;
  if (!w || pv.juzgada === w.id || pv.pausa || !pv.turno) return;
  pv.juzgada = w.id; vibrar(accion === 'acertada' ? 60 : [30, 40, 30]);
  priv?.enviar(M.juicio(pv.turno.turnoId, w.id, accion));
  clearTimeout(juicioT);
  juicioT = setTimeout(() => { if (pv.palabra?.id === w.id) { pv.juzgada = null; actualizar(); } }, 2500);   // si la respuesta se perdió se puede volver a intentar (el anfitrión ignora lo repetido)
  actualizar();
}
$('#p-acierto').onclick = () => juzgar('acertada');
$('#p-salto').onclick = () => juzgar('saltada');

// ---------- Pintado ----------
function equipoColor() { return pub?.equipos?.[soyActor() ? pv.turno.equipo : yo.equipo]?.color; }
function pantalla() {
  if (!sala) return 'codigo';
  if (yo.equipo === null && !yo.mirando) return 'equipo';
  if (!yo.nombre && !yo.mirando) return 'nombre';
  return soyActor() ? 'turno' : 'espera';
}
function vistaTurno() {
  const fase = pub.turno.fase;
  if (fase === 'resumen' || pv.fin) return 'fin';
  if (pv.palabra && (fase === 'actuando' || fase === 'rebote')) return 'palabra';
  if (pv.cuenta) return 'cuenta';
  if (pv.listo) return 'espera';
  return 'prep';
}
function actualizar() {
  if (pub) { document.body.style.setProperty('--c', equipoColor() ?? ''); }
  const p = pantalla();
  if (p === 'equipo') document.querySelectorAll('#equipo [data-eq]').forEach((b, i) => {
    const e = pub?.equipos?.[i]; b.textContent = e?.nombre ?? `Equipo ${i + 1}`; b.style.background = e?.color ?? ''; b.style.color = '#fff';
  });
  if (p === 'nombre') {
    $('#n-equipo').textContent = equipoPub()?.nombre ?? `Equipo ${yo.equipo + 1}`;
    const m = $('#n-msg'), pendiente = yo.nombre && !confirmado && !rechazo;
    m.hidden = !(pendiente || rechazo); m.textContent = rechazo ? textoRechazo() : `Registrando a ${yo.nombre}… esperando al anfitrión.`;
  }
  ir(p);
  if (p === 'espera') pintarEspera();
  if (p === 'turno') pintarTurno();
}
const textoRechazo = () => ({
  repetido: 'Ese nombre ya está registrado en tu equipo. Escribe otro.', lleno: 'Tu equipo ya está completo. Puedes entrar solo a mirar.',
  cerrado: 'El registro ya cerró. Puedes entrar solo a mirar.', quitado: 'El anfitrión te quitó de la lista. Vuelve a registrarte si quieres seguir jugando.',
}[rechazo] ?? 'No se pudo registrar. Intenta de nuevo.');

function pintarEspera() {
  const eq = equipoPub(), e = $('#e-equipo');
  e.textContent = yo.mirando || !eq ? 'Mirando la partida' : eq.nombre;
  const quien = $('#e-quien');
  if (yo.mirando) quien.textContent = 'No estás registrado: solo ves el marcador.';
  else {
    const orden = miLista(), cap = eq?.capitan ?? 0;
    const lineas = [confirmado ? `Registrado: ${yo.nombre}${orden[cap]?.nombre?.toLowerCase() === yo.nombre.toLowerCase() ? ' · Eres el capitán' : ''}` : rechazo ? '' : `Registrando a ${yo.nombre}…`];
    quien.textContent = lineas.filter(Boolean).join('\n');
  }
  quien.hidden = !quien.textContent;
  const av = $('#e-aviso'); av.hidden = !rechazo; av.textContent = rechazo ? textoRechazo() : '';
  $('#e-cambiar').hidden = !rechazo;
  const info = $('#e-info'), pts = $('#e-puntos'), lista = $('#e-lista');
  lista.hidden = true;
  if (!pub) { info.textContent = 'Esperando al anfitrión…'; pts.replaceChildren(); return; }
  const gp = motorPublico(pub);
  if (pub.fase === 'registro') info.textContent = 'Esperando a que empiece la partida. Ya puedes dejar el celular: te avisaremos cuando te toque actuar.';
  else info.textContent = queSigue(gp, { seg: gp.turno?.fase === 'actuando' || gp.turno?.fase === 'rebote' ? relojPub ?? gp.turno.restante : pubUi.entre?.seg });
  pts.replaceChildren(...pub.equipos.map(t => { const s = document.createElement('span'); s.className = 'chip-marcador'; s.style.setProperty('--c', t.color); s.append(t.nombre + ' ', Object.assign(document.createElement('b'), { textContent: t.puntos })); return s; }));
  if (pub.fase === 'final') {
    const gan = pub.ganador === null ? null : pub.equipos[pub.ganador];
    info.textContent = gan ? `¡Ganó ${gan.nombre}!` : '¡Empate!';
    if (!confettiHecho) { confettiHecho = true; confetti($('#confetti')); }
  } else if (pub.resumen) { lista.hidden = false; pintarPalabras(lista, pub.resumen.palabras, { vacio: 'No hubo palabras en este turno.' }); }
}

function pintarTurno() {
  const v = vistaTurno();
  for (const id of ['prep', 'cuenta', 'espera', 'palabra', 'fin']) $('#v-' + id).hidden = id !== v;
  if (v === 'prep') {
    const mod = MODALIDADES[pv.turno.modalidad] ?? MODALIDADES.gestos;
    $('#v-prep-info').textContent = `${pv.turno.equipoNombre}: tienes ${pv.turno.segundos} segundos${pv.turno.modo === 'palabra' ? ' para UNA sola palabra' : ''}.`;
    conIcono($('#v-prep-mod'), mod.icono, mod.nombre); $('#v-prep-regla').textContent = mod.regla;
  }
  if (v === 'cuenta') pintarCuenta();
  if (v === 'palabra') {
    const w = pv.palabra, t = pub.turno, juzgada = pv.juzgada === w.id;
    const mod = MODALIDADES[pv.turno.modalidad] ?? MODALIDADES.gestos, rebote = t.fase === 'rebote', unaPalabra = pv.turno.modo === 'palabra';
    $('#p-emoji').textContent = w.emoji ?? ''; $('#p-emoji').hidden = !w.emoji;
    $('#p-palabra').textContent = w.texto;
    $('#p-texto').classList.toggle('enviada', juzgada);
    $('#p-regla').textContent = mod.regla;
    $('#p-salto').textContent = unaPalabra || rebote ? 'Rendirse' : 'Saltar';
    $('#p-nivel').textContent = NIVEL[w.dificultad] ?? w.dificultad;
    const seg = pv.seg ?? relojPub ?? t.restante;
    conIcono($('#p-reloj'), pv.pausa ? 'pause' : 'timer', String(Math.max(0, Math.ceil(seg))));
    $('#p-reloj').classList.toggle('urgente', seg <= 5);
    $('#p-nota').textContent = pv.pausa ? 'En pausa: el anfitrión detuvo el reloj.' : juzgada ? (unaPalabra || rebote ? 'Enviado…' : 'Enviado… esperando la siguiente palabra.') : rebote ? `¡Rebote! ${t.rebote?.equipoNombre ?? 'El otro equipo'} intenta robar la palabra: sigue actuando.` : '';
    $('#p-acierto').disabled = $('#p-salto').disabled = juzgada || pv.pausa;
  }
  if (v === 'fin') {
    const r = pv.fin ?? pub.resumen;
    $('#f-titulo').textContent = r ? `¡Terminó tu turno! Sumaron ${plural(r.puntos, 'punto', 'puntos')}` : '¡Terminó tu turno!';
    $('#f-detalle').textContent = r ? detalleResumen(r) : '';
    pintarPalabras($('#f-lista'), r?.palabras ?? [], { vacio: 'No hubo palabras en este turno.' });
  }
}

// ---------- Sala pública ----------
let dbPrivado = null;
if (sala) {
  try {
    if (esSalaEnLinea(sala)) dbPrivado = await crearDb();
    canal = esSalaEnLinea(sala) ? crearCanalRealtime(dbPrivado, sala) : crearCanalLocal(sala);
  } catch { $('#e-conexion').textContent = 'No se pudo conectar con el Game Center.'; }
  canal?.alEstado(e => { $('#e-conexion').textContent = e === 'error' ? 'Sin conexión con el servidor. Reintentando…' : ''; });
  canal?.alRecibir(m => {
    if (m?.t === 'estado') { pub = m.g; pubUi = m.ui ?? {}; aplicarApariencia(pubUi); if (pub.turno?.fase !== 'actuando' && pub.turno?.fase !== 'rebote') { relojPub = null; } actualizar(); }
    else if (m?.t === 'reloj') { relojPub = m.seg; pausaPub = !!m.pausa; if (pantalla() === 'turno') pintarTurno(); else if (pantalla() === 'espera') pintarEspera(); }
    else if (m?.t === 'confetti' && pub?.fase === 'final' && !confettiHecho) { confettiHecho = true; confetti($('#confetti')); }
  });
  canal?.anunciar('jugador');
  if (yo.nombre && !yo.mirando) { abrirPrivado(); registrar(); }
}
actualizar();
