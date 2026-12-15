// Zumbador de celular para el cara a cara. Manda {t:'zumbido', equipo} al anfitrión; el primero en llegar gana.
import { crearCanalLocal, crearCanalRealtime, esSalaEnLinea, limpiarSala } from './channel.js';
import { crearDb, conIcono } from '../../../shared/gc.js';
import { aplicarApariencia } from './render.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const sala = limpiarSala(params.get('sala'));
const equipo = { 1: 0, 2: 1 }[params.get('equipo')] ?? null;       // en la URL es 1 o 2; por dentro 0 o 1
let canal = null, ultimo = null, enviado = false, reintento = null;

function ir(id) { document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id)); }

$('#form-codigo').addEventListener('submit', e => {
  e.preventDefault();
  const c = limpiarSala(new FormData(e.target).get('sala'));
  if (!c) { const m = $('#codigo-msg'); m.hidden = false; m.textContent = 'El código tiene 4 o 6 letras y números. Revísalo en la pantalla del anfitrión.'; return; }
  location.search = `?sala=${c}` + (params.get('equipo') ? `&equipo=${params.get('equipo')}` : '');
});
document.querySelectorAll('#familia [data-eq]').forEach(b => { b.onclick = () => { location.search = `?sala=${sala}&equipo=${b.dataset.eq}`; }; });

function actualizar() {
  const g = ultimo, f = g?.familias?.[equipo], c = g?.cara;
  if (f) { document.body.style.setProperty('--c', f.color); $('#znombre').textContent = f.nombre; }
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
  ir('zumbador');
  canal?.alEstado(e => { e === 'error' ? conIcono($('#zconexion'), 'warning', 'Sin conexión con el servidor. Reintentando…') : $('#zconexion').replaceChildren(); });
  canal?.alRecibir(m => { if (m?.t === 'estado') { ultimo = m.g; if (m.ui) aplicarApariencia(m.ui); actualizar(); } });
  canal?.anunciar('zumbador-' + equipo);
  $('#gran').addEventListener('pointerdown', e => { e.preventDefault(); zumbar(); });   // pointerdown: responde antes que click
  actualizar();
}
