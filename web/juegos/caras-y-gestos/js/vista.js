// Pintado compartido por el anfitrión, la pantalla pública y el celular. Solo lee datos; nada de lo que se pinta aquí puede revelar la palabra en juego.
import { icono } from '../../../shared/gc.js';
import { ordenMiembros, turnosTotales } from './engine.js';

// Barra de pasos: [clave de pasoActual, ícono, texto]. En celular solo el paso actual muestra el texto (ver juego.css).
export const PASOS = [['registro', 'users', 'Registro'], ['turno', 'hand-waving', 'Turno'], ['resumen', 'flag-checkered', 'Resumen'], ['final', 'trophy', 'Final']];

export function pintarPasos(ol, paso) {
  if (ol.children.length !== PASOS.length) {
    ol.replaceChildren(...PASOS.map(([clave, ico, txt]) => {
      const li = document.createElement('li');
      li.className = 'paso'; li.dataset.paso = clave; li.title = txt; li.setAttribute('aria-label', txt);
      const t = document.createElement('span'); t.className = 'paso-txt'; t.textContent = txt;
      li.append(icono(ico), t);
      return li;
    }));
  }
  const ref = PASOS.findIndex(p => p[0] === paso);
  [...ol.children].forEach((li, i) => {
    li.classList.toggle('actual', i === ref);
    li.classList.toggle('hecho', i < ref);
    i === ref ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current');
  });
}

// La instantánea pública no trae un `g` de motor; con esto se arma uno mínimo para `pasoActual` / `queSigue` / `resumenTurno`
// (solo nombres, estados y puntos que ya son públicos: nunca la palabra en juego).
export const motorPublico = gp => ({
  fase: gp.fase, ronda: gp.ronda, turnoNum: gp.turnoNum, equipos: gp.equipos,
  desempate: !!gp.desempate,
  config: { rondas: gp.rondasMax, entreTurnos: gp.entreTurnos, entreSeg: gp.entreSeg, modoGuiado: gp.modoGuiado, modo: gp.modo, finPor: gp.finPor, meta: gp.meta, rebote: gp.rebote, reboteSeg: gp.reboteSeg },
  turno: gp.turno && {
    id: gp.turno.id, equipo: gp.turno.equipo, actor: { nombre: gp.turno.actor }, fase: gp.turno.fase, palabras: gp.turno.palabras, modo: gp.turno.modo, modalidad: gp.turno.modalidad,
    rebote: gp.turno.rebote, restante: gp.turno.restante, puntos: gp.turno.puntosTurno, actual: null,
  },
});

// "Ronda 2 de 3 · Turno 3 de 6" (por rondas) o "Ronda 2 · Meta 20 puntos · Turno 3" (por puntos); el desempate lo avisa.
export function textoRonda(g) {
  const total = turnosTotales(g), puntos = g.config.finPor === 'puntos';
  return `${g.desempate ? 'Desempate · ' : ''}Ronda ${g.ronda}${puntos ? '' : ` de ${g.config.rondas}`}${puntos ? ` · Meta ${g.config.meta} puntos` : ''} · Turno ${g.turnoNum}${total ? ` de ${total}` : ''}`;
}
export const etiquetaActor = (actor, equipo) => (actor ? `${actor} (${equipo})` : equipo);
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
// Línea de detalle de un resumen de turno: "2 aciertos · 1 saltada · 0 perdidas" (+ lo robado en el rebote).
export const detalleResumen = r => [plural(r.aciertos, 'acierto', 'aciertos'), plural(r.saltadas, 'saltada', 'saltadas'), plural(r.perdidas, 'perdida', 'perdidas')]
  .join(' · ') + (r.robo ? ` · ${r.roboEquipoNombre} robó ${plural(r.robo, 'punto', 'puntos')}` : '');

