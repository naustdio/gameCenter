import { ENV } from '../shared/env.js';

const $ = s => document.querySelector(s);
// Si el Game Center no responde, el catálogo sigue mostrando los juegos conocidos.
const RESPALDO = [{ slug: 'cien-mexicanos', nombre: '100 Mexicanos Dijeron', descripcion: 'El concurso familiar de encuestas: dos familias, cinco respuestas, tres strikes.',
  ruta: 'juegos/cien-mexicanos/', imagen: 'juegos/cien-mexicanos/img/logo-100.png' },
  { slug: 'caras-y-gestos', nombre: 'Caras y Gestos', descripcion: 'Mímica para toda la familia: un actor representa la palabra sin hablar y su equipo adivina. Cada quien juega desde su celular.',
    ruta: 'juegos/caras-y-gestos/', imagen: null }];

async function cargarJuegos() {
  if (!ENV.key) return RESPALDO;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ENV.timeoutMs);
  try {
    const r = await fetch(`${ENV.url}/rest/v1/juegos?select=slug,nombre,descripcion,ruta,imagen&activo=eq.true&order=orden`, {
      signal: ctl.signal, headers: { apikey: ENV.key, 'Accept-Profile': 'game_center' } });
    if (!r.ok) throw new Error('catálogo ' + r.status);
    return await r.json();      // lista vacía = no hay juegos visibles; el respaldo es solo para cuando el servidor no responde
  } catch { return RESPALDO; } finally { clearTimeout(t); }
}

function tarjeta(j) {
  const a = document.createElement('article'); a.className = 'juego-card';
  const portada = document.createElement('div'); portada.className = 'portada';
  if (j.imagen) portada.append(Object.assign(document.createElement('img'), { src: j.imagen, alt: '' }));
  const jugar = Object.assign(document.createElement('a'), { className: 'btn grande', href: j.ruta, textContent: 'Jugar' });
  a.append(portada, Object.assign(document.createElement('h2'), { textContent: j.nombre }), Object.assign(document.createElement('p'), { textContent: j.descripcion || '' }), jugar);
  return a;
}

const juegos = await cargarJuegos();
$('#catalogo').replaceChildren(...(juegos.length ? juegos.map(tarjeta)
  : [Object.assign(document.createElement('p'), { textContent: 'Pronto habrá juegos aquí.', style: 'text-align:center;grid-column:1/-1' })]));
