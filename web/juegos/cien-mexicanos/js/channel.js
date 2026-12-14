// Canal entre la vista del anfitrión y la pública. Misma interfaz para cualquier transporte:
// { enviar(msg), alRecibir(fn), cerrar() }. Hoy: ventanas del mismo navegador (BroadcastChannel).

export function crearCanalLocal(sala) {
  const bc = new BroadcastChannel('mx-' + sala);
  return {
    enviar: msg => bc.postMessage(msg),
    alRecibir: fn => { bc.onmessage = e => fn(e.data); },
    cerrar: () => bc.close(),
  };
}

export function codigoSala() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 4 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
}

// Lo que ve el público: las respuestas ocultas nunca salen de la vista del anfitrión.
export function instantaneaPublica(g, ui) {
  return {
    g: {
      familias: g.familias, turno: g.turno, ronda: g.ronda, rondasMax: g.rondasMax, objetivo: g.objetivo,
      banco: g.banco, mult: g.mult, strikes: g.strikes, maxStrikes: g.maxStrikes, enRobo: g.enRobo, cerrada: g.cerrada,
      titulo: ui.verPregunta && g.pregunta ? g.pregunta.titulo : '',
      respuestas: g.pregunta ? g.pregunta.respuestas.map((r, i) => g.reveladas[i] ? { texto: r.texto, puntos: r.puntos } : null) : [],
    },
    ui,
  };
}
