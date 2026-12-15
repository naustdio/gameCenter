// Zumbador de celular para el cara a cara. Manda {t:'zumbido', equipo} al anfitrión; el primero en llegar gana.
// Antes del zumbador el jugador puede registrarse con su nombre: manda {t:'registro', equipo, nombre} y el anfitrión
// responde con el estado de la partida; al verse en la lista de su familia pasa al zumbador.
import { crearCanalLocal, crearCanalRealtime, esSalaEnLinea, limpiarSala } from './channel.js';
import { crearDb, conIcono } from '../../../shared/gc.js';
import { aplicarApariencia } from './render.js';
import { ordenMiembros, limpiarNombre, MAX_MIEMBROS } from './engine.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const sala = limpiarSala(params.get('sala'));
const equipo = { 1: 0, 2: 1 }[params.get('equipo')] ?? null;       // en la URL es 1 o 2; por dentro 0 o 1
let canal = null, ultimo = null, ultimoUi = null, enviado = false, reintento = null;

// El nombre solo vive en esta pestaña (sessionStorage puede no existir: modo privado, bloqueado…).
const claveNombre = `mx_nombre_${sala}_${equipo}`, claveSin = `mx_sin_${sala}_${equipo}`;
const leer = k => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
const guardar = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* sin storage */ } };
let nombre = limpiarNombre(leer(claveNombre)), regReintento = null, regIntentos = 0;

function ir(id) { document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id)); }

$('#form-codigo').addEventListener('submit', e => {
  e.preventDefault();
  const c = limpiarSala(new FormData(e.target).get('sala'));
  if (!c) { const m = $('#codigo-msg'); m.hidden = false; m.textContent = 'El código tiene 4 o 6 letras y números. Revísalo en la pantalla del anfitrión.'; return; }
  location.search = `?sala=${c}` + (params.get('equipo') ? `&equipo=${params.get('equipo')}` : '');
});
document.querySelectorAll('#familia [data-eq]').forEach(b => { b.onclick = () => { location.search = `?sala=${sala}&equipo=${b.dataset.eq}`; }; });

// ---------- Registro ----------
const miLista = () => ultimo?.familias?.[equipo]?.miembros ?? [];
// ¿Mi nombre ya aparece en la lista de mi familia? Así sé que el anfitrión me anotó.
const listado = () => !!nombre && miLista().some(m => m.nombre.toLowerCase() === nombre.toLowerCase());
const registroCerrado = () => !!ultimo && !ultimoUi?.registro;
const familiaLlena = () => miLista().length >= MAX_MIEMBROS;

// Reintenta cada 2 s (los mensajes pueden perderse) hasta verme en la lista; no insiste si el registro ya cerró.
function registrar() {
  clearTimeout(regReintento);
  if (!nombre || listado() || registroCerrado() || familiaLlena() || ++regIntentos > 40) return;
  canal?.enviar({ t: 'registro', equipo, nombre });
  regReintento = setTimeout(registrar, 2000);
}

$('#form-registro').addEventListener('submit', e => {
  e.preventDefault();
  const n = limpiarNombre($('#rnombre').value);
  if (!n) { $('#rnombre').focus(); return; }
  nombre = n; guardar(claveNombre, n); regIntentos = 0;
  registrar();
  actualizar();
});
$('#zsin').addEventListener('click', e => { e.preventDefault(); guardar(claveSin, '1'); ir('zumbador'); actualizar(); });

// Quién soy, en el zumbador: "Registrado: Ana", si soy capitán y si me toca en el cara a cara.
function textoQuien(c) {
  if (!nombre) return '';
  if (!listado()) return registroCerrado() ? '' : `Registrando a ${nombre}…`;
  const orden = ordenMiembros(ultimo.familias[equipo]), yo = orden.findIndex(m => m.nombre.toLowerCase() === nombre.toLowerCase());
  const lineas = [`Registrado: ${nombre}` + (yo === 0 ? ' · Eres el capitán' : '')];
  if (c && ['abierto', 'responde1', 'responde2'].includes(c.fase)) {
    const turno = c.par?.[equipo] ?? 0;
    lineas.push(turno === yo ? 'Te toca en el cara a cara' : `En el cara a cara: ${orden[turno]?.nombre ?? ''}`);
  }
  return lineas.join('\n');
}

