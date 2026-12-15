// Canal entre la vista del anfitrión y la pública. Misma interfaz para cualquier transporte:
//   enviar(msg)            manda un mensaje a la otra vista
//   alRecibir(fn)          recibe los mensajes de la otra vista
//   anunciarPublica()      la pantalla pública avisa que está conectada
//   alPresencia(fn)        el anfitrión se entera de si hay pantalla pública conectada: fn(boolean)
//   alEstado(fn)           fn('conectado' | 'error'): estado de la conexión (solo importa en línea)
//   cerrar()
// Transportes: ventanas del mismo navegador (BroadcastChannel) y en línea (Supabase Realtime, para otro dispositivo).

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sin 0/O/1/I para leerlo bien en una TV
export const LARGO_LOCAL = 4, LARGO_LINEA = 6;

export function codigoSala(largo = LARGO_LOCAL) {
  const bytes = crypto.getRandomValues(new Uint8Array(largo));
  return Array.from(bytes, b => ABC[b % ABC.length]).join('');
}
// Solo letras y números de la tabla de arriba; devuelve '' si no es un código válido.
export function limpiarSala(texto) {
  const t = String(texto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return [LARGO_LOCAL, LARGO_LINEA].includes(t.length) && [...t].every(c => ABC.includes(c)) ? t : '';
}
export const esSalaEnLinea = sala => sala.length === LARGO_LINEA;

export function crearCanalLocal(sala) {
  const bc = new BroadcastChannel('mx-' + sala);
  let recibir = null, presencia = null;
  bc.onmessage = e => {
    const m = e.data;
    if (m?.t === '_pres') presencia?.(!!m.on);
    else recibir?.(m);
  };
  return {
    enviar: msg => bc.postMessage(msg),
    alRecibir: fn => { recibir = fn; },
    alPresencia: fn => { presencia = fn; },
    alEstado: fn => fn('conectado'),
    anunciarPublica: () => {
      bc.postMessage({ t: '_pres', on: true });
      addEventListener('beforeunload', () => bc.postMessage({ t: '_pres', on: false }));
    },
    cerrar: () => bc.close(),
  };
}

// `db` es un cliente de supabase-js (shared/gc.js → crearDb()). Los mensajes viajan por Broadcast y la presencia por Presence.
// crypto.randomUUID() no existe al abrir la página por http://IP (contexto no seguro: justo el caso de la TV); getRandomValues sí.
const idAleatorio = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

export function crearCanalRealtime(db, sala) {
  const id = idAleatorio();
  const ch = db.channel('mx-sala-' + sala, { config: { broadcast: { self: false }, presence: { key: id } } });
  let recibir = null, presencia = null, estado = null, listo = false, rol = null;
  const hayPublica = () => Object.values(ch.presenceState()).flat().some(p => p.rol === 'publica');
  ch.on('broadcast', { event: 'm' }, ({ payload }) => recibir?.(payload));
  ch.on('presence', { event: 'sync' }, () => presencia?.(hayPublica()));
  ch.subscribe(async status => {
    // Todos se registran (el anfitrión también): sin eso Realtime no le entrega el estado inicial de la presencia y nunca se entera de quién entra.
    if (status === 'SUBSCRIBED') { listo = true; estado?.('conectado'); await ch.track({ rol: rol ?? 'anfitrion' }); }
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { listo = false; estado?.('error'); }
  });
  return {
    enviar: msg => { if (listo) ch.send({ type: 'broadcast', event: 'm', payload: msg }); },
    alRecibir: fn => { recibir = fn; },
    alPresencia: fn => { presencia = fn; if (listo) fn(hayPublica()); },
    alEstado: fn => { estado = fn; if (listo) fn('conectado'); },
    anunciarPublica: () => { rol = 'publica'; if (listo) ch.track({ rol }); },
    cerrar: () => { ch.unsubscribe(); db.removeChannel(ch); },
  };
}

// Lo que ve el público: las respuestas ocultas nunca salen de la vista del anfitrión.
export function instantaneaPublica(g, ui) {
  return {
    g: {
      familias: g.familias, turno: g.turno, ronda: g.ronda, rondasMax: g.rondasMax, objetivo: g.objetivo,
      cara: g.cara ? { fase: g.cara.fase, buzz: g.cara.buzz, ganador: g.cara.ganador, intentos: g.cara.intentos } : null,
      banco: g.banco, mult: g.mult, strikes: g.strikes, maxStrikes: g.maxStrikes, enRobo: g.enRobo, cerrada: g.cerrada,
      titulo: ui.verPregunta && g.pregunta ? g.pregunta.titulo : '',
      respuestas: g.pregunta ? g.pregunta.respuestas.map((r, i) => g.reveladas[i] ? { texto: r.texto, puntos: r.puntos } : null) : [],
    },
    ui,
  };
}