// Integrantes de cada equipo, solo lectura (el capitán va primero y lleva estrella).
export function pintarRoster(el, equipos) {
  el.replaceChildren(...equipos.map(e => {
    const card = document.createElement('section'), h = document.createElement('h3'), ul = document.createElement('ul');
    card.className = 'roster-fam'; card.style.setProperty('--c', e.color);
    h.textContent = e.nombre; ul.className = 'roster-lista';
    const orden = ordenMiembros(e);
    ul.append(...(orden.length ? orden : [null]).map((m, i) => {
      const li = document.createElement('li');
      if (!m) { li.className = 'vacio'; li.textContent = 'Sin integrantes'; return li; }
      if (i === 0) { li.className = 'cap'; li.append(icono('star'), ' ' + m.nombre); li.title = 'Capitán'; } else li.textContent = m.nombre;
      return li;
    }));
    card.append(h, ul);
    return card;
  }));
}

// Tarjetas del marcador (una por equipo). `activo` = índice del equipo que actúa (se resalta).
export function pintarMarcador(el, equipos, activo = null) {
  if (el.children.length !== equipos.length) {
    el.replaceChildren(...equipos.map(() => {
      const d = document.createElement('div');
      d.className = 'familia';
      d.innerHTML = '<span class="nombre"></span><b class="pts">0</b>';
      return d;
    }));
  }
  equipos.forEach((e, i) => {
    const d = el.children[i];
    d.style.setProperty('--c', e.color);
    d.classList.toggle('turno', activo === i);
    d.querySelector('.nombre').textContent = e.nombre;
    d.querySelector('.pts').textContent = e.puntos;
  });
}

// Lista de palabras de un turno: acertadas en dorado con sus puntos, saltadas y perdidas en gris.
const ETIQUETA = { acertada: 'Acertada', robada: 'Robada en el rebote', saltada: 'Saltada', perdida: 'Se acabó el tiempo' };
// Palabra con su emoji cuando es una cara.
export const textoPalabra = p => (p.emoji ? `${p.emoji} ${p.texto}` : p.texto);
export function pintarPalabras(el, palabras, { vacio = '' } = {}) {
  el.replaceChildren(...palabras.map(p => {
    const li = document.createElement('li');
    li.className = 'pal ' + p.estado; li.title = ETIQUETA[p.estado] ?? '';
    const t = document.createElement('span'); t.className = 'pal-txt'; t.textContent = textoPalabra(p);
    li.append(t);
    if (p.estado === 'acertada' || p.estado === 'robada') li.append(Object.assign(document.createElement('b'), { className: 'pal-pts', textContent: `+${p.puntos}` }));
    return li;
  }));
  if (!palabras.length && vacio) el.append(Object.assign(document.createElement('li'), { className: 'pal vacia', textContent: vacio }));
}

export function aplicarApariencia({ tema, fuente }, esPublica = false) {
  document.body.dataset.tema = tema;
  document.documentElement.style.fontSize = esPublica ? `${16 * fuente / 100}px` : '';
}

// Deja en la lista solo las palabras que caben (las más recientes) y avisa cuántas faltan: así nunca se corta una palabra a la mitad.
export function ajustarLista(ul) {
  if (ul.hidden || !ul.children.length) return;
  let quitadas = 0;
  const sobra = () => ul.scrollHeight > ul.clientHeight + 1;
  while (sobra() && ul.children.length > 1) { ul.firstElementChild.remove(); quitadas++; }
  if (!quitadas) return;
  const mas = Object.assign(document.createElement('li'), { className: 'pal mas', textContent: `+${quitadas} más` });
  ul.prepend(mas);
  while (sobra() && ul.children.length > 2) { ul.children[1].remove(); mas.textContent = `+${++quitadas} más`; }
}
// Tamaño de la palabra grande según su largo (las frases ocupan más renglones).
export const claseLargo = texto => (texto.length > 34 ? 'muy-largo' : texto.length > 18 ? 'largo' : '');