function actualizar() {
  const g = ultimo, f = g?.familias?.[equipo], c = g?.cara;
  if (f) { document.body.style.setProperty('--c', f.color); $('#znombre').textContent = f.nombre; $('#rfamilia').textContent = f.nombre; }
  const q = textoQuien(c); $('#zquien').textContent = q; $('#zquien').hidden = !q;

  // Pantalla de registro: mensaje de estado y paso al zumbador cuando el anfitrión me anota.
  if ($('#registro').classList.contains('activa')) {
    if (listado()) ir('zumbador');
    else {
      const m = $('#reg-msg');
      m.hidden = !nombre;
      m.textContent = registroCerrado() ? 'El registro ya cerró. Puedes entrar sin nombre.' : familiaLlena() ? 'Tu familia ya está completa. Puedes entrar sin nombre.' : `Registrando a ${nombre}… esperando al anfitrión.`;
      $('#reg-boton').disabled = !!nombre && !registroCerrado() && !familiaLlena();
    }
  }

  if (c && c.fase !== 'abierto') { enviado = false; clearTimeout(reintento); }   // ya hay resultado
  let msg, habilitado = false, etiqueta = '…', ico = '';
  if (!g) msg = 'Esperando al anfitrión…';
  else if (!c) msg = 'Espera: el cara a cara empieza con la siguiente ronda.';
  else if (c.fase === 'abierto') { habilitado = !enviado; etiqueta = enviado ? '…' : '¡ZUMBA!'; msg = enviado ? 'Enviado…' : 'Toca cuando sepas la respuesta.'; }
  else if (c.buzz === equipo) { ico = 'bell'; msg = c.fase === 'nulo' ? 'Nadie acertó. Prepárate.' : '¡Zumbaste primero!'; }
  else if (c.fase === 'nulo') msg = 'Nadie acertó. Prepárate.';
  else msg = `${g.familias[c.buzz]?.nombre ?? 'Otra familia'} fue más rápido.`;
  const b = $('#gran'); b.disabled = !habilitado; if (ico) { conIcono(b, ico); b.setAttribute('aria-label', 'Zumbaste primero'); } else { b.textContent = etiqueta; b.removeAttribute('aria-label'); } $('#zmsg').textContent = msg;
  b.classList.toggle('gano', !!c && c.buzz === equipo && c.fase !== 'nulo');   // el que zumbó primero se ve brillante
}

function zumbar() {
  if ($('#gran').disabled || enviado) return;
  enviado = true;
  navigator.vibrate?.(80);
  canal.enviar({ t: 'zumbido', equipo });
  actualizar();
  clearTimeout(reintento);
  reintento = setTimeout(() => { enviado = false; actualizar(); }, 1500);       // si el mensaje se perdió y el cara a cara sigue abierto, se puede reintentar
}

if (!sala) ir('codigo');
else if (equipo === null) ir('familia');
else {
  try { canal = esSalaEnLinea(sala) ? crearCanalRealtime(await crearDb(), sala) : crearCanalLocal(sala); }
  catch { conIcono($('#zconexion'), 'warning', 'No se pudo conectar con el Game Center.'); }
  // Sin nombre guardado (ni "entrar sin nombre") se pide el nombre antes del zumbador.
  ir(nombre || leer(claveSin) ? 'zumbador' : 'registro');
  $('#rnombre').value = nombre;
  canal?.alEstado(e => { e === 'error' ? conIcono($('#zconexion'), 'warning', 'Sin conexión con el servidor. Reintentando…') : $('#zconexion').replaceChildren(); });
  canal?.alRecibir(m => { if (m?.t === 'estado') { ultimo = m.g; ultimoUi = m.ui ?? null; if (m.ui) aplicarApariencia(m.ui); actualizar(); } });
  canal?.anunciar('zumbador-' + equipo);
  $('#gran').addEventListener('pointerdown', e => { e.preventDefault(); zumbar(); });   // pointerdown: responde antes que click
  actualizar();
  registrar();
}
