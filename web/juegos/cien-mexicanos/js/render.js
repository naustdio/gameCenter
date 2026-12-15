// Pintado compartido por la vista del anfitrión y la pública. Solo lee el estado `g`.
import { icono } from '../../../shared/gc.js';
import { ordenMiembros, jugadorActual } from './engine.js';

// Barra de pasos: [clave de pasoActual, ícono, texto]. En celular solo el paso actual muestra el texto (ver juego.css).
export const PASOS = [['registro', 'users', 'Registro'], ['cara', 'bell', 'Cara a cara'], ['juego', 'game-controller', 'Juego'], ['robo', 'hand-grabbing', 'Robo'], ['cierre', 'flag-checkered', 'Cierre'], ['ronda-final', 'trophy', 'Ronda final']];

// `paso` viene de engine.pasoActual. En 'final' (la partida terminó) todo queda hecho menos la ronda final.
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
  const ref = paso === 'final' ? PASOS.length - 1.5 : PASOS.findIndex(p => p[0] === paso);
  [...ol.children].forEach((li, i) => {
    li.classList.toggle('actual', i === ref);
    li.classList.toggle('hecho', i < ref);
    i === ref ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current');
  });
}

// "Ana (Familia 1)" o solo la familia si no hay integrantes.
export const etiquetaJugador = (jugador, familia) => (jugador ? `${jugador} (${familia})` : familia);

// Integrantes de cada familia, solo lectura (el capitán va primero y lleva estrella).
export function pintarRoster(el, familias) {
  el.replaceChildren(...familias.map(f => {
    const card = document.createElement('section'), h = document.createElement('h3'), ul = document.createElement('ul');
    card.className = 'roster-fam'; card.style.setProperty('--c', f.color);
    h.textContent = f.nombre; ul.className = 'roster-lista';
    const orden = ordenMiembros(f);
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

// `guiado`: en el juego guiado se resalta a la familia de quien responde (en el robo, la que roba); si no, la que juega la ronda.
// La TV trae `g.jugador` ya calculado por el anfitrión; el anfitrión lo calcula aquí.
export function pintarMarcador(el, g, { onTurno = null, guiado = false } = {}) {
  if (el.children.length !== g.familias.length) {
    el.replaceChildren(...g.familias.map((_, i) => {
      const d = document.createElement('div');
      d.className = 'familia';
      d.innerHTML = '<span class="nombre"></span><b class="pts">0</b>';
      if (onTurno) d.onclick = () => onTurno(i);
      return d;
    }));
  }
  const quien = guiado ? (g.jugador !== undefined ? g.jugador : jugadorActual(g)) : null;
  const eqTurno = quien ? quien.equipo : g.turno;
  g.familias.forEach((f, i) => {
    const d = el.children[i];
    d.style.setProperty('--c', f.color);
    d.classList.toggle('turno', !g.cara && eqTurno === i);   // en el cara a cara todavía no hay turno
    d.classList.toggle('zumbo', g.cara?.buzz === i);
    d.querySelector('.nombre').textContent = f.nombre;
    d.querySelector('.pts').textContent = f.puntos;
  });
}

// `respuestas`: [{texto, puntos} | null]; null = oculta. En modo anfitrión se pasan todas y `reveladas` marca las visibles.
export function pintarTablero(ol, { ronda, respuestas, reveladas }, { host = false, onRevelar = null } = {}) {
  if (ol.dataset.ronda !== String(ronda) || ol.children.length !== respuestas.length) {
    ol.dataset.ronda = ronda;
    ol.replaceChildren(...respuestas.map((_, i) => {
      const li = document.createElement('li');
      li.innerHTML = '<div class="cara oculta"><span class="n"></span><small></small></div><div class="cara visible"><span class="t"></span><span class="p"></span></div>';
      li.querySelector('.n').textContent = i + 1;
      if (onRevelar) li.onclick = () => onRevelar(i);
      return li;
    }));
  }
  respuestas.forEach((r, i) => {
    const li = ol.children[i];
    const vis = reveladas[i];
    li.classList.toggle('rev', vis);
    if (r) {
      li.querySelector('.t').textContent = r.texto;
      li.querySelector('.p').textContent = r.puntos;
      if (host && !vis) li.querySelector('small').textContent = `${r.texto} · ${r.puntos}`;
    }
  });
}

export function pintarStrikes(el, n) {
  el.replaceChildren(...Array.from({ length: n }, () => Object.assign(document.createElement('span'), { className: 'x', textContent: '✗' })));
}

export function aplicarApariencia({ tema, fuente }, esPublica = false) {
  document.body.dataset.tema = tema;
  document.documentElement.style.fontSize = esPublica ? `${16 * fuente / 100}px` : '';
}
