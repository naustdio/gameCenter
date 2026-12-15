// Sala y canal entre la vista del anfitrión y la pública (genérico: cada juego pone su prefijo, 'mx', 'cg'...). Misma interfaz para cualquier transporte:
//   enviar(msg)            manda un mensaje a la otra vista
//   alRecibir(fn)          recibe los mensajes de la otra vista
//   anunciar(rol)          avisa quién es: 'publica' (la TV), 'zumbador-0' / 'zumbador-1' (celulares de cada familia)
//   alPresencia(fn)        el anfitrión se entera de quién está conectado: fn(hayPantallaPublica, [roles])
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

export function crearCanalLocal(sala, { prefijo = 'mx' } = {}) {
  const bc = new BroadcastChannel(prefijo + '-' + sala);
  let recibir = null, presencia = null, miRol = null;
  const roles = new Map();                 // rol → cuántas vistas con ese rol están abiertas
  const avisar = () => presencia?.(roles.has('publica'), [...roles.keys()]);
  const decir = on => bc.postMessage({ t: '_pres', rol: miRol, on });
  bc.onmessage = e => {
    const m = e.data;
    if (m?.t === '_pres') { roles.set(m.rol, (roles.get(m.rol) ?? 0) + (m.on ? 1 : -1)); if (roles.get(m.rol) <= 0) roles.delete(m.rol); avisar(); }
    else if (m?.t === '_quien') { if (miRol) decir(true); }          // un anfitrión nuevo pregunta quién está conectado
    else recibir?.(m);
  };
  return {
    enviar: msg => bc.postMessage(msg),
    alRecibir: fn => { recibir = fn; },
    alPresencia: fn => { presencia = fn; roles.clear(); bc.postMessage({ t: '_quien' }); },
    alEstado: fn => fn('conectado'),
    anunciar: rol => { miRol = rol; decir(true); globalThis.addEventListener?.('beforeunload', () => decir(false)); },
    anunciarPublica() { this.anunciar('publica'); },
    cerrar: () => bc.close(),
  };
}

// `db` es un cliente de supabase-js (shared/gc.js → crearDb()). Los mensajes viajan por Broadcast y la presencia por Presence.
// crypto.randomUUID() no existe al abrir la página por http://IP (contexto no seguro: justo el caso de la TV); getRandomValues sí.
export const idAleatorio = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

export function crearCanalRealtime(db, sala, { prefijo = 'mx' } = {}) {
  const id = idAleatorio();
  const ch = db.channel(prefijo + '-sala-' + sala, { config: { broadcast: { self: false }, presence: { key: id } } });
  let recibir = null, presencia = null, estado = null, listo = false, rol = null;
  const roles = () => Object.values(ch.presenceState()).flat().map(p => p.rol);
  const avisar = () => { const r = roles(); presencia?.(r.includes('publica'), r); };
  ch.on('broadcast', { event: 'm' }, ({ payload }) => recibir?.(payload));
  ch.on('presence', { event: 'sync' }, avisar);
  ch.subscribe(async status => {
    // Todos se registran (el anfitrión también): sin eso Realtime no le entrega el estado inicial de la presencia y nunca se entera de quién entra.
    if (status === 'SUBSCRIBED') { listo = true; estado?.('conectado'); await ch.track({ rol: rol ?? 'anfitrion' }); }
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { listo = false; estado?.('error'); }
  });
  return {
    enviar: msg => { if (listo) ch.send({ type: 'broadcast', event: 'm', payload: msg }); },
    alRecibir: fn => { recibir = fn; },
    alPresencia: fn => { presencia = fn; if (listo) avisar(); },
    alEstado: fn => { estado = fn; if (listo) fn('conectado'); },
    anunciar: r => { rol = r; if (listo) ch.track({ rol }); },
    anunciarPublica() { this.anunciar('publica'); },
    cerrar: () => { ch.unsubscribe(); db.removeChannel(ch); },
  };
}


// ---- Canal privado (un jugador, un celular) ----
// Para mensajes que la TV y los demás no deben ver (p. ej. la palabra secreta de quien actúa). Va en un tema aparte,
// `<prefijo>-priv-<sala>-<jugadorId>`; la privacidad la da que el id sea imposible de adivinar (idPrivado) y que solo se entregue a ese celular.
const RE_ID_PRIVADO = /^[A-Za-z0-9_-]{20,}$/;
export const esIdPrivado = id => typeof id === 'string' && RE_ID_PRIVADO.test(id);

// 24 bytes aleatorios en base64url (32 caracteres). getRandomValues existe también en http://IP; randomUUID no.
export function idPrivado(bytes = 24) {
  const b = crypto.getRandomValues(new Uint8Array(Math.max(bytes, 24)));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// `db` es un cliente de supabase-js (Realtime); si no hay `db` se usa BroadcastChannel (mismo navegador).
// Misma interfaz mínima que el canal de sala: enviar(msg), alRecibir(fn), cerrar(). alEstado(fn) es opcional.
export function crearCanalPrivado(db, sala, jugadorId, { prefijo = 'cg' } = {}) {
  if (!esIdPrivado(jugadorId)) throw new Error('jugadorId inválido: mínimo 20 caracteres [A-Za-z0-9_-]');
  const tema = `${prefijo}-priv-${sala}-${jugadorId}`;
  let recibir = null;
  if (!db) {
    const bc = new BroadcastChannel(tema);
    bc.onmessage = e => recibir?.(e.data);
    return { enviar: msg => bc.postMessage(msg), alRecibir: fn => { recibir = fn; }, alEstado: fn => fn('conectado'), cerrar: () => bc.close() };
  }
  const ch = db.channel(tema, { config: { broadcast: { self: false } } });
  let estado = null, listo = false;
  ch.on('broadcast', { event: 'm' }, ({ payload }) => recibir?.(payload));
  ch.subscribe(status => {
    if (status === 'SUBSCRIBED') { listo = true; estado?.('conectado'); }
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { listo = false; estado?.('error'); }
  });
  return {
    enviar: msg => { if (listo) ch.send({ type: 'broadcast', event: 'm', payload: msg }); },
    alRecibir: fn => { recibir = fn; },
    alEstado: fn => { estado = fn; if (listo) fn('conectado'); },
    cerrar: () => { ch.unsubscribe(); db.removeChannel(ch); },
  };
}
