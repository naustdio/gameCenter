// Pintado compartido por la vista del anfitrión y la pública. Solo lee el estado `g`.

export function pintarMarcador(el, g, { onTurno = null } = {}) {
  if (el.children.length !== g.familias.length) {
    el.replaceChildren(...g.familias.map((_, i) => {
      const d = document.createElement('div');
      d.className = 'familia';
      d.innerHTML = '<span class="nombre"></span><b class="pts">0</b>';
      if (onTurno) d.onclick = () => onTurno(i);
      return d;
    }));
  }
  g.familias.forEach((f, i) => {
    const d = el.children[i];
    d.style.setProperty('--c', f.color);
    d.classList.toggle('turno', !g.cara && g.turno === i);   // en el cara a cara todavía no hay turno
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
